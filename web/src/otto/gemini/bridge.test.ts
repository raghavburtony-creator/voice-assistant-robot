import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGeminiVoiceBridge, mapEvent, type VoiceBridgeTarget } from './bridge'
import type { VadHandlers } from './vad'
import { parseProxyMessage, type BridgeEvent } from './transports'

// --- fakes -------------------------------------------------------------------------------------------------------------
const recorders: { onFrame: (pcm: ArrayBuffer) => void; stopped: boolean }[] = []
vi.mock('../audio', async original => ({
  ...(await original<typeof import('../audio')>()),
  startRecorder: vi.fn(async (onFrame: (pcm: ArrayBuffer) => void) => {
    const r = { onFrame, stopped: false }
    recorders.push(r)
    return { stop: () => { r.stopped = true }, setMuted: () => {}, stream: {} as MediaStream }
  }),
}))
const detectors: { handlers: VadHandlers; disposed: boolean; noiseFloor: number; initialFloor?: number }[] = []
vi.mock('./vad', async original => ({
  ...(await original<typeof import('./vad')>()),
  VoiceActivityDetector: class {
    handlers: VadHandlers; disposed = false; noiseFloor = 0.04; initialFloor?: number
    constructor(_s: unknown, _o: unknown, handlers: VadHandlers, _c?: unknown, initialFloor?: number) { this.handlers = handlers; this.initialFloor = initialFloor; detectors.push(this) }
    dispose() { this.disposed = true }
  },
}))

class FakeNode { connected = true; connect() { return this } disconnect() { this.connected = false } }
class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null
  stopped = false
  onended: (() => void) | null = null
  start() {}
  stop() { this.stopped = true }
}
class FakeContext {
  static made: FakeContext[] = []
  state = 'running'; currentTime = 0; destination = new FakeNode(); sources: FakeSource[] = []
  constructor() { FakeContext.made.push(this) }
  createAnalyser() { return Object.assign(new FakeNode(), { fftSize: 32, frequencyBinCount: 16, getFloatFrequencyData() {} }) }
  createBuffer(_c: number, length: number, rate: number) { const d = new Float32Array(length); return { duration: length / rate, getChannelData: () => d } }
  createBufferSource() { const s = new FakeSource(); this.sources.push(s); return s }
  resume() { return Promise.resolve() }
  close() { this.state = 'closed'; return Promise.resolve() }
}
class FakeSocket {
  static made: FakeSocket[] = []
  readyState = 0; binaryType = 'blob'; sent: unknown[] = []; closed = false
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  url: string
  constructor(url: string) { this.url = url; FakeSocket.made.push(this) }
  send(d: unknown) { this.sent.push(d) }
  close() { this.closed = true; this.readyState = 3 }
  open() { this.readyState = 1; this.onopen?.() }
  receive(data: unknown) { this.onmessage?.({ data }) }
}
const pcm = (n = 2400) => new Int16Array(n).fill(1000).buffer

function fakeOtto() {
  const calls: unknown[][] = []
  const disconnect = vi.fn()
  const rec = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]) }
  const otto: VoiceBridgeTarget = {
    connectAudioNode: node => { calls.push(['connectAudioNode', node]); return disconnect },
    speakText: (...a) => { calls.push(['speakText', ...a]); return Promise.resolve(true) },
    interrupt: rec('interrupt'), playGesture: rec('playGesture'), setFace: rec('setFace'), setState: rec('setState'),
    playSound: (...a) => { calls.push(['playSound', ...a]); return true },
  }
  return { otto, calls, disconnect, names: () => calls.map(c => c[0]) }
}

beforeEach(() => {
  FakeContext.made = []; FakeSocket.made = []; recorders.length = 0; detectors.length = 0
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('window', new EventTarget())
})
afterEach(() => vi.unstubAllGlobals())

