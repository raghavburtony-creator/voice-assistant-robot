// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeVoiceServer } from './fakeServer'

describe('FakeVoiceServer memory panel protocol', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('supports opt-in, proposal save, list, single forget and owner-wide forget', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000001' })
    localStorage.setItem('otto-lab:continuity-task', JSON.stringify({
      task: 'guided-tour', step: 'welcome', savedAt: Date.now(),
    }))

    const server = new FakeVoiceServer()
    const socket = server.createSocket('ws://localhost/api/v1/voice/live')
    const messages: Record<string, unknown>[] = []
    socket.onmessage = event => {
      if (typeof event.data === 'string') messages.push(JSON.parse(event.data) as Record<string, unknown>)
    }

    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    expect(messages.some(message => message.type === 'ready')).toBe(true)

    socket.send(JSON.stringify({ type: 'memory_list' }))
    expect(messages.at(-2)).toMatchObject({ type: 'memory_state', available: true, enabled: false })
    expect(messages.at(-1)).toEqual({ type: 'memory_items', items: [] })

    socket.send(JSON.stringify({ type: 'memory_settings', enabled: true }))
    expect(messages.at(-2)).toMatchObject({ type: 'memory_state', available: true, enabled: true })
    expect(messages.at(-1)).toEqual({ type: 'memory_items', items: [] })

    socket.send(JSON.stringify({ type: 'text', text: 'remember that I prefer concise answers' }))
    await vi.advanceTimersByTimeAsync(400)
    const proposal = messages.find(message => message.type === 'memory_proposal')
    expect(proposal).toBeDefined()
    const requestId = proposal?.request_id
    expect(typeof requestId).toBe('string')

    socket.send(JSON.stringify({ type: 'memory_consent', request_id: requestId, accepted: true }))
    expect(messages.at(-1)).toMatchObject({ type: 'memory_result', request_id: requestId, status: 'saved' })

    socket.send(JSON.stringify({ type: 'memory_list' }))
    const listed = messages.at(-1) as { type: string; items: Array<{ id: string; content: string; kind: string }> }
    expect(listed.type).toBe('memory_items')
    expect(listed.items).toHaveLength(1)
    expect(listed.items[0]).toMatchObject({ content: 'I prefer concise answers', kind: 'user_fact' })

    socket.send(JSON.stringify({ type: 'memory_forget', record_id: listed.items[0].id }))
    expect(messages.at(-2)).toMatchObject({
      type: 'memory_manage_result', operation: 'forget_one', status: 'forgotten',
      record_id: listed.items[0].id,
    })
    expect(messages.at(-1)).toEqual({ type: 'memory_items', items: [] })

    // Save a second item so clear-all exercises a non-empty owner profile.
    socket.send(JSON.stringify({ type: 'text', text: 'remember that I work with Python' }))
    await vi.advanceTimersByTimeAsync(400)
    const secondProposal = messages.filter(message => message.type === 'memory_proposal').at(-1)
    socket.send(JSON.stringify({ type: 'memory_consent', request_id: secondProposal?.request_id, accepted: true }))
    socket.send(JSON.stringify({ type: 'memory_list' }))
    const beforeClear = messages.at(-1) as { items: Array<{ id: string }> }
    expect(beforeClear.items).toHaveLength(1)

    socket.send(JSON.stringify({ type: 'memory_forget', all: true }))
    expect(messages.at(-3)).toMatchObject({
      type: 'memory_manage_result', operation: 'forget_all', status: 'forgotten', count: 1,
    })
    expect(messages.at(-2)).toEqual({ type: 'memory_state', available: false, enabled: false })
    expect(messages.at(-1)).toEqual({ type: 'memory_items', items: [] })
    expect(localStorage.getItem('otto-lab:continuity-task')).toBeNull()

    server.dispose()
  })

  it('keeps the saved profile across a fake-server restart but resets session consent', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000002' })

    const firstServer = new FakeVoiceServer()
    const firstSocket = firstServer.createSocket('ws://localhost/api/v1/voice/live')
    const firstMessages: Record<string, unknown>[] = []
    firstSocket.onmessage = event => {
      if (typeof event.data === 'string') firstMessages.push(JSON.parse(event.data) as Record<string, unknown>)
    }
    await vi.advanceTimersByTimeAsync(300)
    firstSocket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    firstSocket.send(JSON.stringify({ type: 'memory_settings', enabled: true }))
    firstSocket.send(JSON.stringify({ type: 'text', text: 'remember that My name is Raghav' }))
    await vi.advanceTimersByTimeAsync(400)
    const proposal = firstMessages.find(message => message.type === 'memory_proposal')
    expect(proposal).toBeDefined()
    firstSocket.send(JSON.stringify({
      type: 'memory_consent', request_id: proposal?.request_id, accepted: true,
    }))
    expect(JSON.parse(localStorage.getItem('otto-lab:memory-profile') || '[]')).toHaveLength(1)
    firstServer.dispose()

    // A new fake server represents a process restart. Saved data is reloaded, while
    // the visitor must independently turn memory on for this new session.
    const restartedServer = new FakeVoiceServer()
    const restartedSocket = restartedServer.createSocket('ws://localhost/api/v1/voice/live')
    const restartedMessages: Record<string, unknown>[] = []
    restartedSocket.onmessage = event => {
      if (typeof event.data === 'string') restartedMessages.push(JSON.parse(event.data) as Record<string, unknown>)
    }
    await vi.advanceTimersByTimeAsync(300)
    restartedSocket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)

    restartedSocket.send(JSON.stringify({ type: 'memory_list' }))
    expect(restartedMessages.at(-2)).toMatchObject({
      type: 'memory_state', available: true, enabled: false,
    })
    expect(restartedMessages.at(-1)).toEqual({ type: 'memory_items', items: [] })

    restartedSocket.send(JSON.stringify({ type: 'memory_settings', enabled: true }))
    const afterRestart = restartedMessages.at(-1) as {
      type: string; items: Array<{ content: string; kind: string }>
    }
    expect(afterRestart.type).toBe('memory_items')
    expect(afterRestart.items).toHaveLength(1)
    expect(afterRestart.items[0]).toMatchObject({
      content: 'My name is Raghav', kind: 'user_fact',
    })

    restartedSocket.send(JSON.stringify({ type: 'text', text: "What's my name?" }))
    await vi.advanceTimersByTimeAsync(2500)
    const spokenAnswer = restartedMessages
      .filter(message => message.type === 'transcript' && message.role === 'assistant')
      .map(message => message.text)
      .join('')
    expect(spokenAnswer).toContain('Your name is Raghav.')

    restartedServer.dispose()
  })
})

