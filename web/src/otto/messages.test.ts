import { describe, expect, it } from 'vitest'
import { memoryProposalCopy, parseServerMessage, pendingCopy, toAssistantAction, toAssistantCard, toPendingItems, toTaskListItems } from './messages'

describe('navigation actions', () => {
  it('accepts a static page or a live reported destination, as an id only', () => {
    const live = (id: string) => id === 'project.42'
    expect(toAssistantAction({ action: 'navigate', page: 'home' })).toEqual({ action: 'navigate', page: 'home' })
    expect(toAssistantAction({ action: 'navigate', page: 'project.42' }, undefined, undefined, live))
      .toEqual({ action: 'navigate', page: 'project.42' })
    expect(toAssistantAction({ action: 'navigate', page: 'old-project' }, undefined, undefined, live)).toBeNull()
    expect(toAssistantAction({ action: 'navigate', page: 'https://example.com' }, undefined, undefined, () => true)).toBeNull()
    expect(toAssistantAction({ action: 'navigate', page: '/settings' }, undefined, undefined, () => true)).toBeNull()
    expect(toAssistantAction({ action: 'navigate', page: 42 }, undefined, undefined, () => true)).toBeNull()
  })
})

describe('guide actions', () => {
  it('passes the target through the schema', () => {
    const m = parseServerMessage('{"type":"action","action":"guide","target":"save"}')
    expect(m).toMatchObject({ type: 'action', action: 'guide', target: 'save' })
  })
  it('accepts only a target the page has', () => {
    const on = (id: string) => id === 'save'
    expect(toAssistantAction({ action: 'guide', target: 'save' }, on)).toEqual({ action: 'guide', target: 'save' })
    expect(toAssistantAction({ action: 'guide', target: 'nope' }, on)).toBeNull()
    expect(toAssistantAction({ action: 'guide', target: 'save' })).toBeNull()
    expect(toAssistantAction({ action: 'guide', target: 5 }, () => true)).toBeNull()
  })
})

describe('task actions', () => {
  it('start only a task the page offered, checked again in the browser', () => {
    const m = parseServerMessage('{"type":"action","action":"task","task":"show-message"}')
    expect(m).toMatchObject({ type: 'action', action: 'task', task: 'show-message' })
    const offered = (id: string) => id === 'show-message'
    expect(toAssistantAction({ action: 'task', task: 'show-message' }, undefined, offered)).toEqual({ action: 'task', task: 'show-message' })
    expect(toAssistantAction({ action: 'task', task: 'nope' }, undefined, offered)).toBeNull()
    expect(toAssistantAction({ action: 'task', task: 'show-message' })).toBeNull() // no check given: refused
    expect(toAssistantAction({ action: 'task', task: 7 }, undefined, () => true)).toBeNull()
  })
})

describe('task continuity resume actions', () => {
  it('accepts only a task and step currently offered by the page', () => {
    const m = parseServerMessage('{"type":"action","action":"task_resume","task":"show-message","step":"confirm"}')
    expect(m).toMatchObject({ type: 'action', action: 'task_resume', task: 'show-message', step: 'confirm' })
    const offered = (id: string) => id === 'show-message'
    expect(toAssistantAction({ action: 'task_resume', task: 'show-message', step: 'confirm' }, undefined, offered))
      .toEqual({ action: 'task_resume', task: 'show-message', step: 'confirm' })
    expect(toAssistantAction({ action: 'task_resume', task: 'missing', step: 'confirm' }, undefined, offered)).toBeNull()
    expect(toAssistantAction({ action: 'task_resume', task: 'show-message', step: 'missing step' }, undefined, offered)).toBeNull()
    expect(toAssistantAction({ action: 'task_resume', task: 'show-message', step: 4 }, undefined, offered)).toBeNull()
  })
})

describe('task moves', () => {
  it('pass only stop, back or next, checked again in the browser', () => {
    const m = parseServerMessage('{"type":"action","action":"task_move","move":"back"}')
    expect(m).toMatchObject({ type: 'action', action: 'task_move', move: 'back' })
    for (const move of ['stop', 'back', 'next'] as const) expect(toAssistantAction({ action: 'task_move', move })).toEqual({ action: 'task_move', move })
    for (const move of ['skip', 'goto', 'STOP', '', 3, null, undefined]) expect(toAssistantAction({ action: 'task_move', move })).toBeNull()
  })
})