// --- mapping -----------------------------------------------------------------------------------------------------------
describe('mapEvent', () => {
  const m = (e: BridgeEvent, audible = false) => mapEvent(e, audible)
  it('maps every lifecycle event', () => {
    expect(m({ type: 'ready' })).toEqual([{ do: 'gesture', name: 'welcomeWave' }, { do: 'face', face: 'happy' }, { do: 'state', state: 'listening' }])
    expect(m({ type: 'interrupted' })).toEqual([{ do: 'interrupt' }, { do: 'stopAudio' }, { do: 'state', state: 'listening' }])
    expect(m({ type: 'userSpeech' }, true)).toEqual([]) // late transcript while he talks: not a barge-in
    expect(m({ type: 'userSpeech' }, false)).toEqual([{ do: 'state', state: 'listening' }])
    expect(m({ type: 'thinking' })).toEqual([{ do: 'state', state: 'thinking' }, { do: 'gesture', name: 'thinkingHand' }])
    expect(m({ type: 'audio', pcm: pcm() })).toEqual([{ do: 'state', state: 'talking' }])
    expect(m({ type: 'turnComplete' })).toEqual([{ do: 'state', state: 'listening' }])
    expect(m({ type: 'error', message: 'x' })).toEqual([{ do: 'face', face: 'glitch' }, { do: 'sound', cue: 'chirpNegative' }])
    expect(m({ type: 'closed', reason: 'x' })).toEqual([{ do: 'gesture', name: 'goodbyeWave' }, { do: 'face', face: 'resting' }, { do: 'state', state: 'idle' }])
    expect(m({ type: 'text', text: 'hi' })).toEqual([])
  })
})

// --- parsers -----------------------------------------------------------------------------------------------------------
describe('parseProxyMessage', () => {
  it('parses this repo\'s messages and binary audio, drops what does not fit', () => {
    const audio = pcm()
    expect(parseProxyMessage(audio)).toEqual([{ type: 'audio', pcm: audio }])
    expect(parseProxyMessage('{"type":"ready","limitSeconds":600}')).toEqual([{ type: 'ready' }])
    expect(parseProxyMessage('{"type":"transcript","role":"assistant","text":"Hi"}')).toEqual([{ type: 'text', text: 'Hi' }])
    expect(parseProxyMessage('{"type":"transcript","role":"user","text":"yo"}')).toEqual([{ type: 'userSpeech' }])
    expect(parseProxyMessage('{"type":"interrupted"}')).toEqual([{ type: 'interrupted' }])
    expect(parseProxyMessage('{"type":"turn_complete"}')).toEqual([{ type: 'turnComplete' }])
    expect(parseProxyMessage('{"type":"error","code":"busy","message":"Busy"}')).toEqual([{ type: 'error', message: 'Busy' }])
    expect(parseProxyMessage('{"type":"ended","reason":"limit"}')).toEqual([{ type: 'closed', reason: 'limit' }])
    for (const bad of ['{nope', '[]', 'null', '{"type":"transcript","role":"robot","text":"x"}', '{"type":"transcript","role":"user","text":5}',
      '{"type":"error"}', '{"type":"mystery"}', '{"type":"action","action":5}', '{"type":"action"}', new ArrayBuffer(0), 42])
      expect(parseProxyMessage(bad)).toEqual([])
  })

  it('passes an action on raw, without its envelope, for a handler to check (D-46)', () => {
    expect(parseProxyMessage('{"type":"action","action":"lead","page":"about","section":"privacy","turn":"0123456789abcdef"}'))
      .toEqual([{ type: 'action', action: { action: 'lead', page: 'about', section: 'privacy' } }])
  })
})