describe('FakeVoiceServer pending items (#174)', () => {
  afterEach(() => { vi.useRealTimers(); localStorage.clear() })

  async function connect() {
    vi.useFakeTimers()
    const server = new FakeVoiceServer()
    const socket = server.createSocket('ws://localhost/api/v1/voice/live')
    const messages: Record<string, unknown>[] = []
    socket.onmessage = event => { if (typeof event.data === 'string') messages.push(JSON.parse(event.data) as Record<string, unknown>) }
    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    return { server, socket, messages }
  }

  it('shows a pending card, refuses a wrong token and a wrong-shaped answer, then resumes on the right one', async () => {
    const { server, socket, messages } = await connect()
    expect(server.needsYou('approval')).toBe(true)
    const shown = messages.at(-1) as { type: string; items: Array<{ id: string; token: string; reason: string; risk: string }> }
    expect(shown.type).toBe('pending_items')
    expect(shown.items).toHaveLength(1)
    expect(shown.items[0]).toMatchObject({ reason: 'approval', risk: 'high' })
    const { id, token } = shown.items[0]

    socket.send(JSON.stringify({ type: 'pending_answer', id, token: 'wrong-wrong-wrong-wrong', answer: { approved: true } }))
    socket.send(JSON.stringify({ type: 'pending_answer', id, token, answer: { approved: 'yes' } }))
    expect((messages.at(-1) as { items: unknown[] }).items).toHaveLength(1)  // refused: the card stays

    socket.send(JSON.stringify({ type: 'pending_answer', id, token, answer: { approved: true } }))
    expect(messages.at(-1)).toEqual({ type: 'pending_items', items: [] })  // the card goes
    await vi.advanceTimersByTimeAsync(300)
    expect(messages.at(-1)).toMatchObject({ type: 'action', action: 'card', card: { title: 'Task finished', body: 'Done: Send the weekly report.' } })

    socket.send(JSON.stringify({ type: 'pending_answer', id, token, answer: { approved: true } }))  // one answer per item
    expect(messages.at(-1)).toEqual({ type: 'pending_items', items: [] })
  })

  it('answers a scripted phrase with a pending item of the reason it names, and a tool approval with Approve or Deny', async () => {
    const { server, socket, messages } = await connect()
    socket.send(JSON.stringify({ type: 'text', text: 'ask me for a name' }))
    await vi.advanceTimersByTimeAsync(400)
    const items = messages.filter(m => m.type === 'pending_items').at(-1) as { items: Array<{ reason: string }> }
    expect(items.items[0].reason).toBe('input')

    expect(server.approvalRequest()).toBe(true)
    const request = messages.filter(m => m.type === 'approval_request').at(-1) as { type: string; request_id: string }
    expect(request.type).toBe('approval_request')
    socket.send(JSON.stringify({ type: 'approval_answer', request_id: request.request_id, approved: false }))
    const denial = messages.filter(m => m.type === 'avatar').at(-1)
    expect(denial).toMatchObject({ type: 'avatar', event: { kind: 'permission', state: 'denied' } })
  })
})

type OutboxReceived = { type: string; id?: string; card?: { title: string; body: string } }

