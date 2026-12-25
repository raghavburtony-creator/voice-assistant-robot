// Everything in one component: the voice conversation, the robot dock, the voice panel, "Hey Otto", and the keyboard shortcut (the config's hotkey).
//
//   <Otto page={page} onAction={action => { if (action.action === 'navigate') setPage(action.page) }} />
//
// Gestures: Otto waves, nods and so on by itself as the conversation goes. To trigger one yourself, pass a channel (create it once,
// outside render or in useMemo, so it stays the same object):
//
//   const gestures = useMemo(createGestureChannel, [])
//   <Otto gestures={gestures} ... />   then   gestures.play('celebrate')
//
// Movement: Otto walks aside for the panel and back by himself. To send him somewhere, pass a stage the same way:
//
//   const stage = useMemo(createOttoStage, [])
//   <Otto stage={stage} ... />   then   await stage.moveToElement('#cart'); gestures.play('celebrate')
//
// Put it once near the top of your app. `page` is the current static page id, or a runtime destination id the page reports.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ASSISTANT_NAME, LANGUAGE, OTTO_CONFIG, SITE_MAP, siteSection, STORAGE_PREFIX } from '../otto.config'
import { createAccessibility } from './accessibility/apply'
import { behaviourFor, NO_BEHAVIOUR, type Behaviour } from './accessibility/behaviour'
import { PROFILES } from './accessibility/bundled'
import { checkHostTokens } from './accessibility/profiles'
import { toOttoEvents, type AvatarEvent } from './awareness/avatar'
import { busyContext, EMPTY_BUSY, nextBusy } from './awareness/busy'
import { createOttoEvents, type OttoEvents } from './awareness/events'
import type { ReactionListener } from './awareness/useAwareness'
import type { OttoConfig } from './config'
import { OttoConfigProvider, useOttoConfig } from './useOttoConfig'
import type { StageController } from './movement/stage'
import { useOwnStage } from './movement/useStage'
import OttoDock from './OttoDock'
import type { IdleControls } from './OttoStage'
import { clearPageContext, publishContext } from './context'
import { capList } from './contextBudget'
import type { IdleState } from './idle'
import type { PropSet, RobotExpression } from './robot/robot'
import { createOttoGuide, type GuideEvent, type GuideRequest, type OttoGuide } from './guidance/guide'
import { attachGuide } from './guidance/runner'
import { resumeFrom, savedTask, taskProgress } from './guidance/task'
import { readStored, readStoredText, writeStoredText } from './storage'
import { createSpotlight } from './guidance/spotlight'
import { watchPageContext } from './awareness/collectPage'
import { toSpoken } from './gemini/channels'
import { findGuideTask, guideTargetsContext, listGuideTasks, onGuideTargetsChange, onGuideTasksChange, registerGuideTarget } from './guidance/targets'
import { discoverGuideControls } from './guidance/discover'
import { findSection, isLeadFresh, LEAD_FIND_MS, LEAD_STORAGE_SUFFIX, parseLead, sectionAbsence, sectionTargetId } from './guidance/lead'
import { observeGuidance } from './guidance/observe'
import { createGestureChannel, type GestureChannel } from './robot/gestures'
import { useGestureSounds } from './useGestureSounds'
import { useGestureTriggers } from './useGestureTriggers'
import type { AssistantAction } from './messages'
import { loadAssistantAudio, useVoiceAssistant } from './useVoiceAssistant'
import { useWakeWord, type WakeState } from './useWakeWord'
import VoiceAssistant from './VoiceAssistant'
import { useWakeSetting } from './wakeWord'
import './voice.css'