// --- the bridge --------------------------------------------------------------------------------------------------------
describe('createGeminiVoiceBridge', () => {
  it('refuses raw API keys and key fields in proxy options', () => {
    const { otto } = fakeOtto()
    const rawKey = 'AIzaSyA1234567890abcdefghijklmnop'
    expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: `wss://voice.example/ws?key=${rawKey}` } })).toThrow(/API key/)
    expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'wss://voice.example/ws', apiKey: 'k' } as never })).toThrow(/API key/)
    expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'wss://voice.example/ws' }, apiKey: 'k' } as never)).toThrow(/API key/)
    expect(FakeSocket.made).toHaveLength(0)
  })
  it('refuses a missing or retired transport with a clear error (D-40)', () => {
    const { otto } = fakeOtto()
    expect(() => createGeminiVoiceBridge(otto, undefined as never)).toThrow(/type: "proxy"/)
    expect(() => createGeminiVoiceBridge(otto, {} as never)).toThrow(/type: "proxy"/)
    expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'live', token: 'auth_tokens/abc' } } as never)).toThrow(/removed \(D-40\)/)
    expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'proxy' } } as never)).toThrow(/type: "proxy"/)
    expect(FakeSocket.made).toHaveLength(0)
  })

  it('proxy: starts the session, plays audio through one tap, streams text, and maps the lifecycle', async () => {
    const { otto, calls, names } = fakeOtto()
    const states: string[] = []
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' }, language: 'de', onState: s => states.push(s) })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    expect(ws.binaryType).toBe('arraybuffer')
    ws.open()
    expect(JSON.parse(ws.sent[0] as string)).toEqual({ type: 'start', language: 'de' })
    ws.receive('{"type":"ready"}')
    await done
    expect(bridge.state).toBe('open')
    expect(calls).toContainEqual(['playGesture', 'welcomeWave'])
    ws.receive(pcm())
    ws.receive('{"type":"transcript","role":"assistant","text":"Hello "}')
    ws.receive('{"type":"transcript","role":"assistant","text":"there"}')
    ws.receive('garbage')
    expect(names().filter(n => n === 'connectAudioNode')).toHaveLength(1)
    expect(FakeContext.made).toHaveLength(1)
    expect(FakeContext.made[0].sources).toHaveLength(1)
    expect(calls).toContainEqual(['setState', 'talking'])
    // The bubble gets the spoken channel, a piece at a time (channels.ts).
    expect(calls.filter(c => c[0] === 'speakText').map(c => c[1])).toEqual(['Hello', 'Hello there'])
    ws.receive('{"type":"turn_complete"}')
    expect(calls.at(-1)).toEqual(['setState', 'listening'])
    bridge.sendText('  where is it? ')
    expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({ type: 'text', text: 'where is it?' })
    expect(calls.slice(-2)).toEqual([['setState', 'thinking'], ['playGesture', 'thinkingHand']])
    ws.receive('{"type":"error","code":"upstream","message":"Oops"}')
    expect(calls.slice(-2)).toEqual([['setFace', 'glitch'], ['playSound', 'chirpNegative']])
    ws.receive('{"type":"ended","reason":"limit"}')
    expect(calls.slice(-3)).toEqual([['playGesture', 'goodbyeWave'], ['setFace', 'resting'], ['setState', 'idle']])
    expect(states).toEqual(['connecting', 'open', 'closed'])
  })

  it('actions go to onAction only, never to Otto; without onAction they are dropped (D-46)', async () => {
    const { otto, names } = fakeOtto()
    const actions: unknown[] = []
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' }, onAction: a => actions.push(a) })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    const before = names().length
    ws.receive('{"type":"action","action":"navigate","page":"about"}')
    expect(actions).toEqual([{ action: 'navigate', page: 'about' }])
    expect(names()).toHaveLength(before)

    const quiet = createGeminiVoiceBridge(fakeOtto().otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const quietDone = quiet.connect()
    const ws2 = FakeSocket.made[1]
    ws2.open(); ws2.receive('{"type":"ready"}'); await quietDone
    expect(() => ws2.receive('{"type":"action","action":"navigate","page":"about"}')).not.toThrow()
  })

  it('page and context reported before ready wait, latest per key, and go out once the session is ready', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    bridge.setPage('home')
    bridge.publish('guide_targets', { targets: [] })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open()
    bridge.setPage('about', 'About')
    bridge.publish('guide_targets', { targets: [{ id: 'nav', label: 'the menu' }] })
    bridge.publish('lead', { page: 'about', section: 'privacy', found: false }, 'lead_section_missing')
    expect(ws.sent).toHaveLength(1) // only the start message so far
    ws.receive('{"type":"ready"}'); await done
    expect(ws.sent.slice(1).map(s => JSON.parse(s as string))).toEqual([
      { type: 'page', page: 'about', title: 'About' },
      { type: 'context', key: 'guide_targets', data: { targets: [{ id: 'nav', label: 'the menu' }] } },
      { type: 'context', key: 'lead', data: { page: 'about', section: 'privacy', found: false }, announce: 'lead_section_missing' },
    ])
    bridge.publish('guide_targets', null)
    expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({ type: 'context', key: 'guide_targets', data: null })
  })

  it('barge-in stops queued audio and interrupts Otto', async () => {
    const { otto, calls } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    void bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}')
    ws.receive(pcm()); ws.receive(pcm())
    const sources = FakeContext.made[0].sources
    expect(sources).toHaveLength(2)
    ws.receive('{"type":"interrupted"}')
    expect(sources.every(s => s.stopped && !s.connected)).toBe(true)
    expect(calls).toContainEqual(['interrupt'])
    expect(calls.at(-1)).toEqual(['setState', 'listening'])
    // The next turn plays again.
    ws.receive(pcm())
    expect(FakeContext.made[0].sources.at(-1)!.stopped).toBe(false)
    bridge.close()
  })

  it('a late user transcript while Otto is audible does not cut him off', async () => {
    const { otto, calls } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    void bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}')
    ws.receive(pcm())
    const playing = FakeContext.made[0].sources[0]
    const before = calls.length
    ws.receive('{"type":"transcript","role":"user","text":"what I said earlier"}')
    expect(playing.stopped).toBe(false)
    expect(calls.slice(before)).toEqual([])
    // Once he is quiet, user speech means listening.
    playing.stopped = true; playing.onended?.()
    ws.receive('{"type":"transcript","role":"user","text":"next question"}')
    expect(calls.at(-1)).toEqual(['setState', 'listening'])
    expect(calls.filter(c => c[0] === 'interrupt')).toHaveLength(0)
    bridge.close()
  })

  it('the proxy url must be wss:, or ws: to localhost', () => {
    const { otto } = fakeOtto()
    for (const url of ['ws://example.com/ws', 'http://localhost/ws', '/ws/voice', 'not a url'])
      expect(() => createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url } }).connect()).toThrow(/wss:/)
    for (const url of ['wss://example.com/ws', 'ws://localhost:8000/ws', 'ws://127.0.0.1/ws', 'ws://[::1]:8000/ws'])
      expect(() => { void createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url } }).connect() }).not.toThrow()
    expect(FakeSocket.made).toHaveLength(4)
  })

  it('close() releases socket, audio, recorder and the tap, once', async () => {
    const { otto, calls, disconnect } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' }, microphone: true })
    const done = bridge.connect().catch(e => e)
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}')
    await done
    await vi.waitFor(() => expect(recorders).toHaveLength(1))
    recorders[0].onFrame(pcm(800))
    expect(ws.sent.at(-1)).toBeInstanceOf(ArrayBuffer)
    ws.receive(pcm())
    const before = ws.sent.length
    recorders[0].onFrame(pcm(800)) // D-05: held back while Otto is audible
    expect(ws.sent).toHaveLength(before)
    bridge.close()
    bridge.close()
    expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({ type: 'stop' })
    expect(ws.closed).toBe(true)
    expect(ws.onmessage).toBeNull()
    expect(FakeContext.made[0].state).toBe('closed')
    expect(recorders[0].stopped).toBe(true)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(calls.filter(c => c[0] === 'playGesture' && c[1] === 'goodbyeWave')).toHaveLength(1)
    expect(bridge.state).toBe('closed')
  })

  it('a recorder that resolves after close() is stopped at once', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    void bridge.connect().catch(() => {})
    const mic = bridge.startMic()
    bridge.close()
    await mic
    expect(recorders[0].stopped).toBe(true)
  })

  it('vad: the end of speech stops the mic, ends the turn and makes Otto think; no speech goes back to idle', async () => {
    const { otto, calls } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    expect(detectors).toHaveLength(1)
    detectors[0].handlers.onSpeechEnd('silence')
    expect(recorders[0].stopped).toBe(true)
    expect(detectors[0].disposed).toBe(true)
    expect(ws.sent.at(-1)).toBe('{"type":"mic_off"}')
    expect(calls).toContainEqual(['setState', 'thinking'])
    expect(calls).toContainEqual(['playGesture', 'thinkingHand'])
    await bridge.startMic()
    detectors[1].handlers.onNoSpeech()
    expect(recorders[1].stopped).toBe(true)
    expect(calls.at(-1)).toEqual(['setState', 'idle'])
    expect(calls).toContainEqual(['setFace', 'happy'])
    bridge.close()
  })

  it('reopens the mic after the reply, but not once the caller muted it or no speech cancelled it', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    detectors[0].handlers.onSpeechEnd('silence')
    ws.receive('{"type":"turn_complete"}'); await Promise.resolve(); await Promise.resolve()
    expect(recorders).toHaveLength(2)
    bridge.stopMic()
    ws.receive('{"type":"turn_complete"}'); await Promise.resolve()
    expect(recorders).toHaveLength(2)
    await bridge.startMic()
    detectors.at(-1)!.handlers.onNoSpeech()
    ws.receive('{"type":"turn_complete"}'); await Promise.resolve()
    expect(recorders).toHaveLength(3)
    bridge.close()
  })

  it('a reply that lands before the silence timeout restarts the detector; a failed reopen goes back to idle', async () => {
    const { otto, calls } = fakeOtto()
    const errors: Error[] = []
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' }, onError: e => errors.push(e) })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    ws.receive('{"type":"turn_complete"}')
    expect(detectors).toHaveLength(2)
    expect(detectors[0].disposed).toBe(true)
    expect(recorders).toHaveLength(1)
    detectors[1].handlers.onSpeechEnd('silence')
    const { startRecorder } = await import('../audio')
    vi.mocked(startRecorder).mockRejectedValueOnce(new Error('denied'))
    ws.receive('{"type":"turn_complete"}'); await Promise.resolve(); await Promise.resolve()
    expect(errors[0]?.message).toBe('denied')
    expect(calls.at(-1)).toEqual(['setState', 'idle'])
    bridge.close()
  })

  it('the detector is muted while Otto is audible', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    const { muted } = detectors[0].handlers
    expect(muted?.()).toBe(false)
    ws.receive(pcm())
    expect(muted?.()).toBe(true)
    bridge.close()
  })

  it("the room's noise floor goes from one detector to the next, so a reopened mic starts knowing the room", async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    expect(detectors[0].initialFloor).toBeUndefined()
    detectors[0].handlers.onSpeechEnd('silence')
    ws.receive('{"type":"turn_complete"}'); await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    expect(detectors.at(-1)!.initialFloor).toBe(0.04)
    bridge.close()
  })

  it("diagnostics: the turn's completion is reported, with no audio in any event", async () => {
    const { otto } = fakeOtto()
    const events: unknown[] = []
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' }, onDiagnostic: e => events.push(e) })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    ws.receive('{"type":"turn_complete"}')
    expect(events).toEqual([{ type: 'turn_complete' }])
    bridge.close()
  })

  it("text and the microphone are two inputs of one conversation: text neither stops the mic nor opens a new session", async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    await bridge.startMic()
    recorders[0].onFrame(pcm(800))
    bridge.sendText('where is it?')
    expect(recorders[0].stopped).toBe(false)
    expect(detectors[0].disposed).toBe(false)
    recorders[0].onFrame(pcm(800))
    expect(ws.sent.filter(m => m instanceof ArrayBuffer)).toHaveLength(2)
    expect(ws.sent).toContain('{"type":"text","text":"where is it?"}')
    expect(FakeSocket.made).toHaveLength(1)
    bridge.close()
  })

  it('without a microphone (stopped, or never allowed) text still works', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    bridge.sendText('first')
    await bridge.startMic()
    bridge.stopMic()
    bridge.sendText('second')
    expect(ws.sent.filter(m => typeof m === 'string' && m.includes('"text"'))).toHaveLength(2)
    bridge.close()
  })

  it('two channels: the bubble never shows code or URLs; they come to onVisual', async () => {
    const { otto, calls } = fakeOtto()
    const visual: unknown[] = []
    const bridge = createGeminiVoiceBridge(otto, {
      transport: { type: 'proxy', url: 'ws://localhost/ws' },
      onVisual: parts => visual.push(...parts),
    })
    const done = bridge.connect()
    const ws = FakeSocket.made[0]
    ws.open(); ws.receive('{"type":"ready"}'); await done
    const say = (text: string) => ws.receive(JSON.stringify({ type: 'transcript', role: 'assistant', text }))
    say('Run this: ```sh\nnpm ci\n``` and see https://example.com/docs ')
    say('for more.')
    ws.receive('{"type":"turn_complete"}')
    const bubble = calls.filter(c => c[0] === 'speakText').map(c => c[1] as string)
    expect(bubble.at(-1)).toBe('Run this: and see for more.')
    for (const line of bubble) expect(line).not.toMatch(/npm ci|https?:|\`\`\`/)
    expect(visual).toEqual([{ kind: 'code', lang: 'sh', text: 'npm ci' }, { kind: 'link', url: 'https://example.com/docs' }])
    bridge.close()
  })
  it('a connection that closes before ready rejects connect()', async () => {
    const { otto } = fakeOtto()
    const bridge = createGeminiVoiceBridge(otto, { transport: { type: 'proxy', url: 'ws://localhost/ws' } })
    const done = bridge.connect()
    FakeSocket.made[0].onclose?.()
    await expect(done).rejects.toThrow(/closed/)
    expect(bridge.state).toBe('closed')
  })

})
