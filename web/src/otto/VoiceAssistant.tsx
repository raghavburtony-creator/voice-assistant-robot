// The voice panel: status, the conversation as text, typing, push-to-talk or open mic, consent, and the "Hey Otto" switch.
// Everything Otto says is also written here, so the panel works for people who cannot hear it and with a screen reader.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ASSISTANT_NAME } from '../otto.config'
import type { AnswerLength } from './consent'
import { memoryProposalCopy, pendingCopy, type AssistantCard, type MemoryProposal, type MemoryProposalStatus } from './messages'
import type { MemoryProposalEntry, PendingCard } from './useVoiceAssistant'
import ScreenShare, { canShare } from './ScreenShare'
import SignInput from './sign/SignInput'
import GestureControl from './gesture-control/GestureControl'
import type { GestureNavigation } from './gesture-control/gesture'
import { Button, Icon, IconButton, Notice } from './ui'
import { NO_RETRY_CODES, type useVoiceAssistant } from './useVoiceAssistant'
import type { PhoneARControls } from './robot/usePhoneAR'
import { recognitionCtor, useWakeSetting } from './wakeWord'
import './voice.css'

type Assistant = ReturnType<typeof useVoiceAssistant>

/** Sample questions shown as chips before the first message. Each one is sent as if typed. */
const SUGGESTIONS = ['What can this app do?', 'Take me to Features', 'Show me a message']

/**
 * A card from the show_card tool: the visual channel, for what reads better than it sounds. Everything is text (React
 * escapes it): no HTML, no links, nothing the model wrote is run or followed (D-02, D-18). A follow-up is sent only when
 * the visitor presses it, as if typed.
 */
export function VoiceCard({ card, onAsk }: { card: AssistantCard; onAsk: (text: string) => boolean | void }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    if (!card.code || typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(card.code).then(() => setCopied(true), () => {})
  }
  return <article className="voice-assistant__card" aria-label={`Card: ${card.title}`}>
    <h3 className="voice-assistant__card-title">{card.title}</h3>
    <p className="voice-assistant__card-body">{card.body}</p>
    {card.code && <div className="voice-assistant__card-code">
      <pre><code>{card.code}</code></pre>
      <Button variant="text" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
    </div>}
    {card.followUps && <ul className="voice-assistant__chips" aria-label="Ask next">
      {card.followUps.map(question => <li key={question}>
        <button type="button" className="voice-assistant__chip" onClick={() => onAsk(question)}>{question}</button>
      </li>)}
    </ul>}
  </article>
}

/**
 * Work that needs the visitor, as text (D-06): why, what, how risky and until when, with the one set of buttons its reason
 * needs. It never shows what a worker wrote beyond its short label, and a card whose time has passed says "Expired" and can
 * only be dismissed. Used for a background task's pending item and for a high-risk tool's approval request alike.
 */
export function PendingCardView({ card, now, onAnswer, onDismiss }: {
  card: PendingCard
  now: number
  onAnswer: (card: PendingCard, answer: { approved: boolean } | { confirmed: boolean } | { retry: boolean } | { text: string }) => unknown
  onDismiss: (id: string) => void
}) {
  const [text, setText] = useState('')
  const copy = pendingCopy(card.reason)
  const expired = card.expired === true || card.expires_at <= now
  const until = new Date(card.expires_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const answer = (yes: boolean) => onAnswer(card, card.reason === 'approval' ? { approved: yes }
    : card.reason === 'confirmation' ? { confirmed: yes } : { retry: yes })
  return <article className="voice-assistant__pending" aria-label={`Needs you: ${card.action}`}>
    <h3 className="voice-assistant__card-title">{copy.heading}</h3>
    <p className="voice-assistant__card-body">{card.action}</p>
    <p className="voice-assistant__pending-meta">Risk: {card.risk}. {expired ? 'Expired.' : `Answer by ${until}.`}</p>
    {expired
      ? <Button variant="text" aria-label={`Dismiss: ${card.action}`} onClick={() => onDismiss(card.id)}>Dismiss</Button>
      : card.reason === 'input'
        ? <form className="voice-assistant__pending-form" onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (text.trim() && onAnswer(card, { text: text.trim().slice(0, 200) }) !== false) setText('')
        }}>
          <label className="ui-visually-hidden" htmlFor={`pending-${card.id}`}>Your answer</label>
          <input id={`pending-${card.id}`} className="voice-assistant__pending-input" type="text" maxLength={200} value={text}
            onChange={event => setText(event.target.value)} placeholder="Your answer" />
          <Button type="submit" variant="text" disabled={!text.trim()}>Send</Button>
        </form>
        : <div className="voice-assistant__pending-buttons">
          <Button variant="text" aria-label={`${copy.yes}: ${card.action}`} onClick={() => answer(true)}>{copy.yes}</Button>
          <Button variant="text" aria-label={`${copy.no}: ${card.action}`} onClick={() => answer(false)}>{copy.no}</Button>
        </div>}
  </article>
}