describe("environmental proposal messages", () => {
  it("accepts the dedicated proposal envelope for independent validation", () => {
    expect(parseServerMessage(JSON.stringify({
      type: "environmental", generation: 1, proposal: { topic: "object", message: "A parcel is visible." },
    }))).toMatchObject({ type: "environmental", proposal: { topic: "object" } })
  })
})

describe('visitor-confirmed memory messages', () => {
  it('accepts a bounded proposal with a closed id and memory kind', () => {
    const requestId = 'a'.repeat(32)
    expect(parseServerMessage(JSON.stringify({
      type: 'memory_proposal', request_id: requestId, content: 'Prefers concise answers',
      kind: 'user_fact', redacted: false,
    }))).toMatchObject({ type: 'memory_proposal', request_id: requestId, content: 'Prefers concise answers' })
  })

  it('accepts all six server kinds and defaults the operation to add', () => {
    for (const kind of ['user_fact', 'preference', 'instruction', 'episodic', 'session', 'temporary']) {
      expect(parseServerMessage(JSON.stringify({
        type: 'memory_proposal', request_id: 'd'.repeat(32), content: 'x', kind, redacted: false,
      }))).toMatchObject({ kind, operation: 'add' })
    }
    expect(parseServerMessage(JSON.stringify({
      type: 'memory_proposal', request_id: 'd'.repeat(32), content: 'x', kind: 'semantic', redacted: false,
    }))).toBeNull()
  })

  it('carries the operation and record id, and rejects an unknown operation or malformed record id', () => {
    const base = { type: 'memory_proposal', request_id: 'e'.repeat(32), content: 'x', kind: 'preference', redacted: false }
    const record_id = '12345678-1234-4234-8234-123456789abc'
    for (const operation of ['update', 'forget']) {
      expect(parseServerMessage(JSON.stringify({ ...base, operation, record_id }))).toMatchObject({ operation, record_id })
    }
    expect(parseServerMessage(JSON.stringify({ ...base, operation: 'delete' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ ...base, operation: 'forget', record_id: '../x' }))).toBeNull()
  })

  it('words each operation so a forget never reads as a save', () => {
    expect(memoryProposalCopy('add')).toMatchObject({ title: 'Save this to memory?', confirm: 'Save' })
    expect(memoryProposalCopy('update')).toMatchObject({ title: 'Update this memory to…?', confirm: 'Update' })
    expect(memoryProposalCopy('forget')).toMatchObject({ title: 'Forget this memory?', confirm: 'Forget' })
  })

  it('sanitizes proposal text and rejects malformed ids, kinds and empty content', () => {
    const base = { type: 'memory_proposal', request_id: 'b'.repeat(32), content: '  Keep\u0000 this\nshort  ', kind: 'episodic', redacted: false }
    expect(parseServerMessage(JSON.stringify(base))).toMatchObject({ content: 'Keep this short' })
    for (const message of [
      { ...base, request_id: 'not-an-id' },
      { ...base, content: '   ' },
      { ...base, kind: 'working' },
      { ...base, redacted: 'false' },
    ]) expect(parseServerMessage(JSON.stringify(message))).toBeNull()
  })

  it('accepts only known memory confirmation results', () => {
    const requestId = 'c'.repeat(32)
    expect(parseServerMessage(JSON.stringify({ type: 'memory_result', request_id: requestId, status: 'saved' })))
      .toMatchObject({ type: 'memory_result', status: 'saved' })
    expect(parseServerMessage(JSON.stringify({ type: 'memory_result', request_id: requestId, status: 'created' }))).toBeNull()
  })
})

describe('memory panel messages', () => {
  it('accepts available/consent state and a bounded list across all six kinds', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'memory_state', available: true, enabled: true })))
      .toMatchObject({ type: 'memory_state', available: true, enabled: true })
    expect(parseServerMessage(JSON.stringify({ type: 'memory_items', items: [{
      id: 'a'.repeat(36), kind: 'instruction', content: 'Use metric units',
      sensitivity: 'normal', created_at: 100, updated_at: 101, owner_locked: true,
    }] }))).toMatchObject({ type: 'memory_items', items: [{ kind: 'instruction', owner_locked: true }] })
    for (const items of [
      [{ id: 'a'.repeat(36), kind: 'semantic', content: 'old', sensitivity: 'normal', created_at: 1, updated_at: 1, owner_locked: false }],
      [{ id: 'bad', kind: 'user_fact', content: 'x', sensitivity: 'normal', created_at: 1, updated_at: 1, owner_locked: false }],
      Array.from({ length: 501 }, (_, i) => ({ id: i.toString(16).padStart(36, '0'), kind: 'user_fact', content: 'x', sensitivity: 'normal', created_at: 1, updated_at: 1, owner_locked: false })),
    ]) expect(parseServerMessage(JSON.stringify({ type: 'memory_items', items }))).toBeNull()
  })

  it('accepts only known forget results and closed operation labels', () => {
    expect(parseServerMessage(JSON.stringify({
      type: 'memory_manage_result', operation: 'forget_one', status: 'forgotten', record_id: 'b'.repeat(36),
    }))).toMatchObject({ type: 'memory_manage_result', status: 'forgotten' })
    expect(parseServerMessage(JSON.stringify({
      type: 'memory_manage_result', operation: 'shell', status: 'forgotten',
    }))).toBeNull()
  })
})

