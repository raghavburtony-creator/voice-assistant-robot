// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeVoiceServer } from './fakeServer'

type Received = { type: string; id?: string; card?: { title: string; body: string } }

function connect(server: FakeVoiceServer, received: Received[]) {
  const socket = server.createSocket('ws://localhost/api/v1/voice/live')
  socket.onmessage = event => {
    if (typeof event.data === 'string') received.push(JSON.parse(event.data) as Received)
  }
  socket.onopen = () => socket.send(JSON.stringify({ type: 'start' }))
  return socket
}

describe('lab outbox reconnect', () => {
  afterEach(() => vi.useRealTimers())

  it('replays a result created while disconnected until the browser acknowledges it', async () => {
    vi.useFakeTimers()
    const server = new FakeVoiceServer()
    const received: Received[] = []
    let socket = connect(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.some(message => message.type === 'ready')).toBe(true)

    socket.close()
    const eventId = server.queueTaskResult('Research complete', 'Three useful documents were found.')
    received.length = 0

    socket = connect(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.filter(message => message.type === 'outbox_event')).toEqual([
      { type: 'outbox_event', id: eventId, card: { title: 'Research complete', body: 'Three useful documents were found.' } },
    ])

    socket.send(JSON.stringify({ type: 'outbox_ack', id: eventId }))
    socket.close()
    received.length = 0
    socket = connect(server, received)
    await vi.advanceTimersByTimeAsync(900)
    expect(received.some(message => message.type === 'outbox_event')).toBe(false)
    socket.close()
    server.dispose()
  })
})
