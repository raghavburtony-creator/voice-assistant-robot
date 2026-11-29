// The voice panel: status, the conversation as text, typing, push-to-talk or open mic, consent, and the "Hey Otto" switch.
// Everything Otto says is also written here, so the panel works for people who cannot hear it and with a screen reader.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ASSISTANT_NAME } from '../otto.config'
import { isDesktopRuntime, setDesktopPermissionEnabled } from './desktop'
import type { AnswerLength } from './consent'
import type { AssistantCard, MemoryProposalStatus } from './messages'
import type { MemoryProposalEntry } from './useVoiceAssistant'
import ScreenShare, { canShare } from './ScreenShare'
import SignInput from './sign/SignInput'
import GestureControl from './gesture-control/GestureControl'
import type { GestureNavigation } from './gesture-control/gesture'
import { Button, Icon, IconButton, Notice } from './ui'
import { NO_RETRY_CODES, type useVoiceAssistant } from './useVoiceAssistant'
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

function memoryProposalStatusText(status: MemoryProposalStatus, operation: 'add' | 'update' | 'forget'): string {
  switch (status) {
    case 'saving': return operation === 'forget' ? 'Forgetting this memory…' : operation === 'update' ? 'Updating this memory…' : 'Saving this memory…'
    case 'discarding': return 'Not saving this memory…'
    case 'saved': return operation === 'forget' ? 'Memory forgotten.' : operation === 'update' ? 'Memory updated.' : 'Saved to this app profile.'
    case 'discarded': return 'Not saved.'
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
  const operation = proposal.operation ?? 'add'
  const title = operation === 'forget' ? 'Forget this saved memory?' : operation === 'update' ? 'Update this saved memory?' : 'Save this to memory?'
  const action = operation === 'forget' ? 'Forget memory' : operation === 'update' ? 'Save update' : 'Save'
  return <article className="voice-assistant__memory" aria-label="Memory request">
    <h3 className="voice-assistant__card-title">{title}</h3>
    <p className="voice-assistant__card-body">{proposal.content}</p>
    <p className="voice-assistant__why">
      {operation === 'forget'
        ? 'This saved item will be deleted only after you confirm. Otto will retain only a one-way exclusion hash so it is not silently learned again.'
        : proposal.redacted
          ? 'Private-looking details have been replaced. This entry will be marked sensitive and left out of memory recall by default.'
          : operation === 'update'
            ? 'This change will apply to the selected saved item only after you approve it.'
            : "This detail will be saved to this app's memory profile only after you approve it."}
      {' '}The request expires after 2 minutes.
    </p>
    {pending
      ? <div className="voice-assistant__consent-actions">
          <Button variant="tonal" onClick={() => onResolve(proposal.request_id, true)}>{action}</Button>
          <Button variant="text" onClick={() => onResolve(proposal.request_id, false)}>Not now</Button>
        </div>
      : <p className="voice-assistant__memory-status" role="status">{memoryProposalStatusText(proposal.status, operation)}</p>}
  </article>
}

const ANSWER_LENGTHS: readonly { value: AnswerLength; label: string }[] = [{ value: 'short', label: 'Short' }, { value: 'detailed', label: 'Detailed' }]

export default function VoiceAssistant({ assistant, onClose, desktopAwarenessEnabled, onDesktopAwarenessChange, currentPage, gestureNavigation }: { assistant: Assistant; onClose: () => void; desktopAwarenessEnabled: boolean; onDesktopAwarenessChange: (enabled: boolean) => void; currentPage: string; gestureNavigation?: GestureNavigation }) {
  const {
    status, transcript, error, errorCode, endedMessage, actions, micMuted, micSilent, micNote, micReady, levelRef,
    consent, consentAsked, talkMode, talking, answerLength, limitWarning, waking, clearContinuity,
    memoryProposals, resolveMemoryProposal, memoryAvailable, memoryEnabled, memoryItems, memoryManageResult,
    setMemoryEnabled, refreshMemory, forgetMemory, forgetAllMemories, backgroundTasks, stopBackgroundTask,
  } = assistant
  const [draft, setDraft] = useState('')
  const [confirmForgetAll, setConfirmForgetAll] = useState(false)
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

    {active && isDesktopRuntime() && <fieldset className="voice-assistant__lengths">
      <legend>Desktop awareness</legend>
      <label className="ui-choice">
        <input type="checkbox" checked={desktopAwarenessEnabled}
          onChange={event => {
          const enabled = event.target.checked
          setDesktopPermissionEnabled(enabled)
          onDesktopAwarenessChange(enabled)
        }} />
        <span>Share desktop context with Otto</span>
        <p className="voice-assistant__why">While enabled, Otto may receive limited desktop metadata such as the current monitor and active window. Turn this off to stop sharing it.</p>
      </label>
      <p className="voice-assistant__why">
        While enabled in this conversation, Otto receives your monitor and window positions, visibility, cursor position,
        and (on Windows) the active app name and window title. This is metadata only: no screenshots, app contents or keystrokes.
        Turn it off any time. It resets when the conversation ends.
      </p>
    </fieldset>}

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
        <span>{task.label}</span>
        <Button variant="text" aria-label={`Stop: ${task.label}`} onClick={() => stopBackgroundTask(task.id)}>Stop</Button>
      </li>)}
    </ul>}

    {memoryProposals.length > 0 && <section className="voice-assistant__memory-list" aria-label="Memory requests">
      {memoryProposals.map(proposal => <VoiceMemoryProposal
        key={proposal.request_id}
        proposal={proposal}
        onResolve={resolveMemoryProposal}
      />)}
    </section>}

    {active && (memoryAvailable || (memoryManageResult?.operation === 'forget_all' && memoryManageResult.status === 'forgotten')) && <section className="voice-assistant__memory-panel" aria-labelledby="voice-memory-title">
      <div className="voice-assistant__memory-heading">
        <div>
          <h3 id="voice-memory-title">Memory</h3>
          <p className="voice-assistant__why">Saved facts stay on this app profile. Memory is off until you turn it on.</p>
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
        <p className="voice-assistant__memory-status" role="status">Memory and saved task continuity were cleared for this app identity. Start a new local desktop session before enabling memory again.</p>}
      {memoryEnabled
        ? <>
            <div className="voice-assistant__memory-actions">
              <Button variant="text" onClick={refreshMemory}>Refresh</Button>
              {memoryItems.length > 0 && !confirmForgetAll && <Button variant="text" onClick={() => setConfirmForgetAll(true)}>Forget all</Button>}
            </div>
            {confirmForgetAll && <div className="voice-assistant__memory-confirm" role="group" aria-label="Confirm forgetting all memories">
              <p>Forget all {memoryItems.length} saved memories and remove saved task continuity for this app identity? This cannot be undone.</p>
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