type Props = {
  /** The current static page id, or a valid runtime destination id (D-23). URLs and paths are refused. */
  page: string
  onAction: (action: AssistantAction) => void
  /** Hide the 3D robot and keep only the panel (for a small or low-power page). Default true. */
  showRobot?: boolean
  /** Lets your code play gestures (`gestures.play('celebrate')`). Optional; keep the same object between renders. */
  gestures?: GestureChannel
  /** Lets your code move Otto (`stage.moveToElement('#cart')`; createOttoStage). Optional; keep the same object. */
  stage?: StageController
  /** What happens in your app, for Otto to react to (`events.notify({ type: 'success', where: '#save' })`). Keep the same object. */
  events?: OttoEvents
  /** The mascot's settings (default: OTTO_CONFIG in otto.config.ts). */
  config?: OttoConfig
  /** Lets your code show things on the page (`guide.show('save')`, `guide.startTask(...)`). Optional; keep the same object. */
  guide?: OttoGuide
  /** What Otto wears, one prop (or none) per slot (robot.ts: PROPS). A prop sent by an avatar `prop` event takes over its slot and stays until a later event changes it. */
  worn?: PropSet
  /** For tests and the lab: a stand-in for the server's WebSocket. */
  createSocket?: (url: string) => WebSocket
  /** For the lab: set to the idle lifecycle's controls. */
  idleControls?: { current: IdleControls | null }
  /** Set to controls that open and close the panel, for a host's own "Talk to Otto" button. */
  panelControls?: { current: PanelControls | null }
  /** Every decision Otto makes on an event, with why (the lab logs them; the site's Play chapter reads touches). */
  onReaction?: ReactionListener
}

export type PanelControls = { open(): void; close(): void }

/** The running guided task, kept in this tab only (D-20). */
const GUIDE_TASK_KEY = `${STORAGE_PREFIX}:guide-task`

const WAKE_TEXT: Partial<Record<WakeState, string>> = {
  listening: `Listening for “Hey ${ASSISTANT_NAME}”`,
  waiting: `“Hey ${ASSISTANT_NAME}” starts after you click or press a key`,
  blocked: `“Hey ${ASSISTANT_NAME}” is off: the browser refused the microphone. Allow it for this site, then turn it on again`,
}

export default function Otto({ config = OTTO_CONFIG, ...props }: Props) {
  return <OttoConfigProvider config={config}><OttoInner {...props} /></OttoConfigProvider>
}