describe('avatar messages', () => {
  it('pass the schema; the event inside is checked by parseAvatarEvent, not trusted here', () => {
    expect(parseServerMessage('{"type":"avatar","event":{"kind":"working","id":"r1"}}')).toMatchObject({ type: 'avatar', event: { kind: 'working', id: 'r1' } })
    expect(parseServerMessage('{"type":"avatar","event":"anything"}')).toMatchObject({ type: 'avatar' })
  })
})

describe('card actions', () => {
  it('pass the schema and come out as plain, capped text', () => {
    const m = parseServerMessage(JSON.stringify({ type: 'action', action: 'card', card: { title: 'Steps', body: 'One.' } }))
    expect(m).toMatchObject({ type: 'action', action: 'card' })
    const card = { title: ' Steps\u0000 ', body: 'a\n\nb', code: 'x\n\ty\u0007  \n', follow_ups: ['Next?', 3, '', 'b'.repeat(200), 'c', 'd'] }
    expect(toAssistantAction({ action: 'card', card })).toEqual({ action: 'card', card: {
      title: 'Steps', body: 'a b', code: 'x\n\ty', followUps: ['Next?', 'b'.repeat(80), 'c'],
    } })
    const long = toAssistantAction({ action: 'card', card: { title: 't'.repeat(500), body: 'b'.repeat(5000), code: 'c'.repeat(9000) } })
    expect(long?.action === 'card' && [long.card.title.length, long.card.body.length, long.card.code?.length]).toEqual([80, 600, 2000])
  })
  it('refuse a card with no title or body, or of the wrong shape', () => {
    for (const card of [undefined, null, 'x', {}, { title: 'T' }, { title: '  ', body: 'b' }, { title: 'T', body: 5 }, { title: 'T', body: 'b', follow_ups: 'no' }])
      expect(toAssistantAction({ action: 'card', card })).toBeNull()
  })
})

describe('durable background work messages (TASK-02, #172)', () => {
  it('parses approval_request and drops one with a bad id or risk', () => {
    const base = { type: 'approval_request', request_id: 'a'.repeat(32), tool_label: 'Run it', risk: 'high', expires_at: 1700000120 }
    expect(parseServerMessage(JSON.stringify(base))).toMatchObject({ type: 'approval_request', request_id: 'a'.repeat(32), risk: 'high' })
    expect(parseServerMessage(JSON.stringify({ ...base, request_id: 'nope' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ ...base, risk: 'low' }))).toBeNull()
  })

  it('parses work_state and rejects one with a wrong type', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'work_state', available: true, enabled: false })))
      .toMatchObject({ type: 'work_state', available: true, enabled: false })
    expect(parseServerMessage(JSON.stringify({ type: 'work_state', available: 'yes', enabled: false }))).toBeNull()
  })

  it('parses task_list and drops each bad item, never the whole list', () => {
    const good = { id: 't-' + 'a'.repeat(32), title: 'Search the project docs', state: 'paused', progress: 0.5, reason: null }
    const message = parseServerMessage(JSON.stringify({
      type: 'task_list',
      items: [good, { ...good, id: 'has space' }, { ...good, state: 'exploded' }, { ...good, progress: 2 }, { ...good, title: '' }, 'text', null],
    }))
    expect(message).toMatchObject({ type: 'task_list' })
    if (message?.type !== 'task_list') throw new Error('unreachable')
    expect(toTaskListItems(message.items)).toEqual([good])
  })

  it('refuses a task_list of more than twenty items', () => {
    const item = { id: 'task-1', title: 'x', state: 'running', progress: 0, reason: null }
    expect(parseServerMessage(JSON.stringify({ type: 'task_list', items: Array(21).fill(item) }))).toBeNull()
  })
})

