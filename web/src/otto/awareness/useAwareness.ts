// Carries out Otto's reactions (reactions.ts) through his own systems: the face (a passing mood), gestures, the stage
// (looking, turning, walking there and back) and words (the bubble, and a live region for screen readers). It also notices
// a few things by itself: the visitor leaving the tab and coming back, coming over Otto, clicking him; and shows a long
// task on his face while it runs (searching, then focused and thinking hard), and shows a few honest signals of the
// device: media playing on the page (musical), a low battery, and a long quiet while awake (bored).

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useOttoConfig } from '../useOttoConfig'
import type { IdleState } from '../idle'
import type { StageController } from '../movement/stage'
import type { GestureChannel } from '../robot/gestures'
import type { PropOverlay, RobotExpression } from '../robot/robot'
import type { OttoEvent, OttoEvents } from './events'
import { watchLowBattery } from './battery'
import { boredDelayMs, isAudiblePlayback, taskFace } from './ambient'
import { applyPropEvent, isPropEvent } from './avatar'
import { useTouch } from './useTouch'
import { contextualFace, contextualProp } from './contextual'
import { watchFastScroll, watchPrefersDark } from './environmentalSignals'
import { attentionAnnouncement, createReactor, type Awareness, type Reaction } from './reactions'

export type ReactionListener = (event: OttoEvent, reaction: Reaction) => void

type Options = {
  events?: OttoEvents
  stage: StageController
  gestures: GestureChannel
  robot: RefObject<HTMLElement | null>
  idle: { state: IdleState; wake: () => void; idleNow: () => void }
  /** In a voice conversation: the voice owns the face and body, so reactions stay small. */
  talking: boolean
  /** He may walk now (nothing like an open panel holding him in place). */
  mayMove: boolean
  onReaction?: ReactionListener
}

export type AwarenessOutput = {
  /** A passing mood, or the look of a task running; null to leave the face to its owner. */
  face: RobotExpression | null
  /** What the awareness has him put on or take off (an avatar `prop` event); a slot left out is the host's. */
  worn: PropOverlay
  /** What the moment suggests (contextual.ts); the host's props and `worn` win over it, slot by slot. */
  contextual: PropOverlay
  /** A long task: think hard (the thinking pose). */
  thinking: boolean
  /** Otto is asking the visitor's permission for something (held until it is answered): a face of its own. */
  asking: boolean
  /** Words for the bubble: a big reaction's, or the question of a permission request while it is open. */
  bubble: string
  /** Words for screen readers. */
  announce: string
  /** What Otto knows right now (for the lab). */
  awareness: () => Awareness
}