function connectWithOutbox(server: FakeVoiceServer, received: OutboxReceived[]) {
  const socket = server.createSocket('ws://localhost/api/v1/voice/live')
  socket.onmessage = event => {
    if (typeof event.data === 'string') received.push(JSON.parse(event.data) as OutboxReceived)
  }
  socket.onopen = () => socket.send(JSON.stringify({ type: 'start' }))
  return socket
}

describe('lab outbox reconnect (OUT-01)', () => {
  afterEach(() => vi.useRealTimers())

  it('replays a result created while disconnected until the browser acknowledges it', async () => {
    vi.useFakeTimers()
    const server = new FakeVoiceServer()
    const received: OutboxReceived[] = []
    let socket = connectWithOutbox(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.some(message => message.type === 'ready')).toBe(true)
    socket.send(JSON.stringify({ type: 'work_settings', enabled: true }))

    socket.close()
    const eventId = server.queueTaskResult('Research complete', 'Three useful documents were found.')
    if (!eventId) throw new Error('The lab outbox should accept results only after durable-work opt-in.')
    received.length = 0

    socket = connectWithOutbox(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.filter(message => message.type === 'outbox_event')).toEqual([
      { type: 'outbox_event', id: eventId, card: { title: 'Research complete', body: 'Three useful documents were found.' } },
    ])

    socket.send(JSON.stringify({ type: 'outbox_ack', id: eventId }))
    socket.close()
    received.length = 0
    socket = connectWithOutbox(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.some(message => message.type === 'outbox_event')).toBe(false)
    socket.close()
    server.dispose()
  })
})



describe('lab context stewardship and handoff (CTX-01)', () => {
  afterEach(() => { vi.useRealTimers(); localStorage.clear() })

  it('requires opt-in, saves selected IDs only and consumes the selection once on reconnect', async () => {
    vi.useFakeTimers()
    const server = new FakeVoiceServer()
    const received: Record<string, any>[] = []
    let socket = server.createSocket('ws://localhost/api/v1/voice/live')
    socket.onmessage = event => { if (typeof event.data === 'string') received.push(JSON.parse(event.data)) }
    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)

    socket.send(JSON.stringify({ type: 'handoff_save', task_ids: ['lab-task-1'], decision_ids: [] }))
    expect(received.at(-1)).toMatchObject({ type: 'handoff_result', status: 'unavailable' })

    socket.send(JSON.stringify({ type: 'work_settings', enabled: true }))
    server.avatar({ kind: 'working', id: 'lab-task-1', topic: 'Background task' })
    server.approvalRequest()
    const decisionId = received.find(message => message.type === 'approval_request')?.request_id as string
    expect(received.some(message => message.type === 'handoff_options'
      && message.tasks.some((task: { id: string }) => task.id === 'lab-task-1')
      && message.decisions.some((decision: { id: string }) => decision.id === decisionId))).toBe(true)

    socket.send(JSON.stringify({ type: 'handoff_save', task_ids: ['lab-task-1'], decision_ids: [decisionId] }))
    expect(received.at(-1)).toMatchObject({ type: 'handoff_result', status: 'saved', task_count: 1, decision_count: 1 })

    socket.close()
    received.length = 0
    socket = server.createSocket('ws://localhost/api/v1/voice/live')
    socket.onmessage = event => { if (typeof event.data === 'string') received.push(JSON.parse(event.data)) }
    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    const handoff = received.find(message => message.type === 'action' && message.action === 'card'
      && message.card?.title === 'Your saved session handoff')
    expect(handoff?.card.body).toContain('lab-task-1')
    expect(handoff?.card.body).toContain(decisionId)
    expect(handoff?.card.body).not.toContain('tool result')

    socket.close()
    received.length = 0
    socket = server.createSocket('ws://localhost/api/v1/voice/live')
    socket.onmessage = event => { if (typeof event.data === 'string') received.push(JSON.parse(event.data)) }
    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    expect(received.some(message => message.type === 'action' && message.action === 'card'
      && message.card?.title === 'Your saved session handoff')).toBe(false)
    socket.close()
    server.dispose()
  })

  it('shows context pressure at 80% and 95%', async () => {
    vi.useFakeTimers()
    const server = new FakeVoiceServer()
    const received: Record<string, unknown>[] = []
    const socket = server.createSocket('ws://localhost/api/v1/voice/live')
    socket.onmessage = event => { if (typeof event.data === 'string') received.push(JSON.parse(event.data) as Record<string, unknown>) }
    await vi.advanceTimersByTimeAsync(300)
    socket.send(JSON.stringify({ type: 'start' }))
    await vi.advanceTimersByTimeAsync(500)
    expect(server.contextUsage('warning')).toBe(true)
    expect(received.at(-1)).toMatchObject({ type: 'context_usage', percent: 80, level: 'warning' })
    expect(server.contextUsage('critical')).toBe(true)
    expect(received.at(-1)).toMatchObject({ type: 'context_usage', percent: 95, level: 'critical' })
    socket.close()
    server.dispose()
  })
})
