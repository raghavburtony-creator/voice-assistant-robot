// The Gemini voice bridge reaches the provider only through the host's backend WebSocket.
// The server speaks this repo's protocol and keeps all Gemini credentials and SDK details server-side (D-01, D-33).

/** What the proxy reports. `userSpeech`: the visitor is talking; `thinking`: the model is working (a tool call). */
export type BridgeEvent =
  | { type: 'ready' }
  | { type: 'audio'; pcm: ArrayBuffer }
  | { type: 'text'; text: string }
  | { type: 'userSpeech' }
  | { type: 'thinking' }
  | { type: 'interrupted' }
  | { type: 'turnComplete' }
  | { type: 'error'; message: string }
  | { type: 'closed'; reason: string }
  /** Something a server tool asked the page to do. Unchecked: only an action handler that checks it may run it (D-02, D-46). */
  | { type: 'action'; action: Record<string, unknown> }

export type Transport = {
  sendAudio(pcm: ArrayBuffer): void
  sendText(text: string): void
  /** The visitor stopped talking: tell the server to end the model's audio stream so it answers. */
  endTurn(): void
  /** The page the visitor is on now (an id from the site map), for the server's session. */
  sendPage(page: string, title?: string): void
  /** What the page reports, under `key` (null clears it); `announce` names an event the server may react to. */
  sendContext(key: string, data: Record<string, unknown> | null, announce?: string): void
  close(): void
}

/** The only supported browser transport: an Otto-protocol WebSocket owned by the host's backend. */
export type ProxyTransportOptions = { type: 'proxy'; url: string }
/** Kept as the public options name; the union is intentionally proxy-only (D-40). */
export type TransportOptions = ProxyTransportOptions

/** Session details sent when the connection opens. */
export type StartDetails = { language?: string; page?: string }

const RAW_KEY = /AIza[0-9A-Za-z_-]{20,}/
const KEY_ERROR = 'Otto\'s Gemini bridge accepts only a proxy WebSocket URL and refuses Gemini API keys in the browser (D-01). '
  + 'Keep GEMINI_API_KEY on your server.'

/** Throws when the options carry what looks like a raw API key or an SDK key field. */
export function assertNoApiKey(options: unknown): void {
  if (!options || typeof options !== 'object') return
  const o = options as Record<string, unknown>
  if ('apiKey' in o || 'key' in o) throw new Error(KEY_ERROR)
  for (const value of Object.values(o)) if (typeof value === 'string' && RAW_KEY.test(value)) throw new Error(KEY_ERROR)
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** This repo's protocol (server/app/voice/route.py). Binary frames are 24 kHz PCM16. */
export function parseProxyMessage(data: unknown): BridgeEvent[] {
  if (data instanceof ArrayBuffer) return data.byteLength ? [{ type: 'audio', pcm: data }] : []
  if (typeof data !== 'string') return []
  let m: unknown
  try { m = JSON.parse(data) } catch { return [] }
  if (!isObject(m)) return []
  switch (m.type) {
    case 'ready': return [{ type: 'ready' }]
    case 'transcript':
      if (typeof m.text !== 'string') return []
      if (m.role === 'assistant') return m.text ? [{ type: 'text', text: m.text }] : []
      return m.role === 'user' ? [{ type: 'userSpeech' }] : []
    case 'interrupted': return [{ type: 'interrupted' }]
    case 'turn_complete': return [{ type: 'turnComplete' }]
    case 'error': return typeof m.message === 'string' ? [{ type: 'error', message: m.message }] : []
    case 'ended': return typeof m.reason === 'string' ? [{ type: 'closed', reason: m.reason }] : []
    // An action is passed on raw: the mascot never runs one. Only an action handler with the host's own allow-list
    // (otto-mascot/navigation, or the React kit's messages.ts) checks and runs it (D-02, D-46).
    case 'action': {
      if (typeof m.action !== 'string') return []
      const { type: _type, turn: _turn, ...action } = m
      return [{ type: 'action', action }]
    }
    default: return []
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The bridge needs `{ transport: { type: 'proxy', url } }`. A JavaScript caller written for the retired direct transport
 * (`type: 'live'`, or no transport and `feed()`) gets a clear error instead of a TypeError (D-40).
 */
export function assertProxyTransport(transport: unknown): asserts transport is ProxyTransportOptions {
  const t = transport as Partial<ProxyTransportOptions> | null | undefined
  if (t && typeof t === 'object' && t.type === 'proxy' && typeof t.url === 'string') return
  throw new Error('Otto\'s Gemini bridge needs { transport: { type: "proxy", url } }: a WebSocket to your backend, speaking '
    + 'this repo\'s protocol. The direct "live" transport and transport-less feed() were removed (D-40).')
}

/** Mic audio must not go out in cleartext: wss: only, except ws: to this machine. */
export function assertSecureProxyUrl(raw: string): void {
  let url: URL
  try { url = new URL(raw) } catch { throw new Error(`The proxy url must be an absolute wss:// url (got "${raw}").`) }
  if (url.protocol === 'wss:' || (url.protocol === 'ws:' && LOCAL_HOSTS.has(url.hostname))) return
  throw new Error(`The proxy url must use wss:// (ws:// is allowed only for localhost); got "${url.protocol}//${url.host}".`)
}

type Socket = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  binaryType: BinaryType
  onopen: ((e: Event) => void) | null
  onmessage: ((e: MessageEvent) => void) | null
  onerror: ((e: Event) => void) | null
  onclose: ((e: CloseEvent) => void) | null
}

/** Opens the host backend's Otto-protocol WebSocket. All incoming messages are checked before dispatch. */
export function openTransport(options: ProxyTransportOptions, start: StartDetails, onEvent: (e: BridgeEvent) => void): Transport {
  assertNoApiKey(options)
  assertProxyTransport(options)
  assertSecureProxyUrl(options.url)
  const ws = new WebSocket(options.url) as unknown as Socket
  ws.binaryType = 'arraybuffer'
  let closed = false
  const send = (data: string | ArrayBuffer) => { if (!closed && ws.readyState === 1) ws.send(data) }

  ws.onopen = () => send(JSON.stringify({
    type: 'start',
    language: start.language ?? 'en',
    ...(start.page ? { page: start.page } : {}),
  }))
  ws.onmessage = event => {
    for (const e of parseProxyMessage(event.data)) onEvent(e)
  }
  ws.onerror = () => onEvent({ type: 'error', message: 'The voice connection failed.' })
  ws.onclose = () => { if (!closed) { closed = true; onEvent({ type: 'closed', reason: 'socket' }) } }

  return {
    sendAudio(pcm) { send(pcm) },
    sendText(text) { send(JSON.stringify({ type: 'text', text })) },
    endTurn() { send(JSON.stringify({ type: 'mic_off' })) },
    sendPage(page, title) { send(JSON.stringify({ type: 'page', page, ...(title ? { title } : {}) })) },
    sendContext(key, data, announce) { send(JSON.stringify({ type: 'context', key, data, ...(announce ? { announce } : {}) })) },
    close() {
      if (closed) return
      send(JSON.stringify({ type: 'stop' }))
      closed = true
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null
      ws.close()
    },
  }
}
