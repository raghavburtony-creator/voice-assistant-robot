// Live voice conversation with Otto, over the server's /api/v1/voice/live WebSocket.
//
// The server holds the Gemini session and runs every tool. The only things it can ask this page to do are the actions in
// messages.ts (open a page, run a command), and each one is checked again here, because it arrives from a model.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Recorder, SpeechClock, SpeechPlayer } from './audio'
import { frameDue, type CaptureSource } from './capture'
import {
  readAnswerLength, readMicConsent, readMicTalk, saveAnswerLength, saveMicConsent, saveMicTalk,
  type AnswerLength, type MicConsent, type MicTalk,
} from './consent'
import { currentContext, findDestination, subscribeContext, type ContextUpdate } from './context'
import type { MouthSource } from './mouth'
import { BARGE_IN, VAD } from '../otto.config'
import { NO_BEHAVIOUR, vadFor, type Behaviour } from './accessibility/behaviour'
import type { TurnPhase } from './statusView'
import { BargeInGate, OpenMicGate, type DiagnosticSink, type OpenMicStep } from './speechGate'
import { isMicTransmitting, micFrameRoute } from './micFramePolicy'
import { findGuideTarget, findGuideTask } from './guidance/targets'
import { isRuntimeId } from './runtimeId'
import { TurnReporter, telemetryMessage, type TelemetryMessage } from './turnTelemetry'
import type { AvatarEvent } from './awareness/avatar'
import type { OttoEvent } from './awareness/events'
import {
  parseServerMessage, toAssistantAction,
  type AssistantAction, type AssistantCard, type ContextUsage, type HandoffOptions, type HandoffResult,
  type MemoryItem, type MemoryManageResult,
} from './messages'
import {
  claimOwner, forgetOwner, loadAssistantAudio, loadedAudio, socketUrl, SOCKET_PATH, type AudioModule,
} from './session/connection'
import {
  cancelTaskMessage, currentPageInfo, pageMessage, pauseTaskMessage, pendingAnswerMessage, resumeTaskMessage, startMessage,
  workSettingsMessage,
} from './session/outgoing'
import { applyPanelMessage, isPanelMessage, type PanelDeps } from './session/panelMessages'
import type { BackgroundTask, MemoryProposalEntry, PendingCard } from './session/panelState'
import { describeAction, endedText, errorMessage, MAX_ACTION_RECORDS, MESSAGES, MIC_NOTES, type ActionRecord } from './session/wording'

// The session's parts live in ./session/; everything they export is re-exported here, so importers keep this one path.
export type { AssistantAction } from './messages'
export { loadAssistantAudio } from './session/connection'
export {
  cancelTaskMessage, currentPageInfo, pageMessage, pauseTaskMessage, pendingAnswerMessage, resumeTaskMessage, startMessage,
  workSettingsMessage,
} from './session/outgoing'
export {
  applyBackgroundTask, applyMemoryResult, backgroundTasksFromList, MAX_BACKGROUND_TASKS, pendingFromSnapshot, pendingWithApproval,
  type BackgroundTask, type MemoryProposalEntry, type PendingCard,
} from './session/panelState'
export { endedText, errorMessage, MIC_NOTES, NO_RETRY_CODES, type ActionRecord } from './session/wording'

export type AssistantStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'ended' | 'error'
/** A line of the conversation, or a card Otto put in the panel (show_card: the visual channel, D-18). */
export type TranscriptEntry = { id: number; role: 'user' | 'assistant'; text: string; card?: undefined } | { id: number; role: 'card'; text: string; card: AssistantCard }

type Options = {
  language: string
  page: string
  onAction: (action: AssistantAction) => void
  /** For tests and the lab: make the socket (a stand-in for the server). Default: a real WebSocket. */
  createSocket?: (url: string) => WebSocket
  /** Privacy-safe voice events (speech start and end, interruption accepted or rejected and why). Levels and reasons, never audio. */
  onDiagnostic?: DiagnosticSink
  /** The server says how things are going (thinking, working, asking permission...): show it on Otto. Already checked. */
  onAvatar?: (event: AvatarEvent) => void
  /** A validated, camera-session-scoped proposal for Otto's existing awareness event system. */
  onEnvironmental?: (event: Pick<OttoEvent, 'type' | 'topic' | 'message' | 'importance'>) => void
  /** What the hearing and speech profiles have switched on (accessibility/behaviour.ts). Per visit: none of it is saved. */
  behaviour?: Behaviour
}

const MAX_ENTRIES = 40
const MIC_HEARD_LEVEL = 0.02
/** One recorder frame (audio.ts FRAME_SAMPLES at 16 kHz). */
const FRAME_MS = 50
/** Frames kept while no turn is open and sent when one starts: the onset (180 ms) plus a margin, so the first word is whole. */
const PREROLL_FRAMES = 12
/** 5 seconds of 50 ms frames. */
const SILENT_WARNING_FRAMES = 100
/** Screens republish on every keystroke; forward at most this often per screen. */
const CONTEXT_DEBOUNCE_MS = 400

/** Used when the server's `ready` does not say (server/app/config.py, `max_session_seconds`). */
export const DEFAULT_LIMIT_SECONDS = 600
/** The warning comes this long before the limit. */
const WARNING_SECONDS = 60
/** An open mic with no speech for this long turns itself off. */
const OPEN_MIC_QUIET_MS = 60_000
/** A server still connecting after this long is probably waking up (free hosting tiers sleep). */
export const WAKING_AFTER_MS = 3_000
/** "Thinking" in the status line gives up after this long with no answer, so it never claims work that is not happening. */
const THINKING_LIMIT_MS = 30_000
/** The last answer's audio kept for Repeat (24 kHz, 16-bit: about 80 seconds). Longer answers are not kept. */
const MAX_REPEAT_BYTES = 4_000_000

