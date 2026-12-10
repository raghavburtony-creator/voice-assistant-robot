// Reaching the server: the voice socket's URL, the anonymous owner cookie (D-34), and the audio code loaded on first use.

import { apiBase } from '../../otto.config'

export const SOCKET_PATH = '/api/v1/voice/live'
const OWNER_PATH = '/api/v1/voice/owner'

/** WebSocket URL for a server path, on the API host or else this page's host. */
export function socketUrl(path: string): string {
  const base = apiBase()
  const url = new URL(path, base || window.location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}

/** Asks for the anonymous owner cookie (D-34). Best effort: a missing server or a refusal never blocks the session, and it
 *  gives up after five seconds. The socket opens after it settles so the handshake carries the cookie. */
export function claimOwner(): Promise<unknown> {
  try {
    if (typeof fetch !== 'function') return Promise.resolve()
    const abort = new AbortController()
    const timer = window.setTimeout(() => abort.abort(), 5000)
    return fetch(`${apiBase()}${OWNER_PATH}`, { method: 'POST', credentials: 'include', signal: abort.signal })
      .catch(() => undefined).finally(() => window.clearTimeout(timer))
  } catch { return Promise.resolve() }
}

/** Visitor reset (D-34): once the server has forgotten everything, drop the owner cookie so the next session is a fresh owner. */
export function forgetOwner(): void {
  if (typeof fetch !== 'function') return
  void fetch(`${apiBase()}${OWNER_PATH}`, { method: 'DELETE', credentials: 'include' }).catch(() => undefined)
}

export type AudioModule = typeof import('../audio')
/** The guide's speech player, recorder and meter. Not part of the first page: it loads the first time the guide is used. */
let audioModule: AudioModule | null = null
let audioLoad: Promise<AudioModule> | null = null

/**
 * Loads the guide's audio code once (a failed load is tried again next time). The App starts it when the panel opens,
 * so it has normally arrived before Start is pressed, and the speech player can still be made inside that click.
 */
export function loadAssistantAudio(): Promise<AudioModule> {
  audioLoad ??= import('../audio').then(
    loaded => { audioModule = loaded; return loaded },
    (error: unknown) => { audioLoad = null; throw error },
  )
  return audioLoad
}

/** The audio code, if it has already arrived (then a start can stay inside the click). */
export function loadedAudio(): AudioModule | null {
  return audioModule
}