export function useAwareness({ events, stage, gestures, robot, idle, talking, mayMove, onReaction }: Options): AwarenessOutput {
  const config = useOttoConfig()
  const settings = config.awareness
  const idleTimes = config.idle
  const reactor = useMemo(() => createReactor(settings), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reactor.setSettings(settings) }, [reactor, settings])

  const [mood, setMood] = useState<RobotExpression | null>(null)
  const [taskLook, setTaskLook] = useState<{ face: RobotExpression | null; thinking: boolean; asking: boolean; question: string }>({ face: null, thinking: false, asking: false, question: '' })
  const [bubble, setBubble] = useState('')
  const [announce, setAnnounce] = useState('')
  // What the avatar has put on. It stays until a later prop event (no expiry), and dies with the hook; with awareness off there is none.
  const [worn, setWorn] = useState<PropOverlay>({})
  useEffect(() => { if (!settings.enabled) setWorn(was => (Object.keys(was).length ? {} : was)) }, [settings.enabled])

  // Contextual props (contextual.ts): what the situation suggests he wears. Host and avatar choices beat these (layerContextual).
  const [dark, setDark] = useState(false)
  const [fastScroll, setFastScroll] = useState(false)
  const [majorArrive, setMajorArrive] = useState(false)
  const [taskFinished, setTaskFinished] = useState(false)
  const [guidedTask, setGuidedTask] = useState(false)
  const guidedIds = useRef(new Set<string>())
  useEffect(() => {
    if (!settings.enabled || !settings.contextualProps) { setDark(false); setFastScroll(false); return }
    const stopDark = watchPrefersDark(setDark)
    const stopScroll = watchFastScroll(setFastScroll)
    return () => { stopDark(); stopScroll(); setDark(false); setFastScroll(false) }
  }, [settings.enabled, settings.contextualProps])

  const live = useRef({ idle, talking, mayMove, onReaction, settings })
  useEffect(() => { live.current = { idle, talking, mayMove, onReaction, settings } })

  const timers = useRef(new Set<number>())
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.current.delete(id); fn() }, ms)
    timers.current.add(id)
    return id
  }, [])
  useEffect(() => () => { timers.current.forEach(id => window.clearTimeout(id)); timers.current.clear() }, [])

  const state = useCallback((): Pick<Awareness, 'self' | 'user'> => {
    const l = live.current
    return {
      self: { asleep: l.idle.state === 'asleep', talking: l.talking, walking: stage.frame.phase !== 'idle', mayMove: l.mayMove },
      user: { present: typeof document === 'undefined' || document.visibilityState !== 'hidden', idle: l.idle.state !== 'awake' },
    }
  }, [stage])

  // The reaction, through the systems. Tokens keep a later reaction from being undone by an earlier one's timers.
  const moodToken = useRef(0)
  const walkToken = useRef(0)
  const announceToken = useRef(0)
  const announceForReaders = useCallback((message: string) => {
    const token = ++announceToken.current
    setAnnounce(message)
    // Clear the live region so an identical observation can be announced again later.
    later(() => { if (announceToken.current === token) setAnnounce('') }, 5000)
  }, [later])
  const carryOut = useCallback((event: OttoEvent, r: Reaction) => {
    live.current.onReaction?.(event, r)
    if (r.size === 'none') return
    if (r.wake) live.current.idle.wake()
    if (r.face) {
      const token = ++moodToken.current
      setMood(r.face)
      later(() => { if (moodToken.current === token) setMood(null) }, r.faceMs ?? 1500)
    }
    const attentionText = attentionAnnouncement(event, r)
    if (attentionText) announceForReaders(attentionText)
    else if (r.say) announceForReaders(r.say)
    if (r.say && r.size === 'big') { setBubble(r.say); later(() => setBubble(''), 3500) }
    const look = () => {
      if (r.look === 'user') stage.lookAt(null)
      else if (r.look !== undefined) {
        stage.lookAt(r.look, (r.lookMs ?? 1200) / 1000)
        if (r.turn) stage.turnToward(r.look, Math.min(2, (r.lookMs ?? 1200) / 1000))
      }
    }
    const gesture = () => { if (r.gesture) gestures.play(r.gesture, { intensity: r.gestureIntensity }) }
    if (!r.walk) { look(); gesture(); return }
    // Walk there, then look and gesture on arrival; back home a little later, unless something else moved him since.
    const token = ++walkToken.current
    void stage.moveToElement(r.walk).then(arrived => {
      if (walkToken.current !== token) return
      look(); gesture()
      if (!arrived) return
      const there = stage.goal
      later(() => {
        if (walkToken.current === token && stage.goal === there && stage.frame.phase === 'idle') void stage.goHome()
      }, live.current.settings.returnAfterMs)
    })
  }, [stage, gestures, later, announceForReaders])

  // Tasks: shown on his face only once they have run a while; nothing at all for a quick one.
  const taskTimer = useRef<number | undefined>(undefined)
  const watchTasks = useCallback(() => {
    window.clearInterval(taskTimer.current)
    let looked: string | null = null
    const check = () => {
      const now = performance.now()
      const ask = reactor.activeAsk(now)
      const t = reactor.activeTask(now)
      const any = ask !== null || reactor.awareness(state(), now).app.tasks.length > 0
      if (!any) { window.clearInterval(taskTimer.current); taskTimer.current = undefined; setTaskLook({ face: null, thinking: false, asking: false, question: '' }); return }
      // A question to the visitor comes before anything else Otto is busy with.
      // The question stays in his bubble while it is open, so a sighted visitor can read what they are being asked.
      if (ask) { setTaskLook(was => was.asking && was.question === (ask.message ?? '') ? was : { face: 'alert', thinking: false, asking: true, question: ask.message ?? '' }); return }
      if (!t) { setTaskLook(was => was.asking ? { face: null, thinking: false, asking: false, question: '' } : was); return }
      if (looked !== t.id && t.where !== undefined && !live.current.talking) { looked = t.id; stage.lookAt(t.where, 1.5) }
      const thinking = t.ms >= live.current.settings.thinkingAfterMs
      const { face } = taskFace(t.ms, live.current.settings.thinkingAfterMs)
      setTaskLook(was => (was.face === face && was.thinking === thinking && !was.asking ? was : { face, thinking, asking: false, question: '' }))
    }
    taskTimer.current = window.setInterval(check, 200)
  }, [reactor, state, stage])
  useEffect(() => () => window.clearInterval(taskTimer.current), [])

  const handle = useCallback((event: OttoEvent) => {
    const now = performance.now()
    // A prop change is what Otto looks like, not a reaction, so it skips the dampers (asleep, talking, cooldown, repeats)
    // that exist to keep faces and gestures from annoying anyone: it is applied whenever awareness is on, like a face the host sets.
    if (isPropEvent(event)) {
      if (live.current.settings.enabled) setWorn(was => applyPropEvent(was, event))
      return
    }
    if (event.type === 'idle') live.current.idle.idleNow()
    // Moments that suggest a prop for a while (a guided task is one the host marks `data: { guided: true }`).
    if (event.type === 'arrive' && event.importance === 'major') { setMajorArrive(true); later(() => setMajorArrive(false), 12_000) }
    if (event.type === 'success' || event.type === 'complete') { setTaskFinished(true); later(() => setTaskFinished(false), 6000) }
    if (event.type === 'task' && event.data?.guided === true && event.task) { guidedIds.current.add(event.task); setGuidedTask(true) }
    else if (event.task && guidedIds.current.delete(event.task)) setGuidedTask(guidedIds.current.size > 0)
    const reaction = reactor.decide(event, state(), now)
    carryOut(event, reaction)
    if (event.type === 'task' || event.type === 'permission') watchTasks()
    // Back after missing something: the latest thing that went wrong or needed them, once.
    if (event.type === 'arrive') {
      const missed = reactor.takeMissed()
      const last = missed[missed.length - 1]
      if (last) later(() => carryOut(last, reactor.decide({ ...last, importance: 'normal' }, state(), performance.now())), 1600)
    }
  }, [reactor, state, carryOut, watchTasks, later])

  useEffect(() => events?.subscribe(handle), [events, handle])

  // What Otto notices by himself.
  useEffect(() => {
    if (!settings.enabled || !settings.noticePresence || typeof document === 'undefined') return
    let leftAt = 0
    const onVisibility = () => {
      const now = performance.now()
      if (document.visibilityState === 'hidden') { leftAt = now; handle({ type: 'leave' }); return }
      const away = leftAt ? now - leftAt : 0
      leftAt = 0
      if (away >= settings.awayMs) handle({ type: 'arrive', importance: away >= settings.awayMs * 10 ? 'major' : 'normal' })
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [settings.enabled, settings.noticePresence, settings.awayMs, handle])

  useEffect(() => {
    const el = robot.current
    if (!el || !settings.enabled) return
    let dwell: number | undefined
    const onEnter = () => { window.clearTimeout(dwell); dwell = window.setTimeout(() => handle({ type: 'interact', topic: 'hover' }), 600) }
    const onLeave = () => window.clearTimeout(dwell)
    const onDown = () => window.clearTimeout(dwell) // the press itself (tap, pet, poke, carry) is useTouch's
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onDown)
    return () => {
      window.clearTimeout(dwell)
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointerdown', onDown)
    }
  }, [robot, settings.enabled, handle])
  useTouch({ robot, enabled: settings.enabled, stage, handle })

  // Media playing on the page: he listens along, musical, for as long as anything plays. Otto's own voice is Web Audio, not a
  // media element, so it never counts. Captured at the document because media events do not bubble.
  const [mediaPlaying, setMediaPlaying] = useState(false)
  useEffect(() => {
    if (!settings.enabled || typeof document === 'undefined') return
    const playing = new Set<EventTarget>()
    const isMedia = (t: EventTarget | null): t is HTMLMediaElement => typeof HTMLMediaElement !== 'undefined' && t instanceof HTMLMediaElement
    const audible = (m: HTMLMediaElement) => isAudiblePlayback({ paused: m.paused || m.ended, muted: m.muted, volume: m.volume, hasSrcObject: m.srcObject != null })
    // An element removed from the page is paused by the browser, but its `pause` never reaches the document, so entries are
    // also pruned here: detached or no longer audible ones go, and a slow sweep runs while anything is thought to be playing.
    let sweep = 0
    const refresh = () => {
      for (const t of [...playing]) if (!isMedia(t) || !t.isConnected || !audible(t)) playing.delete(t)
      setMediaPlaying(playing.size > 0)
      if (playing.size > 0 && !sweep) sweep = window.setInterval(refresh, 2000)
      else if (playing.size === 0 && sweep) { window.clearInterval(sweep); sweep = 0 }
    }
    const update = (e: Event) => {
      if (!isMedia(e.target)) return
      if (audible(e.target)) playing.add(e.target); else playing.delete(e.target)
      refresh()
    }
    const stops = ['play', 'playing', 'pause', 'ended', 'emptied', 'error', 'volumechange'] as const
    for (const t of stops) document.addEventListener(t, update, true)
    return () => {
      for (const t of stops) document.removeEventListener(t, update, true)
      if (sweep) window.clearInterval(sweep)
      playing.clear()
      setMediaPlaying(false)
    }
  }, [settings.enabled])

  // A low battery: a moment of the lowBattery face, through the usual reaction path. If he is asleep or nobody is looking when
  // it happens the reaction would be dropped (and the watcher only reports once), so the report is held and said when he is
  // awake and the visitor is back. A recovery drops it.
  const lowPending = useRef(false)
  const flushLow = useCallback(() => {
    if (!lowPending.current) return
    const s = state()
    if (!s.user.present || s.self.asleep) return
    lowPending.current = false
    handle({ type: 'express', importance: 'minor', topic: 'battery', message: 'Your battery is low', data: { expression: 'lowBattery', faceMs: 5000 } })
  }, [handle, state])
  useEffect(() => {
    if (!settings.enabled) return
    const stop = watchLowBattery(() => { lowPending.current = true; flushLow() }, undefined, () => { lowPending.current = false })
    const onVisible = () => { if (document.visibilityState === 'visible') flushLow() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { stop(); document.removeEventListener('visibilitychange', onVisible); lowPending.current = false }
  }, [settings.enabled, flushLow])
  const awakeNow = idle.state !== 'asleep'
  useEffect(() => { if (awakeNow) flushLow() }, [awakeNow, flushLow])

  // A long quiet while awake (he has looked around and nobody has come back), before he falls asleep: bored.
  const idleState = idle.state
  useEffect(() => {
    if (!settings.enabled || idleState !== 'idle') return
    const wait = boredDelayMs(idleTimes.idleLookAroundMs, idleTimes.sleepTimeoutMs)
    const id = window.setTimeout(() => handle({ type: 'express', importance: 'minor', topic: 'bored', data: { expression: 'bored', faceMs: 4000 } }), wait)
    return () => window.clearTimeout(id)
  }, [settings.enabled, idleTimes.sleepTimeoutMs, idleTimes.idleLookAroundMs, idleState, handle])

  const awareness = useCallback(() => reactor.awareness(state(), performance.now()), [reactor, state])
  const ambient: RobotExpression | null = mediaPlaying && !talking && idle.state !== 'asleep' ? 'musical' : null
  const signals = { dark, fastScroll, majorArrive, taskFinished, guidedTask, liveSession: talking }
  const contextFace = settings.enabled && idle.state !== 'asleep' && !talking ? contextualFace(signals, settings.contextualProps) ?? null : null
  // Only the moment's suggestion; the host's props and the avatar's (`worn`) win over it where the stage layers them.
  const contextual = useMemo(
    () => (settings.enabled ? contextualProp(signals, settings.contextualProps) : {}),
    [settings.enabled, settings.contextualProps, dark, fastScroll, majorArrive, taskFinished, guidedTask, talking]) // eslint-disable-line react-hooks/exhaustive-deps
  return { worn, contextual, face: mood ?? taskLook.face ?? contextFace ?? ambient, thinking: taskLook.thinking, asking: taskLook.asking, bubble: bubble || taskLook.question, announce, awareness }
}
