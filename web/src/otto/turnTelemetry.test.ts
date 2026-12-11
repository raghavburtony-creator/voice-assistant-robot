import { describe, expect, it } from 'vitest'
import { TurnReporter, telemetryMessage } from './turnTelemetry'

const T1 = '0123456789abcdef'
const T2 = 'fedcba9876543210'

describe('telemetryMessage', () => {
  it('names a server turn and a plain action name only', () => {
    expect(telemetryMessage('action_verified', T1, 'navigate')).toEqual({ type: 'telemetry', event: 'action_verified', turn: T1, action: 'navigate' })
    expect(telemetryMessage('action_rejected', T1, 'Open <b>this</b>')).toEqual({ type: 'telemetry', event: 'action_rejected', turn: T1 })
    expect(telemetryMessage('action_verified', 'not-a-turn')).toBeNull()
    expect(telemetryMessage('action_verified', undefined)).toBeNull()
  })
})

describe('TurnReporter', () => {
  it('reports one start and one finish per turn, finishing only after turn_complete and quiet', () => {
    const r = new TurnReporter()
    expect(r.onAudio()).toBeNull() // no turn yet
    r.onTurn(T1)
    expect(r.onAudio()?.event).toBe('playback_started')
    expect(r.onAudio()).toBeNull()
    expect(r.onIdle()).toBeNull() // a network gap mid-reply is not the end
    expect(r.onTurnComplete(true)).toBeNull() // still playing
    expect(r.onIdle()).toEqual({ type: 'telemetry', event: 'playback_finished', turn: T1 })
    expect(r.onIdle()).toBeNull()
  })

  it('finishes at once when the reply already played out before turn_complete', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    expect(r.onTurnComplete(false)?.event).toBe('playback_finished')
  })

  it('reports no finish for an interrupted turn, and starts fresh on the next', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    r.onInterrupted()
    expect(r.onTurnComplete(false)).toBeNull()
    r.onTurn(T2)
    expect(r.onAudio()?.turn).toBe(T2)
  })

  it('leaves a new turn alone when the old reply\'s interrupted arrives after it opened', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    r.onTurn(T2)
    r.onInterrupted() // for T1's reply
    r.onAudio()
    expect(r.onTurnComplete(false)).toEqual({ type: 'telemetry', event: 'playback_finished', turn: T2 })
  })

  it('reports no finish when the visitor cut the reply off after turn_complete, while audio was still queued', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    expect(r.onTurnComplete(true)).toBeNull()
    r.onInterrupted() // interrupt(): the local stop flushes the queue
    expect(r.onIdle()).toBeNull()
  })

  it('reports no finish when the local stop comes before turn_complete and the server sends no interrupted', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    r.onInterrupted()
    expect(r.onTurnComplete(false)).toBeNull()
    expect(r.onIdle()).toBeNull()
  })

  it('still reports the next turn after a local interruption', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    r.onAudio()
    r.onInterrupted()
    r.onTurn(T2)
    expect(r.onAudio()).toEqual({ type: 'telemetry', event: 'playback_started', turn: T2 })
    expect(r.onTurnComplete(false)).toEqual({ type: 'telemetry', event: 'playback_finished', turn: T2 })
  })

  it('reports no finish for a turn that never played', () => {
    const r = new TurnReporter()
    r.onTurn(T1)
    expect(r.onTurnComplete(false)).toBeNull()
  })

  it('ignores a malformed turn id', () => {
    const r = new TurnReporter()
    r.onTurn('<script>')
    expect(r.onAudio()).toBeNull()
  })
})
