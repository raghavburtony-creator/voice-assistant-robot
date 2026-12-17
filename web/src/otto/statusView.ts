// How the voice panel's status line reads for a visitor who cannot rely on sound (D-47, visual-status). Core: no DOM.
//
// The hook knows the connection (`AssistantStatus`) and, separately, where the current turn is (`TurnPhase`). This says in
// words and an icon which of listening, thinking, answering, done or error it is, so every state shows without a sound cue.

import type { IconName } from './ui'

/** Where the current turn is: the visitor sent something and Otto is working on it, is answering, or has finished. */
export type TurnPhase = 'idle' | 'thinking' | 'answering' | 'done'

type Connection = 'idle' | 'connecting' | 'listening' | 'speaking' | 'ended' | 'error'

export type StatusKind = 'idle' | 'connecting' | 'listening' | 'thinking' | 'answering' | 'done' | 'ended' | 'error'

export type VisualStatus = { kind: StatusKind; icon: IconName; text: string }

/** The state the visitor should see now. A turn only matters while the conversation is open. */
export function statusKind(status: Connection, turn: TurnPhase): StatusKind {
  if (status !== 'listening' && status !== 'speaking') return status
  if (turn === 'thinking') return 'thinking'
  if (turn === 'answering' || status === 'speaking') return 'answering'
  return turn === 'done' ? 'done' : 'listening'
}

const ICONS: Record<StatusKind, IconName> = {
  idle: 'mic-off', connecting: 'hourglass', listening: 'mic', thinking: 'hourglass', answering: 'chat', done: 'check', ended: 'stop', error: 'alert',
}

/**
 * Text and icon for a state. `typing`: the microphone is not sending, so "listening" means "waiting for what you type".
 * `fallback` is the status line the panel already has (it keeps the wording that is specific to the mic, the error and so on).
 */
export function visualStatus(status: Connection, turn: TurnPhase, { typing, fallback }: { typing: boolean; fallback: string }): VisualStatus {
  const kind = statusKind(status, turn)
  const text = {
    idle: fallback,
    connecting: fallback,
    listening: typing ? 'Listening for your typing. Type a question below.' : fallback,
    thinking: 'Thinking. The answer will appear below.',
    answering: 'Answering. Read it below as it arrives.',
    done: typing ? 'Done. Your turn: type below.' : 'Done. Your turn.',
    ended: fallback,
    error: fallback,
  }[kind]
  return { kind, icon: ICONS[kind], text }
}
