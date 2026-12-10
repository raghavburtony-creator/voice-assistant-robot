import { describe, expect, it, vi } from 'vitest'
import type { ServerMessage } from '../messages'
import { applyPanelMessage, isPanelMessage, MAX_SEEN_OUTBOX_EVENTS, PANEL_MESSAGE_TYPES, type PanelDeps, type PanelMessage } from './panelMessages'

/** Fake deps: every setter records what it was given; an updater is run against `start` so the result can be checked. */
function deps(overrides: Partial<PanelDeps> = {}) {
  const calls: Record<string, unknown[]> = {}
  const setter = (name: string, start: unknown = []) => (value: unknown) => {
    (calls[name] ??= []).push(typeof value === 'function' ? (value as (v: unknown) => unknown)(start) : value)
  }
  const d: PanelDeps = {
    setMemoryProposals: setter('memoryProposals'), setMemoryAvailable: setter('memoryAvailable'),
    setMemoryEnabled: setter('memoryEnabled'), setMemoryItems: setter('memoryItems'),
    setMemoryManageResult: setter('memoryManageResult'), setWorkAvailable: setter('workAvailable'),
    setWorkEnabled: setter('workEnabled'), setContextUsage: setter('contextUsage'),
    setHandoffOptions: setter('handoffOptions'), setHandoffResult: setter('handoffResult'),
    setHandoffSaving: setter('handoffSaving'), setBackgroundTasks: setter('backgroundTasks'),
    setPendingCards: setter('pendingCards'),
    addCard: vi.fn(), onAvatar: vi.fn(), onEnvironmental: vi.fn(),
    sharing: () => ({ source: null, generation: 0 }),
    seenOutboxEvents: new Set<string>(),
    send: vi.fn(), forgetOwner: vi.fn(), nowSeconds: () => 1000,
    ...overrides,
  }
  return { d, calls }
}

const msg = (value: object) => value as PanelMessage

describe('panel messages', () => {
  it('claims every panel type and none of the session lifecycle ones', () => {
    for (const type of PANEL_MESSAGE_TYPES) expect(isPanelMessage({ type } as ServerMessage), type).toBe(true)
    for (const type of ['ready', 'transcript', 'interrupted', 'turn_complete', 'action', 'error', 'ended']) {
      expect(isPanelMessage({ type } as ServerMessage), type).toBe(false)
    }
  })

  it('shows an outbox card once and acknowledges every delivery, including a redelivery', () => {
    const { d } = deps()
    const event = msg({ type: 'outbox_event', id: 'o-1', card: { title: 'Result', body: 'Done' } })
    applyPanelMessage(event, d)
    applyPanelMessage(event, d)
    expect(d.addCard).toHaveBeenCalledTimes(1)
    expect(d.send).toHaveBeenCalledTimes(2)
    expect(d.send).toHaveBeenCalledWith({ type: 'outbox_ack', id: 'o-1' })
  })

  it('never shows or acknowledges an outbox card that fails the card check', () => {
    const { d } = deps()
    applyPanelMessage(msg({ type: 'outbox_event', id: 'o-2', card: { title: 42 } }), d)
    expect(d.addCard).not.toHaveBeenCalled()
    expect(d.send).not.toHaveBeenCalled()
  })

  it('keeps the seen outbox ids bounded', () => {
    const seen = new Set(Array.from({ length: MAX_SEEN_OUTBOX_EVENTS }, (_, i) => `o-old${i}`))
    const { d } = deps({ seenOutboxEvents: seen })
    applyPanelMessage(msg({ type: 'outbox_event', id: 'o-new', card: { title: 'T', body: 'B' } }), d)
    expect(seen.size).toBe(MAX_SEEN_OUTBOX_EVENTS)
    expect(seen.has('o-old0')).toBe(false)
    expect(seen.has('o-new')).toBe(true)
  })

  it('drops the owner cookie only after a forget-all the server confirms (D-34)', () => {
    const { d } = deps()
    applyPanelMessage(msg({ type: 'memory_manage_result', operation: 'forget_all', status: 'failed' }), d)
    applyPanelMessage(msg({ type: 'memory_manage_result', operation: 'forget_one', status: 'forgotten' }), d)
    expect(d.forgetOwner).not.toHaveBeenCalled()
    applyPanelMessage(msg({ type: 'memory_manage_result', operation: 'forget_all', status: 'forgotten' }), d)
    expect(d.forgetOwner).toHaveBeenCalledTimes(1)
  })

  it('passes a camera proposal on only for the share that is on now (D-21)', () => {
    const proposal = { topic: 'object', message: 'A mug is on the desk.' }
    const stopped = deps()
    applyPanelMessage(msg({ type: 'environmental', generation: 1, proposal }), stopped.d)
    expect(stopped.d.onEnvironmental).not.toHaveBeenCalled()
    const earlier = deps({ sharing: () => ({ source: 'camera', generation: 2 }) })
    applyPanelMessage(msg({ type: 'environmental', generation: 1, proposal }), earlier.d)
    expect(earlier.d.onEnvironmental).not.toHaveBeenCalled()
    const current = deps({ sharing: () => ({ source: 'camera', generation: 1 }) })
    applyPanelMessage(msg({ type: 'environmental', generation: 1, proposal }), current.d)
    expect(current.d.onEnvironmental).toHaveBeenCalledTimes(1)
  })

  it('puts a permission question in the panel as text too (D-06)', () => {
    const { d } = deps()
    applyPanelMessage(msg({ type: 'avatar', event: { kind: 'permission', id: 'r1', state: 'asking', message: 'May I open Billing?' } }), d)
    expect(d.addCard).toHaveBeenCalledWith({ title: 'Asking your permission', body: 'May I open Billing?' })
    expect(d.onAvatar).toHaveBeenCalledTimes(1)
  })

  it('clears the memory list when memory is switched off, and the handoff options when work is', () => {
    const { d, calls } = deps()
    applyPanelMessage(msg({ type: 'memory_state', available: true, enabled: false }), d)
    applyPanelMessage(msg({ type: 'work_state', available: true, enabled: false }), d)
    expect(calls.memoryItems).toEqual([[]])
    expect(calls.handoffOptions).toEqual([null])
  })

  it('ends the saving state when a handoff result arrives', () => {
    const { d, calls } = deps()
    applyPanelMessage(msg({ type: 'handoff_result', status: 'saved', redacted: false }), d)
    expect(calls.handoffSaving).toEqual([false])
  })
})