function memoryProposalStatusText(status: MemoryProposalStatus, operation: MemoryProposal['operation']): string {
  const copy = memoryProposalCopy(operation)
  switch (status) {
    case 'saving': return copy.busy
    case 'discarding': return operation === 'add' ? 'Not saving this memory…' : 'Leaving this memory as it is…'
    case 'saved': return copy.done
    case 'discarded': return operation === 'add' ? 'Not saved.' : 'No change made.'
    case 'expired': return 'This request expired. Ask Otto again to create a new one.'
    case 'unavailable': return 'Memory is no longer enabled for this session.'
    case 'failed': return 'The memory could not be saved.'
    default: return ''
  }
}

function VoiceMemoryProposal({ proposal, onResolve }: {
  proposal: MemoryProposalEntry
  onResolve: (requestId: string, accepted: boolean) => boolean
}) {
  const pending = proposal.status === 'pending'
  const copy = memoryProposalCopy(proposal.operation)
  return <article className="voice-assistant__memory" aria-label="Memory request">
    <h3 className="voice-assistant__card-title">{copy.title}</h3>
    <p className="voice-assistant__card-body">{proposal.content}</p>
    <p className="voice-assistant__why">
      {proposal.redacted ? copy.redactedWhy : copy.why}
      {' '}The request expires after 2 minutes.
    </p>
    {pending
      ? <div className="voice-assistant__consent-actions">
          <Button variant="tonal" onClick={() => onResolve(proposal.request_id, true)}>{copy.confirm}</Button>
          <Button variant="text" onClick={() => onResolve(proposal.request_id, false)}>Not now</Button>
        </div>
      : <p className="voice-assistant__memory-status" role="status">{memoryProposalStatusText(proposal.status, proposal.operation)}</p>}
  </article>
}

const ANSWER_LENGTHS: readonly { value: AnswerLength; label: string }[] = [{ value: 'short', label: 'Short' }, { value: 'detailed', label: 'Detailed' }]