export function useVoiceAssistant({ language, page, onAction, createSocket, onDiagnostic, onAvatar, onEnvironmental, behaviour = NO_BEHAVIOUR }: Options) {
  const [status, setStatus] = useState<AssistantStatus>('idle')
  /** Counts barge-ins (the visitor cut Otto off), so the robot can react to each one. */
  const [interruptions, setInterruptions] = useState(0)
  const socketFactory = useRef(createSocket)
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([])
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')
  const [endedMessage, setEndedMessage] = useState('')
  const [actions, setActions] = useState<ActionRecord[]>([])
  const [memoryProposals, setMemoryProposals] = useState<MemoryProposalEntry[]>([])
  const [memoryAvailable, setMemoryAvailable] = useState(false)
  const [memoryEnabled, setMemoryEnabledState] = useState(false)
  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([])
  const [memoryManageResult, setMemoryManageResult] = useState<MemoryManageResult | null>(null)
  const [backgroundTasks, setBackgroundTasks] = useState<BackgroundTask[]>([])
  const [pendingCards, setPendingCards] = useState<PendingCard[]>([])
  const [workAvailable, setWorkAvailable] = useState(false)
  const [workEnabled, setWorkEnabledState] = useState(false)
  const [contextUsage, setContextUsage] = useState<ContextUsage | null>(null)
  const [handoffOptions, setHandoffOptions] = useState<HandoffOptions | null>(null)
  const [handoffResult, setHandoffResult] = useState<HandoffResult | null>(null)
  const [handoffSaving, setHandoffSaving] = useState(false)
  const [micMuted, setMicMuted] = useState(false)
  const [micSilent, setMicSilent] = useState(false)
  const [micNote, setMicNote] = useState('')
  /** A recorder is running for this conversation. */
  const [micReady, setMicReady] = useState(false)
  const [consentStored, setConsent] = useState<MicConsent | null>(readMicConsent)
  // Text mode (D-47) works for this visit only: the stored choice is left as it is, and comes back when the profile goes.
  const [micWaived, setMicWaived] = useState(behaviour.textOnly)
  const consent: MicConsent | null = micWaived ? 'text' : consentStored
  /** Start was pressed (or the choice was cleared) while nothing was decided, so the panel asks. */
  const [consentAsked, setConsentAsked] = useState(false)
  const [talkChoice, setTalkChoice] = useState<MicTalk>(readMicTalk)
  // Tap to talk (D-47) overrides the visitor's choice for this visit without saving anything.
  const talkMode: MicTalk = behaviour.tapToTalk ? 'push' : talkChoice
  /** Where the current turn is, for the status line (statusView.ts), and the last answer's audio for Repeat. */
  const [turnPhase, setTurnPhaseState] = useState<TurnPhase>('idle')
  const [canRepeat, setCanRepeat] = useState(false)
  const [talking, setTalking] = useState(false)
  const [answerLength, setAnswerLengthState] = useState<AnswerLength>(readAnswerLength)
  const [limitWarning, setLimitWarning] = useState(false)
  const [waking, setWaking] = useState(false)
  /** The microphone's peak level, 0 to 1. A ref, so 20 updates a second re-render nothing; the meter reads it. */
  const levelRef = useRef(0)
  const socket = useRef<WebSocket | null>(null)
  // A page-lifetime id set makes at-least-once reconnect delivery idempotent in the current transcript.
  const seenOutboxEvents = useRef(new Set<string>())
  // What the visitor is sharing (D-21) and when its last frame went; both end with the conversation.
  const sharing = useRef<CaptureSource | null>(null)
  /** Monotonic client generation: a Stop/re-share invalidates proposals already in flight. */
  const sharingGeneration = useRef(0)
  const lastFrameAt = useRef<number | null>(null)
  const recorder = useRef<Recorder | null>(null)
  const player = useRef<SpeechPlayer | null>(null)
  /** The server's current turn, and what this page reports about it (D-38): ids and closed names only, never text. */
  const turns = useRef(new TurnReporter())
  const openEntry = useRef<{ role: TranscriptEntry['role']; id: number } | null>(null)
  const nextId = useRef(0)
  const actionRef = useRef(onAction)

  const diagnosticRef = useRef(onDiagnostic)
  const avatarRef = useRef(onAvatar)
  const environmentalRef = useRef(onEnvironmental)
  const pageRef = useRef(currentPageInfo(page).page)
  // Read by the recorder's frame callback and the timers, which outlive a render.
  const live = useRef(false)
  const mutedRef = useRef(false)
  const talkingRef = useRef(false)
  const talkModeRef = useRef(talkMode)
  const behaviourRef = useRef(behaviour)
  const turnRef = useRef<TurnPhase>('idle')
  const turnTimer = useRef<number | undefined>(undefined)
  /** Frames sent for the visitor's current turn: a turn with nothing sent is not one Otto will answer. */
  const micSent = useRef(0)
  /** Talk was just pressed: the first frame opens the held-pause gate's turn. */
  const pushFresh = useRef(false)
  const answerBuilding = useRef<ArrayBuffer[]>([])
  const answerBytes = useRef(0)
  const lastAnswer = useRef<ArrayBuffer[]>([])
  /** The open mic's gates, for the visitor's "I'm done" (endTurn). */
  const gates = useRef<{ open: OpenMicGate<ArrayBuffer>; end: () => boolean } | null>(null)
  const answerLengthRef = useRef(answerLength)
  const lastSound = useRef(0)
  const quietTimer = useRef<number | undefined>(undefined)
  const limitTimer = useRef<number | undefined>(undefined)
  const wakeTimer = useRef<number | undefined>(undefined)
  /** Moves on with every teardown, so a start still waiting for the audio code is dropped by Stop, a new start or unmount. */
  const openAttempt = useRef(0)
  useEffect(() => {
    actionRef.current = onAction
    behaviourRef.current = behaviour
    diagnosticRef.current = onDiagnostic
    avatarRef.current = onAvatar
    environmentalRef.current = onEnvironmental
    pageRef.current = currentPageInfo(page).page
    socketFactory.current = createSocket
  })

  const entries = useRef<TranscriptEntry[]>([])
  const records = useRef<ActionRecord[]>([])
  const nextRecordId = useRef(0)

  // Built outside the state updater, which StrictMode runs twice.
  const record = useCallback((label: string, inverse: AssistantAction | null) => {
    records.current = [...records.current, { id: nextRecordId.current++, label, inverse }].slice(-MAX_ACTION_RECORDS)
    setActions(records.current)
  }, [])

  // Built outside the state updater, which StrictMode runs twice.
  const addCard = useCallback((card: AssistantCard) => {
    openEntry.current = null // the next words start a new line, below the card
    entries.current = [...entries.current, { id: nextId.current++, role: 'card' as const, text: card.title, card }].slice(-MAX_ENTRIES)
    setTranscript(entries.current)
  }, [])

  const addTranscript = useCallback((role: 'user' | 'assistant', text: string) => {
    const open = openEntry.current
    if (open && open.role === role) {
      entries.current = entries.current.map(entry => entry.id === open.id ? { ...entry, text: entry.text + text } : entry)
    } else {
      const id = nextId.current++
      openEntry.current = { role, id }
      entries.current = [...entries.current, { id, role, text: text.trimStart() }].slice(-MAX_ENTRIES)
    }
    setTranscript(entries.current)
  }, [])

  const stopContext = useRef<(() => void) | null>(null)
  // A navigation can unmount the source interface immediately. Flush debounced context first
  // so the latest guided-task progress reaches the server before that teardown.
  const flushContext = useRef<() => void>(() => {})
  const countInterruption = useCallback(() => setInterruptions(n => n + 1), [])
  // Set once interrupt() exists (below); the recorder's frame callback reads it.
  const interruptRef = useRef<() => boolean>(() => false)

  const forwardContext = useCallback((ws: WebSocket) => {
    const send = (update: ContextUpdate) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'context', ...update })) }
    currentContext().forEach(send)
    const pending = new Map<string, { update: ContextUpdate; timer: number }>()
    const flush = () => {
      pending.forEach(item => { window.clearTimeout(item.timer); send(item.update) })
      pending.clear()
    }
    flushContext.current = flush
    const unsubscribe = subscribeContext(update => {
      const waiting = pending.get(update.key)
      if (waiting) window.clearTimeout(waiting.timer)
      const merged = { ...update, announce: update.announce ?? waiting?.update.announce }
      pending.set(update.key, { update: merged, timer: window.setTimeout(() => { pending.delete(update.key); send(merged) }, CONTEXT_DEBOUNCE_MS) })
    })
    stopContext.current = () => {
      unsubscribe()
      pending.forEach(item => window.clearTimeout(item.timer))
      pending.clear()
      if (flushContext.current === flush) flushContext.current = () => {}
    }
  }, [])

  const clearTimer = (timer: { current: number | undefined }) => {
    window.clearTimeout(timer.current)
    timer.current = undefined
  }

  const setTurnPhase = useCallback((next: TurnPhase) => {
    if (turnRef.current === next && next !== 'thinking') return
    turnRef.current = next
    setTurnPhaseState(next)
    clearTimer(turnTimer)
    if (next === 'thinking') turnTimer.current = window.setTimeout(() => {
      turnTimer.current = undefined
      if (turnRef.current === 'thinking') { turnRef.current = 'idle'; setTurnPhaseState('idle') }
    }, THINKING_LIMIT_MS)
  }, [])

  /** Frames go upstream only while the visitor chose to talk: Talk pressed, or an unmuted open mic. */
  const transmitting = useCallback(() => isMicTransmitting({
    recorderReady: !!recorder.current,
    live: live.current,
    talkMode: talkModeRef.current,
    muted: mutedRef.current,
    talking: talkingRef.current,
  }), [])

  const sendMicOff = () => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify({ type: 'mic_off' }))
  }

  const muteNow = () => {
    mutedRef.current = true
    setMicMuted(true)
    recorder.current?.setMuted(true)
    clearTimer(quietTimer)
    levelRef.current = 0
    sendMicOff()
  }

  /** Starts the 60 seconds of an open mic. Speech moves `lastSound` on, so the timer checks again instead of firing. */
  const armQuiet = useCallback(() => {
    clearTimer(quietTimer)
    if (talkModeRef.current !== 'open' || mutedRef.current || !recorder.current || !live.current) return
    lastSound.current = Date.now()
    const check = () => {
      const left = lastSound.current + OPEN_MIC_QUIET_MS - Date.now()
      if (left > 0) { quietTimer.current = window.setTimeout(check, left); return }
      quietTimer.current = undefined
      muteNow()
      setMicNote(MIC_NOTES.quiet)
    }
    quietTimer.current = window.setTimeout(check, OPEN_MIC_QUIET_MS)
  }, [])

  /** Stops the recorder and keeps the conversation going without it. */
  const stopMic = useCallback(() => {
    const wasSending = transmitting()
    recorder.current?.stop()
    recorder.current = null
    setMicReady(false)
    clearTimer(quietTimer)
    talkingRef.current = false
    setTalking(false)
    levelRef.current = 0
    if (wasSending) sendMicOff()
  }, [transmitting])

  const teardown = useCallback(() => {
    openAttempt.current++
    stopContext.current?.()
    stopContext.current = null
    live.current = false
    clearTimer(quietTimer)
    clearTimer(limitTimer)
    clearTimer(wakeTimer)
    setLimitWarning(false)
    setWaking(false)
    setMicReady(false)
    talkingRef.current = false
    setTalking(false)
    levelRef.current = 0
    turnRef.current = 'idle'
    setTurnPhaseState('idle')
    clearTimer(turnTimer)
    micSent.current = 0
    answerBuilding.current = []
    answerBytes.current = 0
    lastAnswer.current = []  // the last answer's audio lives in memory only, and ends with the conversation
    setCanRepeat(false)
    gates.current = null
    recorder.current?.stop()
    recorder.current = null
    player.current?.close()
    player.current = null
    sharing.current = null
    sharingGeneration.current += 1
    lastFrameAt.current = null
    setBackgroundTasks([])  // a session's own tasks end with it; the owner's durable ones come back in `task_list` on the next connect
    setPendingCards([])  // likewise: `pending_items` is sent again on the next connect
    setWorkAvailable(false)
    setWorkEnabledState(false)
    setMemoryAvailable(false)
    setMemoryEnabledState(false)
    setMemoryItems([])
    setMemoryManageResult(null)
    const ws = socket.current
    socket.current = null
    if (ws) {
      ws.onmessage = ws.onclose = ws.onerror = null
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'stop' }))
      ws.close()
    }
    openEntry.current = null
    setMemoryProposals(current => current.map(proposal =>
      ['pending', 'saving', 'discarding'].includes(proposal.status)
        ? { ...proposal, status: 'expired' }
        : proposal,
    ))
  }, [])

  const fail = useCallback((message: string, code = '') => {
    teardown()
    setError(message)
    setErrorCode(code)
    setStatus('error')
  }, [teardown])

  /** What a panel-only server message may change (session/panelMessages.ts). `ws` is the socket it came on: an outbox
   *  acknowledgement goes back on that one, never on a newer conversation's. */
  const panelDeps = useCallback((ws: WebSocket): PanelDeps => ({
    setMemoryProposals, setMemoryAvailable, setMemoryEnabled: setMemoryEnabledState, setMemoryItems, setMemoryManageResult,
    setWorkAvailable, setWorkEnabled: setWorkEnabledState, setContextUsage, setHandoffOptions, setHandoffResult, setHandoffSaving,
    setBackgroundTasks, setPendingCards, addCard,
    onAvatar: event => avatarRef.current?.(event),
    onEnvironmental: event => environmentalRef.current?.(event),
    sharing: () => ({ source: sharing.current, generation: sharingGeneration.current }),
    seenOutboxEvents: seenOutboxEvents.current,
    send: message => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)) },
    forgetOwner,
    nowSeconds: () => Date.now() / 1000,
  }), [addCard])

  /**
   * Opens the microphone for the conversation. Call from a click: the recorder's AudioContext is made inside the
   * gesture. `current` yields the conversation's socket once it exists; frames before that are dropped. A refused or
   * missing microphone leaves the conversation open for typing.
   */
  const startMic = useCallback((audio: AudioModule, current: () => WebSocket | undefined) => {
    const attempt = openAttempt.current
    setMicNote('')
    setMicSilent(false)
    let quietFrames = 0
    let heard = false
    // Barge-in: frames held back while Otto is audible, judged against the room's noise floor (BargeInGate).
    const held: ArrayBuffer[] = []
    const diagnose: DiagnosticSink = event => diagnosticRef.current?.(event)
    const barge = new BargeInGate({ level: BARGE_IN.level, holdMs: BARGE_IN.holdMs, floorRatio: BARGE_IN.floorRatio, gapMs: BARGE_IN.gapMs, calibrationMs: BARGE_IN.calibrationMs }, diagnose)
    // The open mic's turn gate: only a validated turn reaches the server (OpenMicGate). Between turns a fan's noise is
    // dropped here, not streamed and billed; the last frames are kept so the start of a turn is not lost. Push-to-talk is
    // the visitor's own gate.
    const turn = new OpenMicGate<ArrayBuffer>(VAD, PREROLL_FRAMES, diagnose)
    // Push-to-talk with pauses held back (no-barge-in): the same gate, but only the Talk button ends the turn.
    const NEVER = { silenceTimeoutMs: Infinity, noSpeechTimeoutMs: Infinity, maxTurnDurationMs: Infinity }
    const pushTurn = new OpenMicGate<ArrayBuffer>({ ...VAD, ...NEVER }, PREROLL_FRAMES, diagnose)
    pushTurn.configure({ ...VAD, ...NEVER }, true)
    const upstream = (step: OpenMicStep<ArrayBuffer>) => {
      const ws = current()
      if (ws && ws.readyState === WebSocket.OPEN) step.send.forEach(f => ws.send(f))
      if (step.send.length) {
        micSent.current += step.send.length
        if (turnRef.current === 'done') setTurnPhase('idle') // the visitor has started their next turn
      }
      // Otto answering already (the gate closing because he became audible) is not Otto starting to think.
      if (step.endOfAudio) { sendMicOff(); micSent.current = 0; if (turnRef.current !== 'answering') setTurnPhase('thinking') }
    }
    gates.current = { open: turn, end: () => { const step = turn.endTurn(); if (!step.endOfAudio) return false; upstream(step); return true } }
    audio.startRecorder(frame => {
      const ws = current()
      if (!ws || socket.current !== ws || !live.current) return
      // Decide the route before touching the frame. In particular, "barge-in" means hold it locally for
      // BargeInGate, never send it just because Talk is pressed while Otto is audible.
      const route = micFrameRoute({
        transmitting: transmitting(),
        assistantBusy: !!player.current?.busy,
        assistantPlaying: !!player.current?.playing,
        bargeInEnabled: BARGE_IN.enabled,
      })
      // Frames that are not sent are not counted for the meter or the silence warning either.
      if (route === 'idle') { levelRef.current = 0; held.length = 0; barge.reset(); turn.stop(); pushTurn.stop(); return }
      // Browser echo cancellation misses Web Audio playback. The echo tail is discarded; actual speech is held back
      // until BargeInGate confirms sustained voice above both the echo line and the room's noise floor.
      if (route === 'echo-tail' || route === 'barge-in') {
        levelRef.current = 0
        lastSound.current = Date.now()
        for (const gate of [turn, pushTurn]) { if (gate.isStreaming) upstream(gate.otto()); else gate.otto() } // his turn begins: the visitor's is over
        if (route === 'echo-tail') { held.length = 0; barge.reset(); return }
        held.push(frame)
        if (held.length > BARGE_IN.keepFrames) held.shift()
        if (!barge.frame(audio.frameLevel(frame), FRAME_MS, true)) return
        interruptRef.current()
        // The interruption is speech: what was held goes first, and in an open mic the turn is open from here.
        const patient = behaviourRef.current.holdPauses
        if (talkModeRef.current === 'open') upstream(turn.interrupted(held, performance.now()))
        else if (patient) upstream(pushTurn.interrupted(held, performance.now()))
        else if (ws.readyState === WebSocket.OPEN) held.forEach(f => ws.send(f))
        held.length = 0
        return
      }
      held.length = 0
      barge.frame(audio.frameLevel(frame), FRAME_MS, false) // the room's noise floor, learned while Otto is silent
      const peak = audio.frameLevel(frame)
      const behave = behaviourRef.current
      if (talkModeRef.current === 'open') {
        turn.configure(vadFor(VAD, behave), behave.holdPauses)
        upstream(turn.frame(frame, audio.frameRms(frame), performance.now()))
      } else if (behave.holdPauses) {
        // Talk is the visitor's own gate, so the turn is open from the press: even quiet speech is sent, and only a long
        // pause is held back. (A gate that waited for speech to start could swallow a quiet voice.)
        if (pushFresh.current) { pushFresh.current = false; upstream(pushTurn.interrupted([], performance.now())) }
        upstream(pushTurn.frame(frame, audio.frameRms(frame), performance.now()))
      }
      else if (ws.readyState === WebSocket.OPEN) { ws.send(frame); micSent.current++ }
      levelRef.current = peak
      if (peak > MIC_HEARD_LEVEL) {
        lastSound.current = Date.now()
        if (!heard) { heard = true; setMicSilent(false) }
      } else if (!heard && ++quietFrames === SILENT_WARNING_FRAMES) setMicSilent(true)
    }).then(
      created => {
        if (openAttempt.current !== attempt) { created.stop(); return }
        recorder.current = created
        created.setMuted(mutedRef.current)
        setMicReady(true)
        armQuiet()
      },
      () => { if (openAttempt.current === attempt) setMicNote(MIC_NOTES.refused) },
    )
  }, [transmitting, armQuiet, setTurnPhase])

  // Must be called from a click: browsers only allow audio and microphone after a user gesture.
  const connect = useCallback((audio: AudioModule, withMic: boolean) => {
    teardown()
    setError('')
    setErrorCode('')
    setEndedMessage('')
    records.current = []
    setActions([])
    mutedRef.current = false
    setMicMuted(false)
    setMicNote('')
    setMicSilent(false)
    setStatus('connecting')
    // Everything that needs the click's user activation (speech player, microphone) happens before the first await.
    const speech = new audio.SpeechPlayer()
    player.current = speech
    turns.current = new TurnReporter()
    // Sent only on this conversation's open socket: telemetry never outlives the conversation (D-17, D-38).
    const report = (message: TelemetryMessage | null) => {
      const ws = socket.current
      if (message && ws && ws === opened && ws.readyState === 1) ws.send(JSON.stringify(message))
    }
    speech.onIdle = () => {
      setStatus(current => current === 'speaking' ? 'listening' : current)
      report(turns.current.onIdle())
    }
    void speech.resume()
    let opened: WebSocket | undefined
    if (withMic) startMic(audio, () => opened)
    wakeTimer.current = window.setTimeout(() => { wakeTimer.current = undefined; setWaking(true) }, WAKING_AFTER_MS)

    // Anonymous owner cookie (D-34): best effort; the socket opens after it settles so the handshake carries the cookie.
    const attempt = openAttempt.current
    void claimOwner().then(() => {
      if (openAttempt.current !== attempt) return
      const url = socketUrl(SOCKET_PATH)
      const ws = socketFactory.current ? socketFactory.current(url) : new WebSocket(url)
      ws.binaryType = 'arraybuffer'
      socket.current = opened = ws
      ws.onopen = () => ws.send(JSON.stringify(startMessage(language, pageRef.current, answerLengthRef.current)))
      ws.onerror = () => fail(MESSAGES.connect, 'connect')
      ws.onclose = () => {
        if (socket.current !== ws) return
        teardown()
        setEndedMessage(MESSAGES.closed)
        setStatus(current => current === 'error' ? current : 'ended')
      }
      ws.onmessage = event => {
        if (event.data instanceof ArrayBuffer) {
          // The rest of a turn the visitor already cut off is dropped by the player; it must not show Otto as speaking again.
          if (player.current?.play(event.data)) {
            setStatus(current => current === 'listening' ? 'speaking' : current)
            setTurnPhase('answering')
            // Kept for Repeat, until the turn completes. An answer too long to keep is not kept at all.
            if (answerBytes.current + event.data.byteLength > MAX_REPEAT_BYTES) { answerBytes.current = Infinity; answerBuilding.current = [] }
            else { answerBuilding.current.push(event.data); answerBytes.current += event.data.byteLength }
            report(turns.current.onAudio())
          }
          return
        }
        if (typeof event.data !== 'string') return
        const message = parseServerMessage(event.data)
        if (!message) return
        // Messages that only update the panel (memory, tasks, pending cards, the outbox...): session/panelMessages.ts.
        if (isPanelMessage(message)) { applyPanelMessage(message, panelDeps(ws)); return }
        switch (message.type) {
          case 'ready':
            // Each WebSocket creates a fresh live context; prior usage warnings belong to the previous session.
            setContextUsage(null)
            setHandoffOptions(null)
            setHandoffResult(null)
            setHandoffSaving(false)
            // Accepted at once: the recorder's result only sets the mic state, so text works while it starts or after it fails.
            if (socket.current === ws) {
              live.current = true
              setTurnPhase('idle')
              clearTimer(wakeTimer)
              setWaking(false)
              forwardContext(ws)
              ws.send(JSON.stringify({ type: 'memory_list' }))
              setStatus('listening')
              const limit = message.limitSeconds ?? DEFAULT_LIMIT_SECONDS
              limitTimer.current = window.setTimeout(() => { limitTimer.current = undefined; setLimitWarning(true) },
                Math.max(0, limit - WARNING_SECONDS) * 1000)
              armQuiet()
            }
            break
          case 'turn':
            turns.current.onTurn(message.id)
            break
          case 'transcript':
            addTranscript(message.role, message.text)
            // A trailing chunk after the turn is complete is not a new answer: it must not leave "answering" on.
            if (message.role === 'assistant' && turnRef.current !== 'done') setTurnPhase('answering')
            break
          case 'interrupted':
            turns.current.onInterrupted()
            // The server heard the visitor over Otto (its own voice detection). If Otto was still audible here, that is
            // a barge-in; if this page already cut him off (interrupt()), it is the server catching up.
            if (player.current?.playing) countInterruption()
            player.current?.flush()
            player.current?.endTurn()
            openEntry.current = null
            answerBuilding.current = []
            answerBytes.current = 0
            setTurnPhase('idle')
            break
          case 'turn_complete':
            diagnosticRef.current?.({ type: 'turn_complete' })
            player.current?.endTurn()
            // An answer whose audio was not kept (too long, or text only) must not leave an older one behind for Repeat.
            if (answerBuilding.current.length && Number.isFinite(answerBytes.current)) { lastAnswer.current = answerBuilding.current; setCanRepeat(true) }
            else { lastAnswer.current = []; setCanRepeat(false) }
            answerBuilding.current = []
            answerBytes.current = 0
            setTurnPhase('done')
            report(turns.current.onTurnComplete(player.current?.playing ?? false))
            openEntry.current = null
            break
          case 'action':
            {
              const action = toAssistantAction(message, id => findGuideTarget(id) !== null, id => findGuideTask(id) !== null,
                id => findDestination(id) !== null)
              report(telemetryMessage(action ? 'action_verified' : 'action_rejected', message.turn, message.action))
              if (action) {
                // Preserve the latest task progress before host navigation can unmount this interface.
                if (action.action === 'navigate') flushContext.current()
                const { label, inverse } = describeAction(action, pageRef.current)
                record(label, inverse)
                if (action.action === 'card') addCard(action.card)
                actionRef.current(action)
              }
            }
            break
          case 'error':
            {
              fail(errorMessage(message.code, message.message), message.code)
            }
            break
          case 'ended':
            teardown()
            setEndedMessage(endedText(message.reason))
            setStatus('ended')
            break
        }
      }
    })
  }, [language, teardown, fail, addTranscript, addCard, forwardContext, record, startMic, armQuiet, panelDeps, setTurnPhase])

  /**
   * Starts a conversation, from a click. With the audio code loaded (the usual case) everything happens inside the click.
   * A click that comes before the code has arrived shows "connecting" and goes on once it is here.
   */
  const open = useCallback((withMic: boolean) => {
    const audio = loadedAudio()
    if (audio) { connect(audio, withMic); return }
    teardown()
    const attempt = openAttempt.current
    setError('')
    setErrorCode('')
    setEndedMessage('')
    setStatus('connecting')
    loadAssistantAudio().then(
      audio => { if (openAttempt.current === attempt) connect(audio, withMic) },
      () => { if (openAttempt.current === attempt) fail(MESSAGES.connect, 'connect') },
    )
  }, [connect, teardown, fail])

  /** Starts a conversation with the stored choice. With nothing decided, nothing connects: the panel asks first. */
  const start = useCallback(() => {
    if (consent === null) { setConsentAsked(true); return }
    open(consent === 'mic')
  }, [consent, open])

  /**
   * Stores the listener's choice. Call from the consent card's buttons (a click, for the microphone). With no
   * conversation open it starts one; during a text conversation "mic" opens the microphone in it.
   */
  const chooseConsent = useCallback((choice: MicConsent) => {
    saveMicConsent(choice)
    setConsent(choice)
    setMicWaived(false) // an explicit choice, even in text mode: the visitor may still use the microphone
    setConsentAsked(false)
    const ws = socket.current
    if (!ws) { open(choice === 'mic'); return }
    // A conversation is open, so the audio code has loaded.
    const audio = loadedAudio()
    if (choice === 'mic' && !recorder.current && audio) startMic(audio, () => ws)
  }, [open, startMic])

  /** Forgets the choice and asks again. Any running microphone stops; a conversation keeps going by text. */
  const clearConsent = useCallback(() => {
    stopMic()
    saveMicConsent(null)
    setConsent(null)
    setMicWaived(false)
    setConsentAsked(true)
  }, [stopMic])

  // Text mode switching on (D-47) stops a microphone that is running; switching off hands back the stored choice. It never
  // opens the microphone by itself: that needs the visitor's click.
  const textOnlyBefore = useRef(behaviour.textOnly)
  useEffect(() => {
    if (textOnlyBefore.current === behaviour.textOnly) return
    textOnlyBefore.current = behaviour.textOnly
    setMicWaived(behaviour.textOnly)
    if (behaviour.textOnly) stopMic()
  }, [behaviour.textOnly, stopMic])

  /** Ends this conversation and starts the next at once, from the warning's Continue (a click). The transcript stays. */
  const continueSession = useCallback(() => { open(consent === 'mic') }, [consent, open])

  const stop = useCallback(() => { teardown(); setStatus('idle') }, [teardown])

  /**
   * Barge-in: cuts Otto off mid-sentence and goes back to listening. What is playing stops at once (queued audio
   * stopped, disconnected and dropped), and the rest of the turn still arriving from the server is not played. The
   * conversation stays open. Called by the visitor's voice (BARGE_IN), Talk, "Stop speaking", or your code.
   */
  const interrupt = useCallback(() => {
    const speech = player.current
    if (!speech || (!speech.playing && status !== 'speaking')) return false
    const wasPlaying = speech.playing
    // A reply the visitor cut off reports no finish (D-38): tell the reporter before the flush fires speech.onIdle.
    turns.current.onInterrupted()
    speech.interrupt()
    openEntry.current = null
    answerBuilding.current = []
    answerBytes.current = 0
    setTurnPhase('idle')
    if (wasPlaying) countInterruption()
    setStatus(current => current === 'speaking' ? 'listening' : current)
    return true
  }, [status, countInterruption, setTurnPhase])
  useEffect(() => { interruptRef.current = interrupt })
  const stopSpeaking = interrupt

  /** Takes back the newest action by sending its inverse the way a server action is sent. Undoing is not itself undoable. */
  const undo = useCallback(() => {
    const latest = records.current[records.current.length - 1]
    if (!latest?.inverse) return
    record(`Undid: ${latest.label}`, null)
    actionRef.current(latest.inverse)
  }, [record])

  /** The open mic's Mute microphone. Unmuting starts its 60 seconds again. */
  const toggleMute = useCallback(() => {
    if (mutedRef.current) {
      mutedRef.current = false
      setMicMuted(false)
      recorder.current?.setMuted(false)
      setMicNote('')
      armQuiet()
    } else muteNow()
  }, [armQuiet])

  /** Push-to-talk's Talk: frames are sent while it is pressed. Releasing it ends the audio stream. Pressing it over Otto cuts him off. */
  const toggleTalk = useCallback(() => {
    const next = !talkingRef.current
    talkingRef.current = next
    setTalking(next)
    if (next) { micSent.current = 0; pushFresh.current = true; interruptRef.current() }
    if (!next) {
      levelRef.current = 0
      sendMicOff()
      // Only a turn that sent audio is one Otto will answer; releasing Talk over silence leaves nothing to wait for.
      if (micSent.current > 0 && turnRef.current !== 'answering') setTurnPhase('thinking')
      micSent.current = 0
    }
  }, [setTurnPhase])

  /** Moves the microphone to a talk mode: the new mode starts with the mic not sending. Saves nothing. */
  const applyTalkMode = useCallback((mode: MicTalk) => {
    const wasSending = transmitting()
    talkModeRef.current = mode
    talkingRef.current = false
    setTalking(false)
    if (mode === 'open') { mutedRef.current = false; setMicMuted(false); recorder.current?.setMuted(false) }
    clearTimer(quietTimer)
    levelRef.current = 0
    if (wasSending) sendMicOff()
    armQuiet()
  }, [transmitting, armQuiet])
  // Follows the mode in force: the visitor's choice, or push-to-talk while tap to talk (D-47) is on.
  useEffect(() => { if (talkModeRef.current !== talkMode) applyTalkMode(talkMode) }, [talkMode, applyTalkMode])

  /** The visitor's choice: push-to-talk or open mic. Remembered on this device. */
  const setTalkMode = useCallback((mode: MicTalk) => {
    saveMicTalk(mode)
    setTalkChoice(mode)
  }, [])

  /** "I'm done": ends the visitor's turn by hand (an open mic with a long wait). False when no turn was being sent. */
  const endTurn = useCallback(() => gates.current?.end() ?? false, [])

  /** Plays the last complete answer again, from the audio kept for it. Sends nothing to the server. */
  const repeatAnswer = useCallback(() => {
    const speech = player.current
    // Not while a new answer is on its way: the rest of it would play over the repeat.
    if (!speech || !live.current || !lastAnswer.current.length || turnRef.current === 'thinking' || turnRef.current === 'answering') return false
    if (speech.playing) { turns.current.onInterrupted(); speech.interrupt() } // what was playing is void; its report is not a finish
    speech.endTurn()
    let queued = false
    for (const chunk of lastAnswer.current) queued = speech.play(chunk) || queued
    speech.endTurn()
    if (queued) setStatus(current => current === 'listening' ? 'speaking' : current)
    return queued
  }, [])

  /** Short or detailed answers, sent in the next conversation's `start`. */
  const setAnswerLength = useCallback((length: AnswerLength) => {
    saveAnswerLength(length)
    answerLengthRef.current = length
    setAnswerLengthState(length)
  }, [])

  const sendText = useCallback((text: string) => {
    const ws = socket.current
    if (!text.trim() || ws?.readyState !== WebSocket.OPEN) return false
    // Typing over Otto is an interruption like speaking over him: what he was saying is void, so it stops now instead of
    // playing on until the server answers the new message.
    interruptRef.current()
    openEntry.current = null
    addTranscript('user', text.trim())
    openEntry.current = null
    ws.send(JSON.stringify({ type: 'text', text: text.trim() }))
    setTurnPhase('thinking')
    return true
  }, [addTranscript, setTurnPhase])

  /** The visitor's explicit Save / Not now choice for one session-scoped memory proposal. */
  const resolveMemoryProposal = useCallback((requestId: string, accepted: boolean) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN) return false
    setMemoryProposals(current => current.map(proposal =>
      proposal.request_id === requestId && proposal.status === 'pending'
        ? { ...proposal, status: accepted ? 'saving' : 'discarding' }
        : proposal,
    ))
    ws.send(JSON.stringify({ type: 'memory_consent', request_id: requestId, accepted }))
    return true
  }, [])

  /** Toggle owner-scoped memory for this live session. Disabling stops reads/writes but does not delete records. */
  const setMemoryEnabled = useCallback((enabled: boolean) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || typeof enabled !== 'boolean') return false
    ws.send(JSON.stringify({ type: 'memory_settings', enabled }))
    setMemoryManageResult(null)
    return true
  }, [])

  /** Refresh the panel's owner-scoped memory list. */
  const refreshMemory = useCallback(() => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify({ type: 'memory_list' }))
    return true
  }, [])

  /** Delete one record from an explicit visitor action in the memory panel. */
  const forgetMemory = useCallback((recordId: string) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || !/^[0-9a-f-]{36}$/.test(recordId)) return false
    ws.send(JSON.stringify({ type: 'memory_forget', record_id: recordId }))
    setMemoryManageResult(null)
    return true
  }, [])

  /** Delete all current records, their never-relearn exclusions and saved continuity. The server then ends the session. */
  const forgetAllMemories = useCallback(() => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify({ type: 'memory_forget', all: true }))
    setMemoryManageResult(null)
    return true
  }, [])
  /** Tells the server a share started (camera or screen) or stopped (null). Only while a conversation is open (D-21). */
  const sendCapture = useCallback((source: CaptureSource | null) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN) return false
    const generation = ++sharingGeneration.current
    sharing.current = source
    lastFrameAt.current = null
    ws.send(JSON.stringify({ type: 'capture', source, generation }))
    return true
  }, [])

  /** Visitor withdrawal: delete the host-scoped saved task and suppress saves for this session. */
  const clearContinuity = useCallback(() => {
    const ws = socket.current
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'continuity_clear' }))
  }, [])

  /** The visitor's Stop on one running background task. The task leaves the list when the server says it ended. */
  const stopBackgroundTask = useCallback((id: string) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || !isRuntimeId(id)) return false
    ws.send(JSON.stringify(cancelTaskMessage(id)))
    return true
  }, [])

  /** The visitor's Pause or Resume on one background task. The list changes when the server answers with `task_list`. */
  const pauseBackgroundTask = useCallback((id: string) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || !isRuntimeId(id)) return false
    ws.send(JSON.stringify(pauseTaskMessage(id)))
    return true
  }, [])
  const resumeBackgroundTask = useCallback((id: string) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || !isRuntimeId(id)) return false
    ws.send(JSON.stringify(resumeTaskMessage(id)))
    return true
  }, [])

  /** The visitor's answer to one pending card. A task's card goes when the server's next `pending_items` says so; a tool
   *  approval has no such message, so its card goes now. */
  const answerPending = useCallback((card: PendingCard, answer: Parameters<typeof pendingAnswerMessage>[1]) => {
    const ws = socket.current
    const message = pendingAnswerMessage(card, answer)
    if (ws?.readyState !== WebSocket.OPEN || message === null || card.expired) return false
    ws.send(JSON.stringify(message))
    if (card.kind === 'approval') setPendingCards(current => current.filter(c => c.id !== card.id))
    return true
  }, [])
  const dismissPending = useCallback((id: string) => setPendingCards(current => current.filter(card => card.id !== id)), [])

  /** The visitor's one switch for keeping background work between visits. Off deletes what the server stored for it. */
  const setWorkEnabled = useCallback((enabled: boolean) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || typeof enabled !== 'boolean') return false
    ws.send(JSON.stringify(workSettingsMessage(enabled)))
    if (!enabled) {
      setHandoffResult(null)
      setHandoffSaving(false)
    }
    return true
  }, [])

  /** Saves only the existing task/decision identifiers the visitor explicitly selected. */
  const saveHandoff = useCallback((taskIds: string[], decisionIds: string[]) => {
    const ws = socket.current
    if (ws?.readyState !== WebSocket.OPEN || !workEnabled
      || taskIds.length > 4 || decisionIds.length > 4 || (!taskIds.length && !decisionIds.length)
      || taskIds.some(id => !isRuntimeId(id)) || decisionIds.some(id => !/^[0-9a-f]{32}$/.test(id))) return false
    setHandoffSaving(true)
    setHandoffResult(null)
    ws.send(JSON.stringify({ type: 'handoff_save', task_ids: taskIds, decision_ids: decisionIds }))
    return true
  }, [workEnabled])

  /** Sends one base64 JPEG frame of the running share; a frame with no share, or sooner than a second after the last, is dropped. */
  const sendFrame = useCallback((data: string) => {
    const ws = socket.current
    const now = performance.now()
    if (!sharing.current || ws?.readyState !== WebSocket.OPEN || !frameDue(now, lastFrameAt.current)) return false
    lastFrameAt.current = now
    ws.send(JSON.stringify({ type: 'frame', data }))
    return true
  }, [])

  useEffect(() => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(pageMessage(page)))
  }, [page])

  useEffect(() => teardown, [teardown])

  /** Otto's mouth: five bars (0 to 1) from the voice's speech bands, or null once quiet. Read it every frame; it renders nothing. */
  const mouth = useCallback<MouthSource>(() => player.current?.mouth() ?? null, [])
  /** How far this turn of Otto's speech has played (seconds played and received), for the speech bubble. */
  const speech = useCallback<SpeechClock>(() => player.current?.clock() ?? null, [])

  return {
    mouth, speech, interrupt, interruptions,
    status, transcript, error, errorCode, endedMessage, actions, memoryProposals, memoryAvailable, memoryEnabled, memoryItems, memoryManageResult, backgroundTasks, pendingCards, workAvailable, workEnabled, contextUsage, handoffOptions, handoffResult, handoffSaving, micMuted, micSilent, micNote, micReady, levelRef,
    consent, consentAsked, talkMode, talking, answerLength, limitWarning, waking, turnPhase, canRepeat,
    repeatAnswer, endTurn, start, stop, stopSpeaking, undo, toggleMute, toggleTalk, sendText, sendCapture, sendFrame, clearContinuity, resolveMemoryProposal, setMemoryEnabled, refreshMemory, forgetMemory, forgetAllMemories, stopBackgroundTask, pauseBackgroundTask, resumeBackgroundTask, answerPending, dismissPending, setWorkEnabled, saveHandoff, chooseConsent, clearConsent, continueSession, setTalkMode, setAnswerLength,
  }
}
