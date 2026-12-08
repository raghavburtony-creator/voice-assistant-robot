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