export default function VoiceAssistant({ assistant, onClose, currentPage, gestureNavigation, phoneAR, robotVisible = true }: {
  assistant: Assistant
  onClose: () => void
  currentPage: string
  gestureNavigation?: GestureNavigation
  phoneAR: PhoneARControls
  robotVisible?: boolean
}) {
  const {
    status, transcript, error, errorCode, endedMessage, actions, micMuted, micSilent, micNote, micReady, levelRef,
    consent, consentAsked, talkMode, talking, answerLength, limitWarning, waking, clearContinuity,
    memoryProposals, resolveMemoryProposal, memoryAvailable, memoryEnabled, memoryItems, memoryManageResult,
    setMemoryEnabled, refreshMemory, forgetMemory, forgetAllMemories, backgroundTasks, stopBackgroundTask,
    pauseBackgroundTask, resumeBackgroundTask, pendingCards, answerPending, dismissPending, workAvailable, workEnabled, setWorkEnabled,
    contextUsage, handoffOptions, handoffResult, handoffSaving, saveHandoff,
  } = assistant
  const [draft, setDraft] = useState('')
  const [selectedHandoffTasks, setSelectedHandoffTasks] = useState<string[]>([])
  const [selectedHandoffDecisions, setSelectedHandoffDecisions] = useState<string[]>([])
  // The pressed "Forget the saved AR spot" button goes away; its confirmation takes focus so it isn't dropped (#220).
  const [arSpotForgotten, setArSpotForgotten] = useState(false)
  const arForgottenRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (arSpotForgotten) arForgottenRef.current?.focus({ preventScroll: true })
  }, [arSpotForgotten])
  useEffect(() => {
    if (phoneAR.phase === 'active') setArSpotForgotten(false)
  }, [phoneAR.phase])
  // A card shows "Expired" once its time has passed, so the clock is read while there is a card (every 5 s is enough).
  const [now, setNow] = useState(() => Date.now() / 1000)
  const hasPending = pendingCards.length > 0
  useEffect(() => {
    if (!hasPending) return
    setNow(Date.now() / 1000)
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 5000)
    return () => window.clearInterval(timer)
  }, [hasPending])
  const [confirmForgetAll, setConfirmForgetAll] = useState(false)
  useEffect(() => {
    const tasks = new Set(handoffOptions?.tasks.map(task => task.id) ?? [])
    const decisions = new Set(handoffOptions?.decisions.map(decision => decision.id) ?? [])
    setSelectedHandoffTasks(current => current.filter(id => tasks.has(id)))
    setSelectedHandoffDecisions(current => current.filter(id => decisions.has(id)))
  }, [handoffOptions])
  const [wakeOn, setWakeOn] = useWakeSetting()
  const canWake = recognitionCtor() !== null
  const log = useRef<HTMLOListElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const consentTitle = useRef<HTMLHeadingElement>(null)
  const meter = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLElement>(null)
  const active = status === 'connecting' || status === 'listening' || status === 'speaking'
  const connected = status === 'listening' || status === 'speaking'
  const canType = active && status !== 'connecting'
  const latestAction = actions[actions.length - 1]
  const showConsent = consent === null && consentAsked
  /** The browser is sending the listener's voice right now. */
  const micSending = micReady && (talkMode === 'open' ? !micMuted : talking)
  const showMeter = status === 'listening' && micSending

  useEffect(() => { title.current?.focus() }, [])
  // The card replaces the button that asked for it, so focus moves to the card's heading.
  useEffect(() => { if (showConsent) consentTitle.current?.focus() }, [showConsent])
  // The meter follows the mic level without re-rendering anything: the hook writes a ref, this reads it once a frame.
  // It shows the listener's own sound, not an animation, so it keeps updating under reduced motion.
  useEffect(() => {
    if (!showMeter) return
    let frame = 0
    const draw = () => {
      meter.current?.style.setProperty('--level', String(Math.min(1, levelRef.current * 4)))
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [showMeter, levelRef])
  // The panel floats over the page, so the page keeps a focused control clear of it (App.css reads --voice-panel-space on a phone: its height and 16 px of room).
  useEffect(() => {
    const root = document.documentElement
    const measure = () => { if (panel.current) root.style.setProperty('--voice-panel-space', `${panel.current.offsetHeight + 16}px`) }
    measure()
    const watch = typeof ResizeObserver === 'undefined' || !panel.current ? undefined : new ResizeObserver(measure)
    if (panel.current) watch?.observe(panel.current)
    return () => { watch?.disconnect(); root.style.removeProperty('--voice-panel-space') }
  }, [])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [transcript])

  const statusText = {
    idle: 'Not connected.',
    connecting: 'Connecting...',
    listening: !micReady ? 'Ready. Type a question below.'
      : talkMode === 'push' ? (talking ? 'Listening. Press Talk again when you are done.' : 'Press Talk to speak, or type a question below.')
      : micMuted ? 'Microphone off. Type a question below.' : 'Listening. Speak any time.',
    speaking: micSending ? 'Speaking. Talk to interrupt.' : 'Speaking.',
    ended: endedMessage || 'The conversation has ended.',
    error: error || 'The voice guide stopped unexpectedly.',
  }[status]

  // The Undo button goes away once pressed (nothing undoes an undo), so focus moves to the panel title instead of being lost.
  function undo() {
    assistant.undo()
    title.current?.focus()
  }

  // The card and the warning go away once answered, so focus moves to the panel title instead of being lost.
  function choose(choice: 'mic' | 'text') {
    assistant.chooseConsent(choice)
    title.current?.focus()
  }

  function continueSession() {
    assistant.continueSession()
    title.current?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (assistant.sendText(draft)) setDraft('')
  }

  // Escape closes the panel from anywhere inside it. App puts focus back on the button that opened it.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      onClose()
    }
  }

  const micOff = connected && !micSending
  const orbClass = ['voice-assistant__orb', `voice-assistant__orb--${status}`, micOff && 'is-muted'].filter(Boolean).join(' ')

  return <>
  {/* data-otto-private: the conversation is the visitor's own words; the page snapshot for the model never reads it. */}
  <section ref={panel} className="voice-assistant" role="region" aria-labelledby="voice-assistant-title" onKeyDown={onKeyDown} data-otto-private="">
    <span className="voice-assistant__handle" aria-hidden="true" />
    <header className="voice-assistant__header">
      <span className={orbClass} aria-hidden="true">
        <Icon className="voice-assistant__icon" name={status === 'speaking' ? 'volume' : micOff ? 'mic-off' : 'mic'} size={28} />
      </span>
      <div className="voice-assistant__heading">
        <h2 id="voice-assistant-title" ref={title} tabIndex={-1}>Voice guide</h2>
        <p className={status === 'error' ? 'voice-assistant__status is-error' : 'voice-assistant__status'} >{statusText}</p>
        {showMeter && <span ref={meter} className="voice-assistant__meter" aria-hidden="true"><span className="voice-assistant__meter-fill" /></span>}
      </div>
      <IconButton aria-label="Close voice guide" onClick={onClose}><Icon className="voice-assistant__icon" name="close" /></IconButton>
    </header>

    {gestureNavigation && <GestureControl currentPage={currentPage} navigation={gestureNavigation} />}

    <section className="voice-assistant__ar" aria-label="Phone augmented reality">
      <div>
        <h3>Phone AR</h3>
        <p className="voice-assistant__why">AR uses your phone's camera and motion tracking while active. Choose a floating view, place Otto on a detected surface, or attach him to a target pose you point at and confirm. Hit testing and anchor tracking stay in this browser. Where the browser can save a spot, Otto offers to remember it, and keeps only the browser's id for that spot.</p>
      </div>
      {!robotVisible
        ? <p className="voice-assistant__why">Enable the robot to use phone AR. Otto's voice and text controls remain available.</p>
        : phoneAR.phase === 'active'
          ? <div className="voice-assistant__ar-actions">
              <p role="status">{phoneAR.placementNotice ?? (phoneAR.placementMode === 'floating'
                ? 'Otto is floating in front of you. Move your phone to look around him.'
                : phoneAR.placed
                  ? 'Otto is placed at the pose you selected.'
                  : phoneAR.hasPlacementHit
                    ? 'A surface or target pose is ready. Confirm to place Otto.'
                    : 'Aim your phone at a surface or target pose.')}</p>
              <Button variant="tonal" onClick={phoneAR.exit}>Exit AR</Button>
            </div>
          : phoneAR.phase === 'starting'
            ? <p role="status" className="voice-assistant__why">Starting the AR session…</p>
            : phoneAR.supported === null
              ? <p role="status" className="voice-assistant__why">Checking this Android browser for WebXR AR…</p>
              : phoneAR.supported
                ? phoneAR.phase === 'error'
                  ? <Button variant="tonal" onClick={() => { void phoneAR.start('floating') }}>Try AR again</Button>
                  : <div className="voice-assistant__ar-actions">
                      <p className="voice-assistant__why">Choose a presentation mode. Surface placement uses a reticle; target attachment uses only the pose you point at and confirm.</p>
                      <Button variant="tonal" onClick={() => { void phoneAR.start('floating') }}>View Otto in AR</Button>
                      <Button variant="tonal" onClick={() => { void phoneAR.start('surface') }}>Place Otto on a surface</Button>
                      <Button variant="tonal" onClick={() => { void phoneAR.start('object') }}>Attach Otto to a chosen target</Button>
                    </div>
                : <p className="voice-assistant__why">Phone AR currently requires a compatible Android phone and browser with WebXR immersive AR. iPhones keep the regular 2D Otto experience.</p>}
      {phoneAR.savedPlacement && phoneAR.phase !== 'active' && phoneAR.phase !== 'starting' && (
        <div className="voice-assistant__ar-saved">
          <p className="voice-assistant__why">You saved a spot for Otto on this device. Only the browser's id for it is kept, for up to 30 days.</p>
          <Button variant="tonal" onClick={() => {
            phoneAR.forgetSavedPlacement()
            setArSpotForgotten(true)
          }}>Forget the saved AR spot</Button>
        </div>
      )}
      {arSpotForgotten && !phoneAR.savedPlacement && phoneAR.phase !== 'active' && (
        <p ref={arForgottenRef} tabIndex={-1} role="status" className="voice-assistant__why">The saved AR spot is forgotten.</p>
      )}
      {phoneAR.error && <p className="voice-assistant__ar-error" role="alert">{phoneAR.error}</p>}
    </section>

    {/* Only these three changes are announced: Listening and Speaking come back after every reply and would talk over the guide. */}
    <p className="ui-visually-hidden" role="status">{status === 'connecting' || status === 'error' || status === 'ended' ? statusText : ''}</p>

    {status === 'connecting' && waking && <p className="voice-assistant__why">Waking {ASSISTANT_NAME} up, this can take a minute.</p>}

    {showConsent && <section className="voice-assistant__consent" role="region" aria-labelledby="voice-consent-title">
      <h3 id="voice-consent-title" ref={consentTitle} tabIndex={-1}>Use your microphone?</h3>
      <p>
        {ASSISTANT_NAME} can hear you through your microphone. While the conversation is open, your voice and what you type are sent
        to Google's Gemini to answer you. This app saves none of it.
      </p>
      {/* Neither choice is the default: the same variant and size, side by side. */}
      <div className="voice-assistant__consent-actions">
        <Button variant="tonal" onClick={() => choose('mic')}><Icon className="voice-assistant__icon" name="mic" size={20} />Allow microphone</Button>
        <Button variant="tonal" onClick={() => choose('text')}><Icon className="voice-assistant__icon" name="send" size={20} />Use text only</Button>
      </div>
      <label className="ui-choice">
        <input type="checkbox" checked={talkMode === 'open'} aria-describedby="voice-consent-open-why"
          onChange={event => assistant.setTalkMode(event.target.checked ? 'open' : 'push')} />
        <span>Keep the microphone open</span>
      </label>
      <p id="voice-consent-open-why" className="voice-assistant__why">
        Off: press Talk each time you speak. On: {ASSISTANT_NAME} listens until you mute it, and turns the microphone off after 60 seconds with no speech.
      </p>
    </section>}

    {active && <section className="voice-assistant__lengths" aria-label="Task continuity">
      <p>Task continuity is controlled by this app. You can clear the saved guided task for this identity.</p>
      <Button variant="text" onClick={clearContinuity}>Clear saved task</Button>
    </section>}

    {limitWarning && <Notice variant="warning" action={{ label: 'Continue', onClick: continueSession }}>
      {ASSISTANT_NAME} will stop in 1 minute. Continue?
    </Notice>}

    {micNote && active && <Notice>{micNote}</Notice>}

    {micSilent && status === 'listening' && micSending && <Notice variant="warning">
      We cannot hear your microphone. Check which microphone your computer is using in its sound settings, or type your question below.
    </Notice>}

    {canShare() && <ScreenShare open={connected} sendCapture={assistant.sendCapture} sendFrame={assistant.sendFrame} />}

    {/* Sign input (D-29): renders nothing unless the app plugs in a recognizer; the kit ships none. */}
    <SignInput open={connected} sendText={assistant.sendText} />

    <ol className="voice-assistant__log" ref={log} aria-label="Conversation">
      {transcript.length === 0 && <li className="voice-assistant__hint">Ask what a page does, how to use it, or say where you want to go.</li>}
      {transcript.map(entry => entry.card
        ? <li key={entry.id} className="voice-assistant__line voice-assistant__line--card"><VoiceCard card={entry.card} onAsk={assistant.sendText} /></li>
        : <li key={entry.id} className={`voice-assistant__line voice-assistant__line--${entry.role}`}>
          <span className="ui-visually-hidden">{entry.role === 'user' ? 'You said:' : 'Guide said:'} </span>{entry.text}
        </li>)}
    </ol>

    {backgroundTasks.length > 0 && <ul className="voice-assistant__tasks" aria-label="Running in the background">
      {backgroundTasks.map(task => <li key={task.id}>
        <span>{task.label}{task.state === 'paused' ? ' (paused)' : task.state === 'interrupted' ? ' (restarting)' : ''}</span>
        {task.state === 'paused'
          ? <Button variant="text" aria-label={`Resume: ${task.label}`} onClick={() => resumeBackgroundTask(task.id)}>Resume</Button>
          : task.state !== 'interrupted' && <Button variant="text" aria-label={`Pause: ${task.label}`} onClick={() => pauseBackgroundTask(task.id)}>Pause</Button>}
        <Button variant="text" aria-label={`Stop: ${task.label}`} onClick={() => stopBackgroundTask(task.id)}>Stop</Button>
      </li>)}
    </ul>}

    {pendingCards.length > 0 && <section className="voice-assistant__pending-list" aria-label="Needs you" aria-live="polite">
      {pendingCards.map(card => <PendingCardView key={card.id} card={card} now={now} onAnswer={answerPending} onDismiss={dismissPending} />)}
    </section>}

    {memoryProposals.length > 0 && <section className="voice-assistant__memory-list" aria-label="Memory requests">
      {memoryProposals.map(proposal => <VoiceMemoryProposal
        key={proposal.request_id}
        proposal={proposal}
        onResolve={resolveMemoryProposal}
      />)}
    </section>}

    {active && workAvailable && <section className="voice-assistant__work" aria-label="Background work">
      <label className="ui-choice">
        <input type="checkbox" checked={workEnabled} onChange={event => {
          setWorkEnabled(event.target.checked)
          if (!event.target.checked) {
            setSelectedHandoffTasks([])
            setSelectedHandoffDecisions([])
          }
        }} />
        <span>Keep my background work between visits</span>
      </label>
      <p className="voice-assistant__why">
        {workEnabled
          ? 'Background searches and their one-line results are kept on the server for 30 days, so they can finish after you leave. Turn this off to delete them.'
          : 'Off: background work ends when this conversation does and nothing is kept.'}
      </p>
    </section>}

    {active && contextUsage && <p className="voice-assistant__memory-status" role={contextUsage.level === 'critical' ? 'alert' : 'status'}>
      {contextUsage.level === 'critical'
        ? `Conversation context is nearly full (${contextUsage.percent}%). Start a new session soon to keep talking.`
        : `Conversation context is getting full (${contextUsage.percent}%). Otto is compressing older context automatically.`}
    </p>}

    {active && workAvailable && <section className="voice-assistant__work" aria-label="Conversation continuity">
      {workEnabled
        ? <>
            <h3>Continue selected work in another session</h3>
            <p className="voice-assistant__why">Choose current tasks or pending approvals to show in your next session. Only their identifiers are kept for up to 24 hours—never results, arguments, transcripts or text you type. Your selection is used once.</p>
            {handoffOptions && handoffOptions.tasks.length > 0 && <fieldset>
              <legend>Tasks</legend>
              {handoffOptions.tasks.map(task => <label className="ui-choice" key={task.id}>
                <input type="checkbox" checked={selectedHandoffTasks.includes(task.id)} onChange={event => {
                  setSelectedHandoffTasks(current => event.target.checked
                    ? [...current, task.id].slice(-4)
                    : current.filter(id => id !== task.id))
                }} />
                <span>{task.title} · {task.state}</span>
              </label>)}
            </fieldset>}
            {handoffOptions && handoffOptions.decisions.length > 0 && <fieldset>
              <legend>Pending approvals</legend>
              {handoffOptions.decisions.map(decision => <label className="ui-choice" key={decision.id}>
                <input type="checkbox" checked={selectedHandoffDecisions.includes(decision.id)} onChange={event => {
                  setSelectedHandoffDecisions(current => event.target.checked
                    ? [...current, decision.id].slice(-4)
                    : current.filter(id => id !== decision.id))
                }} />
                <span>{decision.tool_label} · {decision.risk} risk</span>
              </label>)}
            </fieldset>}
            {(!handoffOptions || (!handoffOptions.tasks.length && !handoffOptions.decisions.length)) &&
              <p className="voice-assistant__why">There are no current tasks or pending approvals to carry forward.</p>}
            <Button variant="tonal" disabled={handoffSaving || (!selectedHandoffTasks.length && !selectedHandoffDecisions.length)} onClick={() => {
              saveHandoff(selectedHandoffTasks, selectedHandoffDecisions)
            }}>{handoffSaving ? 'Saving selection…' : 'Save selected work for next session'}</Button>
            {handoffResult && <p className="voice-assistant__memory-status" role="status">
              {handoffResult.status === 'saved'
                ? `Saved ${handoffResult.task_count ?? 0} task and ${handoffResult.decision_count ?? 0} approval reference(s) for one use within 24 hours.`
                : handoffResult.status === 'unavailable' ? 'Turn on background work to save a handoff selection.'
                  : handoffResult.status === 'invalid' ? 'One or more selected items are no longer available. Refresh the list and try again.'
                    : 'The selection could not be saved. Please try again.'}
            </p>}
          </>
        : <p className="voice-assistant__why">Turn on “Keep my background work between visits” to select tasks or pending approvals for your next session. Nothing is saved automatically.</p>}
    </section>}

    {active && <section className="voice-assistant__memory-panel" aria-labelledby="voice-memory-title">
      <div className="voice-assistant__memory-heading">
        <div>
          <h3 id="voice-memory-title">Memory</h3>
          <p className="voice-assistant__why">Saved facts stay with this browser. Memory is off until you turn it on.</p>
        </div>
        <label className="ui-choice">
          <input type="checkbox" checked={memoryEnabled} disabled={!memoryAvailable} onChange={event => {
            setConfirmForgetAll(false)
            setMemoryEnabled(event.target.checked)
          }} />
          <span>Use memory</span>
        </label>
      </div>
      {!memoryAvailable && memoryManageResult?.operation === 'forget_all' && memoryManageResult.status === 'forgotten' &&
        <p className="voice-assistant__memory-status" role="status">Memory and saved task continuity were cleared. Start a new session to use memory again.</p>}
      {!memoryAvailable && !(memoryManageResult?.operation === 'forget_all' && memoryManageResult.status === 'forgotten') &&
        <p className="voice-assistant__memory-status" role="status">Memory unavailable — this browser has no owner (cookies blocked or server not configured).</p>}
      {memoryEnabled
        ? <>
            <div className="voice-assistant__memory-actions">
              <Button variant="text" onClick={refreshMemory}>Refresh</Button>
              {memoryItems.length > 0 && !confirmForgetAll && <Button variant="text" onClick={() => setConfirmForgetAll(true)}>Forget all</Button>}
            </div>
            {confirmForgetAll && <div className="voice-assistant__memory-confirm" role="group" aria-label="Confirm forgetting all memories">
              <p>Forget all {memoryItems.length} saved memories and remove saved task continuity for this browser? This cannot be undone.</p>
              <div className="voice-assistant__consent-actions">
                <Button variant="tonal" onClick={() => {
                  forgetAllMemories()
                  setConfirmForgetAll(false)
                }}>Confirm forget all</Button>
                <Button variant="text" onClick={() => setConfirmForgetAll(false)}>Cancel</Button>
              </div>
            </div>}
            {memoryManageResult && <p className="voice-assistant__memory-status" role="status">
              {memoryManageResult.status === 'forgotten'
                ? memoryManageResult.operation === 'forget_all'
                  ? `Forgot ${memoryManageResult.count ?? 0} saved memories.`
                  : 'Memory forgotten.'
                : memoryManageResult.status === 'not_found' ? 'That memory is no longer available.'
                  : memoryManageResult.status === 'unavailable' ? 'Memory is not enabled for this session.'
                    : 'The memory change could not be completed.'}
            </p>}
            {memoryItems.length === 0
              ? <p className="voice-assistant__why">Nothing saved yet. Ask Otto to remember a detail, then review the request here.</p>
              : <div className="voice-assistant__memory-groups">
                  {([
                    ['user_fact', 'Personal facts'],
                    ['preference', 'Preferences'],
                    ['instruction', 'Instructions'],
                    ['episodic', 'Past events'],
                    ['session', 'Session notes'],
                    ['temporary', 'Temporary notes'],
                  ] as const).map(([kind, label]) => {
                    const items = memoryItems.filter(item => item.kind === kind)
                    return items.length === 0 ? null : <section key={kind} aria-label={label}>
                      <h4>{label}</h4>
                      <ul>
                        {items.map(item => <li key={item.id}>
                          <div>
                            <p>{item.content}</p>
                            <small>{item.sensitivity === 'sensitive' ? 'Sensitive · ' : ''}{item.owner_locked ? 'Owner-written · ' : ''}Updated {new Date(item.updated_at * 1000).toLocaleDateString()}</small>
                          </div>
                          <Button variant="text" aria-label={`Forget: ${item.content}`} onClick={() => forgetMemory(item.id)}>Forget</Button>
                        </li>)}
                      </ul>
                    </section>
                  })}
                </div>}
          </>
        : <p className="voice-assistant__why">When off, Otto cannot read or add memories. Your saved records are kept until you choose to forget them.</p>}
    </section>}

    {/* Says what the guide just did, once, without moving focus. */}
    <p className="ui-visually-hidden" aria-live="polite">{latestAction?.label}</p>
    {actions.length > 0 && <ul className="voice-assistant__did" aria-label={`${ASSISTANT_NAME} did`}>
      {actions.map(item => <li key={item.id}>
        <span>{item.label}</span>
        {item === latestAction && item.inverse && <Button variant="text" className="voice-assistant__undo" aria-label={`Undo: ${item.label}`} onClick={undo}>Undo</Button>}
      </li>)}
    </ul>}

    {connected && transcript.length === 0 && <ul className="voice-assistant__chips" aria-label="Suggested questions">
      {SUGGESTIONS.map(question => <li key={question}>
        <button type="button" className="voice-assistant__chip" onClick={() => assistant.sendText(question)}>{question}</button>
      </li>)}
    </ul>}

    <form className="voice-assistant__type" onSubmit={submit}>
      <label className="ui-visually-hidden" htmlFor="voice-assistant-input">Type a question instead</label>
      <input id="voice-assistant-input" className="voice-assistant__input" value={draft} maxLength={500} autoComplete="off"
        placeholder="Type a question instead" disabled={!canType} aria-describedby={canType ? undefined : 'voice-assistant-input-why'}
        onChange={event => setDraft(event.target.value)} />
      <IconButton aria-label="Send" type="submit" variant="filled" disabled={!active || !draft.trim()}><Icon className="voice-assistant__icon" name="send" /></IconButton>
    </form>
    {!canType && <p id="voice-assistant-input-why" className="voice-assistant__why">
      {status === 'connecting' ? 'You can type once the guide has connected.' : consent === 'text' ? 'Press Start typing to ask a question.' : 'Start talking to type a question too.'}
    </p>}

    <div className="voice-assistant__actions">
      {active
        ? <>
          {/* Fixed labels with aria-pressed: 'Talk, pressed' means the mic is sending; 'Mute microphone, pressed' means it is muted. */}
          {micReady && talkMode === 'push' && <Button variant="tonal" pressed={talking} disabled={status === 'connecting'} onClick={assistant.toggleTalk}>
            <Icon className="voice-assistant__icon" name={talking ? 'mic' : 'mic-off'} size={20} />Talk
          </Button>}
          {micReady && talkMode === 'open' && <Button variant="tonal" pressed={micMuted} disabled={status === 'connecting'} onClick={assistant.toggleMute}>
            <Icon className="voice-assistant__icon" name={micMuted ? 'mic-off' : 'mic'} size={20} />Mute microphone
          </Button>}
          {status === 'speaking' && <Button variant="tonal" onClick={assistant.stopSpeaking}><Icon className="voice-assistant__icon" name="volume" size={20} />Stop talking</Button>}
          <Button variant="text" onClick={assistant.stop}><Icon className="voice-assistant__icon" name="stop" size={20} />End conversation</Button>
        </>
        : (status === 'error' && NO_RETRY_CODES.includes(errorCode)) || showConsent ? null
        : <Button variant="filled" onClick={() => void assistant.start()}>
          <Icon className="voice-assistant__icon" name={consent === 'text' ? 'send' : 'mic'} size={20} />{status === 'error' ? 'Try again' : consent === 'text' ? 'Start typing' : 'Start talking'}
        </Button>}
      {consent !== null && <Button variant="text" onClick={assistant.clearConsent}>Change microphone choice</Button>}
    </div>

    <fieldset className="voice-assistant__lengths">
      <legend>Answers</legend>
      {ANSWER_LENGTHS.map(option => <label key={option.value} className="ui-choice">
        <input type="radio" name="voice-answer-length" value={option.value} checked={answerLength === option.value}
          onChange={() => assistant.setAnswerLength(option.value)} />
        <span>{option.label}</span>
      </label>)}
    </fieldset>
    {active && <p className="voice-assistant__why">A change to Answers applies to the next conversation.</p>}

    {canWake && (
      <>
        <label className="ui-choice">
          <input type="checkbox" checked={wakeOn} aria-describedby="voice-wake-why" onChange={event => setWakeOn(event.target.checked)} />
          <span>Answer to “Hey {ASSISTANT_NAME}”</span>
        </label>
        <p id="voice-wake-why" className="voice-assistant__why">
          Say “Hey {ASSISTANT_NAME}”, or “Hey {ASSISTANT_NAME}” and a question, to start talking without a click. While this is on, your browser listens on
          this page, and in Chrome and Edge the sound goes to the browser maker's speech service to find the phrase. Nothing reaches{' '}
          {ASSISTANT_NAME} until you say it. The header shows when it is listening.
        </p>
      </>
    )}

    <p className="voice-assistant__note">
      While this is open, your voice and what you type are sent to Google's Gemini cloud AI to answer you. The conversation itself is not stored. If this app enables memory, a specific detail is saved only after you press Save on a memory request.
    </p>
  </section>
  </>
}