describe('pending items (TASK-03, #174)', () => {
  const item = { id: 'p-' + 'a'.repeat(32), task_id: 't-' + 'b'.repeat(32), reason: 'approval', action: 'Send the email', risk: 'medium', expires_at: 1700086400, token: 'tok_' + 'x'.repeat(18) }

  it('parses pending_items and drops each bad item, never the whole list', () => {
    const message = parseServerMessage(JSON.stringify({
      type: 'pending_items',
      items: [item, { ...item, id: 'has space' }, { ...item, reason: 'sign_in' }, 'text'],
    }))
    expect(message).toMatchObject({ type: 'pending_items' })
    if (message?.type !== 'pending_items') throw new Error('unreachable')
    expect(toPendingItems(message.items)).toEqual([item])
    expect(toPendingItems([{ ...item, risk: 'extreme' }, { ...item, action: '' }, { ...item, token: 'short' }, { ...item, expires_at: -1 }])).toEqual([])
  })

  it('refuses a snapshot of more than four items and cleans a label to one line', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'pending_items', items: Array(5).fill(item) }))).toBeNull()
    expect(toPendingItems([{ ...item, action: ' Send\n the   email\u0000 ' }])[0].action).toBe('Send the email')
  })

  it('knows needs_you as a task state', () => {
    const good = { id: 't-' + 'a'.repeat(32), title: 'Job', state: 'needs_you', progress: 0, reason: null }
    expect(toTaskListItems([good])).toEqual([good])
  })

  it('words each reason with its own buttons', () => {
    expect(pendingCopy('approval')).toMatchObject({ yes: 'Approve', no: 'Deny' })
    expect(pendingCopy('confirmation')).toMatchObject({ yes: 'Confirm', no: 'Cancel' })
    expect(pendingCopy('retry')).toMatchObject({ yes: 'Try again', no: 'Give up' })
    expect(pendingCopy('input')).toMatchObject({ yes: 'Send', no: '' })
  })
})



describe('durable result outbox events', () => {
  it('accepts only a stable event id and leaves card validation to the card parser', () => {
    const id = `o-${'a'.repeat(32)}`
    expect(parseServerMessage(JSON.stringify({ type: 'outbox_event', id, card: { title: 'Finished', body: 'The result is ready.' } })))
      .toMatchObject({ type: 'outbox_event', id })
    expect(parseServerMessage(JSON.stringify({ type: 'outbox_event', id: 'not-an-event', card: { title: 'x', body: 'y' } }))).toBeNull()
    expect(toAssistantCard({ title: 'Finished', body: 'The result is ready.' })).toEqual({ title: 'Finished', body: 'The result is ready.' })
    expect(toAssistantCard({ title: '', body: 'missing title' })).toBeNull()
  })
})


describe('context stewardship and handoff messages', () => {
  it('accepts bounded context usage and explicit handoff save results only', () => {
    expect(parseServerMessage(JSON.stringify({
      type: 'context_usage', used_tokens: 104858, window_tokens: 131072, percent: 80, level: 'warning',
    }))).toMatchObject({ type: 'context_usage', percent: 80, level: 'warning' })
    expect(parseServerMessage(JSON.stringify({
      type: 'context_usage', used_tokens: -1, window_tokens: 131072, percent: 80, level: 'warning',
    }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({
      type: 'handoff_options',
      tasks: [{ id: 'task-1', title: 'Background task', state: 'running' }],
      decisions: [{ id: 'a'.repeat(32), tool_label: 'Delete draft', risk: 'high' }],
    }))).toMatchObject({ type: 'handoff_options', tasks: [{ id: 'task-1' }], decisions: [{ risk: 'high' }] })
    expect(parseServerMessage(JSON.stringify({
      type: 'handoff_options', tasks: [{ id: 'task-1', title: 'Task', state: 'completed' }], decisions: [],
    }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({
      type: 'handoff_result', status: 'saved', redacted: false, expires_at: 1_800_000_000, task_count: 1, decision_count: 1,
    }))).toMatchObject({ type: 'handoff_result', status: 'saved', task_count: 1, decision_count: 1 })
    expect(parseServerMessage(JSON.stringify({
      type: 'handoff_result', status: 'unknown', redacted: false,
    }))).toBeNull()
  })
})