function OttoInner({ page, onAction, showRobot = true, worn, gestures, stage, events, guide, createSocket, idleControls, panelControls, onReaction }: Omit<Props, 'config'>) {
  const ownChannel = useMemo(createGestureChannel, [])
  const channel = gestures ?? ownChannel
  const ownEvents = useMemo(createOttoEvents, [])
  const otto = events ?? ownEvents
  const config = useOttoConfig()
  const ottoStage = useOwnStage(stage, config)
  const SHORTCUT_KEY = config.hotkey
  // Phone AR is gone (D-44). A spot a visitor saved before then is the only thing it kept here: forget it once.
  useEffect(() => {
    const key = `${STORAGE_PREFIX}:ar-placement`
    if (readStoredText(key) !== null) writeStoredText(key, null)
  }, [])
  // A new page is a new section: Otto notices (a curious glance, at most).
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) { firstPage.current = false; return }
    // A runtime destination is a new host-supported interface. Drop the previous page's
    // allow-lists immediately; the new page will publish its own registries below.
    clearPageContext()
    otto.notify({ type: 'section', topic: page })
  }, [page, otto])
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const ownGuide = useMemo(createOttoGuide, [])
  const ottoGuide = guide ?? ownGuide
  // Accessibility profiles (D-47): per visit, by id only; the page tells the server what is on.
  // Made per mount (a dev-mode double mount must not leave a disposed one), so actions reach it through a ref.
  const a11yRef = useRef<ReturnType<typeof createAccessibility> | null>(null)
  // What the hearing and speech profiles switch on in Otto himself (accessibility/behaviour.ts), worked out from what is on.
  const [behaviour, setBehaviour] = useState<Behaviour>(NO_BEHAVIOUR)
  useEffect(() => {
    const a11y = createAccessibility({ profiles: PROFILES, hostTokens: checkHostTokens(SITE_MAP.accessibilityTokens), storageKey: `${STORAGE_PREFIX}:a11y` })
    a11yRef.current = a11y
    const report = () => {
      const { settings, applied } = behaviourFor(PROFILES, a11y.active())
      setBehaviour(before => (Object.keys(settings) as (keyof Behaviour)[]).every(k => before[k] === settings[k]) ? before : settings)
      publishContext('accessibility', a11y.active().length
        ? { active: a11y.active().map(a => ({ id: a.id, name: PROFILES.get(a.id)?.name, optional: a.optional })), behaviours: applied }
        : null)
    }
    report()
    const off = a11y.onChange(report)
    return () => { off(); publishContext('accessibility', null); setBehaviour(NO_BEHAVIOUR); a11y.dispose(); if (a11yRef.current === a11y) a11yRef.current = null }
  }, [])
  // lead_to (D-45): the lead waits in this tab's storage while the host changes page, then Otto points at the section.
  const pageNow = useRef(page)
  pageNow.current = page
  const leadTarget = useRef<(() => void) | null>(null)
  const leadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const runLead = useCallback(() => {
    const key = `${STORAGE_PREFIX}:${LEAD_STORAGE_SUFFIX}`
    const lead = parseLead(readStoredText(key, 'session'))
    if (!lead) return
    if (!isLeadFresh(lead, Date.now())) { writeStoredText(key, null, 'session'); return }
    if (lead.page !== pageNow.current) return
    writeStoredText(key, null, 'session')
    const section = lead.section ? siteSection(lead.page, lead.section) : null
    if (!lead.section || !section) return
    const id = sectionTargetId(lead.page, lead.section)
    const started = Date.now()
    const look = () => {
      leadTimer.current = null
      if (pageNow.current !== lead.page) return
      const element = findSection(section)
      if (element) {
        leadTarget.current?.()
        leadTarget.current = registerGuideTarget(id, element, { label: section.label, description: section.description })
        ottoGuide.show({ target: id, reason: 'asked', say: null })
      } else if (Date.now() - started < LEAD_FIND_MS) {
        leadTimer.current = setTimeout(look, 100) // the page may still be drawing it
      } else {
        const absence = sectionAbsence(section)
        publishContext('lead', { page: lead.page, section: lead.section, found: false, ...(absence === 'hidden' ? { hidden: true } : {}) },
          absence === 'hidden' ? 'lead_section_hidden' : 'lead_section_missing')
      }
    }
    look()
  }, [ottoGuide])
  // Each page: drop the last page's section target, and finish a lead that was waiting for this page.
  useEffect(() => {
    runLead()
    return () => {
      if (leadTimer.current) clearTimeout(leadTimer.current)
      leadTimer.current = null
      leadTarget.current?.()
      leadTarget.current = null
    }
  }, [page, runLead])
  // A voice 'guide' action (already checked against the page's targets) is shown by Otto's body; the model speaks.
  const handleAction = useCallback((action: AssistantAction) => {
    // An accessibility profile (checked against the bundled profiles): only ids reach here, never CSS.
    if (action.action === 'accessibility') {
      if ('apply' in action) a11yRef.current?.apply(action.apply, action.optional); else a11yRef.current?.clear(action.clear)
    }
    // A lead (checked against the site map): keep it, then either point now or ask the host to open the page.
    if (action.action === 'lead') {
      const lead = { page: action.page, ...(action.section ? { section: action.section } : {}), at: Date.now() }
      writeStoredText(`${STORAGE_PREFIX}:${LEAD_STORAGE_SUFFIX}`, JSON.stringify(lead), 'session')
      if (action.page === pageNow.current) runLead()
      else onAction({ action: 'navigate', page: action.page })
      return
    }
    if (action.action === 'guide') ottoGuide.show({ target: action.target, reason: 'asked', say: null })
    // A voice 'task' action (checked against the page's offered tasks): Otto walks the visitor through it, step by step.
    if (action.action === 'task') { const spec = findGuideTask(action.task); if (spec) ottoGuide.startTask(spec) }
    // Cross-session resume is rechecked against the live task and step registry; an already-running local task wins.
    if (action.action === 'task_resume' && !ottoGuide.task) {
      const spec = findGuideTask(action.task)
      if (spec?.steps.some(step => step.id === action.step)) ottoGuide.startTask(spec, action.step)
    }
    // A voice 'task_move' (checked against the fixed moves): stop the running task, or go back or on a step.
    if (action.action === 'task_move') ottoGuide.move(action.move)
    onAction(action)
  }, [ottoGuide, onAction, runLead])
  // The server's avatar events (working, asking permission...) go through the one event path (D-19): Otto's own judgement decides.
  const handleAvatar = useCallback((avatar: AvatarEvent) => toOttoEvents(avatar).forEach(event => otto.notify(event)), [otto])
  const assistant = useVoiceAssistant({ language: LANGUAGE, page, onAction: handleAction, createSocket, onAvatar: handleAvatar, behaviour,
    onEnvironmental: event => otto.notify(event) })
  const { status, sendText, start, stop, transcript, mouth, speech, interruptions } = assistant
  // Barge-ins too: whatever Otto was doing stops, and he nods (the config's gestures.onInterrupt) as he goes back to listening.
  useGestureTriggers(status, channel, interruptions)
  // Chirps follow the gestures (SOUND_SETTINGS.gestureCues), never the voice state directly.
  // This visit only: a profile switches the cues off here, and leaves the config's own sound switch as it was.
  useGestureSounds(channel, {
    enabled: config.sound.soundEnabled && !behaviour.cuesOff && !(behaviour.quietWhileSpeaking && status === 'speaking'),
    volume: config.sound.soundVolume, cues: config.sound.gestureCues,
  })
  const conversing = status === 'connecting' || status === 'listening' || status === 'speaking'
  const conversingRef = useRef(conversing)
  conversingRef.current = conversing
  // Guide words shown as text (D-06): one live region, always mounted, only its text changes. A line stays until replaced or cleared.
  const [guideSay, setGuideSay] = useState('')
  const [guideFace, setGuideFace] = useState<RobotExpression | null>(null)
  const faceRef = useRef<RobotExpression | null>(null)
  const idleRef = useRef<IdleState>('awake')
  const [offer, setOffer] = useState<{ request: GuideRequest } | null>(null)
  const offerRef = useRef(offer)
  offerRef.current = offer
  const sayTimer = useRef<{ timer: number; done: (v: boolean) => void } | null>(null)
  const configRef = useRef(config)
  configRef.current = config
  useEffect(() => {
    const endSay = (finished: boolean) => {
      if (!sayTimer.current) return
      window.clearTimeout(sayTimer.current.timer)
      sayTimer.current.done(finished)
    }
    const clear = () => { endSay(false); setGuideSay(''); setOffer(null) }
    const speak = (text: string) => new Promise<boolean>(resolve => {
      endSay(false)
      setGuideSay(text)
      const done = (v: boolean) => { sayTimer.current = null; resolve(v) }
      // Read time: 5 s and then the reading speed. The line goes after that unless an offer waits.
      sayTimer.current = { timer: window.setTimeout(() => {
        done(true)
        if (!offerRef.current) setGuideSay('') // read time is over: the line goes (a newer line would have cancelled this timer)
      }, 5000 + (text.length / 15) * 1000), done }
    })
    // The ring around what Otto shows (point, approach, explain); Escape or a press dismisses it.
    const spotlight = createSpotlight()
    const detach = attachGuide(ottoGuide, {
      highlight: element => spotlight.show(element),
      stage: ottoStage,
      playGesture: name => channel.play(name),
      face: () => faceRef.current,
      setFace: face => { faceRef.current = face; setGuideFace(face) },
      speak,
      settings: () => configRef.current.guidance,
      situation: () => ({ idle: idleRef.current, conversing: conversingRef.current, movementEnabled: configRef.current.movement.movementEnabled }),
      ottoRect: () => { const x = ottoStage.frame.x; return { left: x, right: x, top: 0, bottom: 0 } },
    })
    const offFeed = ottoGuide.onEvent(event => {
      const e = event as GuideEvent | { type: 'offered'; target: string; request: GuideRequest }
      if (e.type === 'offered') setOffer({ request: e.request })
      else if (e.type === 'cancelled') clear()
      else if (e.type === 'shown' || e.type === 'step') setOffer(null)
    })
    const offStop = ottoGuide.subscribe(command => { if (command.type === 'stop') clear() })
    return () => { detach(); offFeed(); offStop(); endSay(false); spotlight.dispose() }
  }, [ottoGuide, ottoStage, channel])
  // Otto follows what the visitor does: their clicks and typing move a guided task on, and events that name a help
  // target may get an offer of help (guidance/observe.ts).
  useEffect(() => observeGuidance(ottoGuide, { events: otto, settings: () => configRef.current.guidance }), [ottoGuide, otto])
  const answerOffer = (yes: boolean) => {
    if (yes && offer) ottoGuide.show({ ...offer.request, reason: 'asked' })
    else setGuideSay('')
    setOffer(null)
  }
  const discovering = useRef(false)
  // Tell the server which targets exist (it only lets the model show these), capped to the context budget (D-23).
  useEffect(() => {
    const publish = () => publishContext('guide_targets', guideTargetsContext())
    const frame = requestAnimationFrame(publish) // after the page has rendered
    let timer: ReturnType<typeof setTimeout> | undefined
    // While the page's own controls are looked for too, a burst of registrations is one look.
    const off = onGuideTargetsChange(() => {
      clearTimeout(timer)
      if (discovering.current) timer = setTimeout(publish, 50); else publish()
    })
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); off() }
  }, [page])
  useEffect(() => () => publishContext('guide_targets', null), [])
  // And which guided tasks the page offers (the voice can start only these).
  useEffect(() => {
    const publish = () => publishContext('guide_tasks', capList('tasks', listGuideTasks()))
    publish()
    const off = onGuideTasksChange(publish)
    return () => { off(); publishContext('guide_tasks', null) }
  }, [page])
  // And the one running now, with the visitor's step, so "where was I?" gets a real answer; cleared when it ends.
  useEffect(() => {
    const off = ottoGuide.subscribe(command => { if (command.type === 'task') publishContext('guide_task_running', taskProgress(command.event, command.spec)) })
    return () => { off(); publishContext('guide_task_running', null) }
  }, [ottoGuide])
  // A running task survives a reload in this tab (D-20): its ids are kept on every step and forgotten when it ends. On
  // load it resumes only if the page still offers that task with that step; otherwise the entry goes and nothing resumes.
  useEffect(() => {
    const off = ottoGuide.subscribe(command => {
      if (command.type !== 'task') return
      const keep = savedTask(command.event, Date.now())
      writeStoredText(GUIDE_TASK_KEY, keep && JSON.stringify(keep), 'session')
    })
    // After the first frame, so the page has registered its tasks (a parent's effects run after Otto's).
    // shortcut: a task registered later than that (a lazy page) is not resumed; listen to onGuideTasksChange if one must be.
    const frame = requestAnimationFrame(() => {
      if (ottoGuide.task) return // the host started one itself: its steps are what is kept now
      const resume = resumeFrom(readStored(GUIDE_TASK_KEY, JSON.parse, null, 'session'), findGuideTask, Date.now())
      if (!resume) { writeStoredText(GUIDE_TASK_KEY, null, 'session'); return }
      ottoGuide.startTask(resume.spec, resume.step)
    })
    return () => { cancelAnimationFrame(frame); off() }
  }, [ottoGuide])
  // And what the app is busy with (its events.task handles, open and lately ended), so "is my upload done?" gets a real answer.
  useEffect(() => {
    let busy = EMPTY_BUSY
    const off = otto.subscribe(event => {
      const next = nextBusy(busy, event)
      if (next !== busy) {
        publishContext('app_tasks', busyContext(busy = next))
      }
    })
    return () => { off(); publishContext('app_tasks', null) }
  }, [otto])
  // While a conversation is open: what the page shows, privacy-filtered and budgeted (awareness/collectPage.ts), and the
  // targets' current state (hidden, disabled), refreshed as the visitor works. Nothing is read or sent otherwise.
  const pageContext = config.pageContext
  // Opt-in: the page's own links and buttons too (guidance/discover.ts), under the same rule. Taken away when it ends.
  const { enabled: discover, max: maxControls } = config.discoverControls
  useEffect(() => {
    if (!conversing || !pageContext.enabled || discover !== true) return
    discovering.current = true
    const off = discoverGuideControls({ max: maxControls })
    return () => { discovering.current = false; off() }
  }, [conversing, pageContext.enabled, discover, maxControls])
  useEffect(() => {
    if (!conversing || !pageContext.enabled) return
    let sentTargets = ''
    let sentPage = ''
    const stop = watchPageContext(snapshot => {
      // Most of what the visitor does (each key, each scroll) changes nothing the model is told: then nothing is sent.
      const page = JSON.stringify(snapshot)
      if (page !== sentPage) { sentPage = page; publishContext('page', snapshot) }
      const targets = JSON.stringify(guideTargetsContext())
      if (targets !== sentTargets) { sentTargets = targets; publishContext('guide_targets', JSON.parse(targets)) }
    }, () => ({ maxChars: pageContext.maxChars, maxNodes: pageContext.maxNodes, includeSelection: pageContext.includeSelection, includeFields: pageContext.includeFields, includeTargets: false }))
    return () => { stop(); publishContext('page', null) }
  }, [conversing, pageContext.enabled, pageContext.maxChars, pageContext.maxNodes, pageContext.includeSelection, pageContext.includeFields])

  /** What Otto is saying now, for the robot to mouth: the spoken channel only (no URLs, code or markdown in the bubble). */
  const line = status === 'speaking' ? toSpoken([...transcript].reverse().find(entry => entry.role === 'assistant')?.text ?? '') : ''

  const openPanel = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // Start loading the audio code now, so Start can make the speech player inside its own click.
    void loadAssistantAudio().catch(() => {})
    setOpen(true)
  }, [])

  const wakeQuestion = useRef<string | null>(null)
  const closePanel = useCallback(() => {
    wakeQuestion.current = null
    stop()
    setOpen(false)
    opener.current?.focus()
  }, [stop])
  useEffect(() => {
    if (!panelControls) return
    panelControls.current = { open: openPanel, close: closePanel }
    return () => { panelControls.current = null }
  }, [panelControls, openPanel, closePanel])

  // "Hey Otto" (opt-in): opens the panel and starts talking. Words said after the phrase are asked once connected.
  const [wakeOn, setWakeOn] = useWakeSetting()
  const busy = status === 'connecting' || status === 'listening' || status === 'speaking'
  const wake = useWakeWord({
    enabled: wakeOn, paused: busy, lang: LANGUAGE,
    onWake: question => { wakeQuestion.current = question || null; openPanel(); start() },
  })
  useEffect(() => {
    if (status !== 'listening' || !wakeQuestion.current) return
    const question = wakeQuestion.current
    wakeQuestion.current = null
    sendText(question)
  }, [status, sendText])

  // Alt+<SHORTCUT_KEY> (Alt+O by default) opens and closes the panel, except while typing in a field.
  const toggle = useRef(() => {})
  useEffect(() => { toggle.current = () => (open ? closePanel() : openPanel()) })
  useEffect(() => {
    if (!SHORTCUT_KEY) return
    const code = /^\d$/.test(SHORTCUT_KEY) ? `Digit${SHORTCUT_KEY}` : `Key${SHORTCUT_KEY.toUpperCase()}`
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== code) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]') && !target.closest('.voice-assistant')) return
      event.preventDefault()
      toggle.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [SHORTCUT_KEY])

  const wakeText = busy ? undefined : WAKE_TEXT[wake.state]

  return <>
    <div className="otto-notices" data-otto-private="">
      {wakeText && <div className="otto-wake" role="status">
        <span>{wakeText}</span>
        <button type="button" className="otto-btn otto-btn--text" onClick={() => setWakeOn(false)}>Turn off</button>
      </div>}
      <div className="otto-guide-say" role="status" aria-live="polite">{guideSay}</div>
      {offer && <div className="otto-guide-offer">
        <button type="button" className="otto-btn otto-btn--filled" onClick={() => answerOffer(true)}>Show me</button>
        <button type="button" className="otto-btn otto-btn--text" onClick={() => answerOffer(false)}>Not now</button>
      </div>}
    </div>
    {showRobot
      ? <OttoDock status={status} voiceOpen={open} line={line} mouth={mouth} speech={speech} gestures={channel} stage={ottoStage}
          events={otto} idleControls={idleControls} face={guideFace} worn={worn} onIdleState={state => { idleRef.current = state }} onReaction={onReaction} onTalk={open ? () => {} : openPanel} />
      : !open && <button type="button" className="otto-btn otto-btn--filled otto-open" onClick={openPanel}>Talk to {ASSISTANT_NAME}</button>}
    {open && <VoiceAssistant assistant={assistant} onClose={closePanel} page={page} behaviour={behaviour} />}
  </>
}
