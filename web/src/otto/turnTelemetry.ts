/**
 * What the browser tells the server about a turn (D-38), so the server's trace for that turn ends where the visitor is:
 * whether each action passed the second check (toAssistantAction), and when Otto's reply started and finished playing.
 *
 * Core (D-13): pure rules, no browser globals. Only identifiers and closed names go out, never text: the server allow-lists
 * them again (server/app/telemetry.py) and counts a report only for a turn of its own session.
 */

export type TurnEvent = 'action_verified' | 'action_rejected' | 'playback_started' | 'playback_finished'

export type TelemetryMessage = { type: 'telemetry'; event: TurnEvent; turn: string; action?: string }

/** The server's turn ids (secrets.token_hex(8)). */
export const TURN_ID = /^[0-9a-f]{16}$/
const ACTION_NAME = /^[a-z][a-z0-9_]{0,47}$/

export function isTurnId(value: unknown): value is string {
  return typeof value === 'string' && TURN_ID.test(value)
}

/** A report, or null when the turn is not a server turn id. An action name that is not a plain name is left out. */
export function telemetryMessage(event: TurnEvent, turn: unknown, action?: unknown): TelemetryMessage | null {
  if (!isTurnId(turn)) return null
  const message: TelemetryMessage = { type: 'telemetry', event, turn }
  if (typeof action === 'string' && ACTION_NAME.test(action)) message.action = action
  return message
}

/**
 * Tracks one conversation's current turn and turns playback into at most one `playback_started` and one
 * `playback_finished` per turn. "Finished" needs both the server's turn_complete and the player going quiet, because the
 * player also goes quiet in a network gap mid-reply. An interrupted turn reports no finish: the server already ended it.
 */
export class TurnReporter {
  private turn: string | null = null
  private started = false
  private complete = false
  private finished = false

  /** The server opened a turn ({"type":"turn"}). */
  onTurn(id: unknown): void {
    if (!isTurnId(id)) return
    this.turn = id
    this.started = this.complete = this.finished = false
  }

  /** A chunk of Otto's speech was queued to play. */
  onAudio(): TelemetryMessage | null {
    if (this.turn === null || this.started) return null
    this.started = true
    return telemetryMessage('playback_started', this.turn)
  }

  /** The server finished the turn. `playing`: whether the player still has speech queued. */
  onTurnComplete(playing: boolean): TelemetryMessage | null {
    this.complete = true
    return playing ? null : this.finish()
  }

  /** The player went quiet. */
  onIdle(): TelemetryMessage | null {
    return this.complete ? this.finish() : null
  }

  /** The visitor spoke over Otto: nothing more is reported for this turn. An `interrupted` before any audio of the
   *  current turn belongs to the reply a typed message replaced, so it leaves this turn alone (as the server does). */
  onInterrupted(): void {
    if (this.started) this.finished = true
  }

  private finish(): TelemetryMessage | null {
    if (this.turn === null || !this.started || this.finished) return null
    this.finished = true
    return telemetryMessage('playback_finished', this.turn)
  }
}
