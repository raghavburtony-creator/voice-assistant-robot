// The site's sound: off until the visitor turns it on (a click, so no sound before a gesture: D-11). Kit cues go through
// the kit's SoundController; the site's own cues are synthesised here (no audio files). Both share one AudioContext,
// made lazily on the first play after setSoundOn(true). Sound never carries information the screen doesn't (D-06).

import { SoundController, type SoundCue } from '../otto'

export type SiteCue = 'tick' | 'faceChange' | 'chapter' | 'boot'
export const SOUND_KEY = 'otto-site:sound'
export const VOLUME_KEY = 'otto-site:volume'

/** One tone: start (s after the cue), length, attack, pitch glide f0 to f1 (Hz), wave, level (before the master). */
type Tone = { at: number; dur: number; attack: number; f0: number; f1: number; wave: OscillatorType; level: number }
const tone = (at: number, dur: number, f0: number, f1 = f0, level = 0.5, wave: OscillatorType = 'sine', attack = 0.006): Tone => ({ at, dur, attack, f0, f1, wave, level })

// CREATIVE: placeholder (all pitches, levels and shapes below are neutral first guesses; the owner decides by ear)
export const SITE_TONES: Readonly<Record<SiteCue | 'step', readonly Tone[]>> = {
  tick: [tone(0, 0.03, 1400, 1100, 0.25, 'triangle', 0.002)],
  faceChange: [tone(0, 0.07, 660, 700, 0.4), tone(0.07, 0.09, 880, 920, 0.4)],
  chapter: [tone(0, 1.4, 110, 130, 0.45, 'sine', 0.5), tone(0, 1.4, 165, 175, 0.25, 'sine', 0.6)],
  boot: [tone(0, 0.09, 523), tone(0.08, 0.09, 659), tone(0.16, 0.18, 880, 880, 0.4, 'triangle')],
  step: [tone(0, 0.025, 180, 120, 0.12, 'triangle', 0.002)],
}

/** The shortest gap between two plays of a cue (ms); anything sooner is dropped, never queued. */
export const MIN_GAP_MS: Readonly<Record<SiteCue | 'step', number>> = { tick: 40, faceChange: 120, chapter: 1200, boot: 1500, step: 280 }

const HEADROOM = 0.35
const SILENT = 0.0001
const DEFAULT_VOLUME = 0.6

let controller: SoundController | null = null
let context: AudioContext | null = null
let master: GainNode | null = null
let on = false
let footsteps = false
let volume = readVolume()
const lastPlayed: Partial<Record<SiteCue | 'step', number>> = {}
const live = new Set<{ osc: OscillatorNode; gain: GainNode }>()

function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY))
    return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? clamp01(v) : DEFAULT_VOLUME
  } catch { return DEFAULT_VOLUME }
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0))

export function soundOn() { return on }

export function setSoundOn(next: boolean) {
  on = next
  try { localStorage.setItem(SOUND_KEY, next ? '1' : '0') } catch { /* private window: not remembered */ }
  if (next && !controller) controller = new SoundController({ volume, createContext: getContext })
  controller?.setEnabled(next)
}

/** The saved choice; never turns sound on by itself (that needs the visitor's click). */
export function savedSoundOn(): boolean {
  try { return localStorage.getItem(SOUND_KEY) === '1' } catch { return false }
}

export function setVolume(v: number) {
  volume = clamp01(v)
  try { localStorage.setItem(VOLUME_KEY, String(volume)) } catch { /* not remembered */ }
  controller?.setVolume(volume)
  if (master && context) master.gain.setTargetAtTime(volume * HEADROOM, context.currentTime, 0.02)
}
export function getVolume() { return volume }

export function setFootsteps(next: boolean) { footsteps = next }

/** The shared context: made once, on the first play (never before setSoundOn(true)). Null if Web Audio is missing. */
function getContext(): AudioContext {
  if (context) return context
  const ctx = new AudioContext()
  const gain = ctx.createGain()
  gain.gain.value = volume * HEADROOM
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 12
  gain.connect(limiter)
  limiter.connect(ctx.destination)
  context = ctx
  master = gain
  return ctx
}

export function playKit(cue: SoundCue) { if (on) controller?.play(cue) }

export function playSite(cue: SiteCue) { if (on && volume > 0) fire(cue) }

/** A walking tick, only when sound and footsteps are both on. Cheap to call on every scroll or move. */
export function step() { if (on && footsteps && volume > 0) fire('step') }

function fire(name: SiteCue | 'step') {
  const now = performance.now()
  const last = lastPlayed[name]
  if (last !== undefined && now - last < MIN_GAP_MS[name]) return // rate cap: drop, don't queue
  let ctx: AudioContext
  try { ctx = getContext() } catch { return } // no Web Audio here: stay silent
  lastPlayed[name] = now
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  const start = ctx.currentTime + 0.01
  for (const t of SITE_TONES[name]) {
    const t0 = start + t.at, t1 = t0 + t.dur
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = t.wave
    osc.frequency.setValueAtTime(t.f0, t0)
    if (t.f1 !== t.f0) osc.frequency.exponentialRampToValueAtTime(t.f1, t1)
    gain.gain.setValueAtTime(SILENT, t0)
    gain.gain.exponentialRampToValueAtTime(t.level, t0 + t.attack)
    gain.gain.exponentialRampToValueAtTime(SILENT, t1)
    osc.connect(gain)
    gain.connect(master!)
    const entry = { osc, gain }
    live.add(entry)
    osc.onended = () => { osc.disconnect(); gain.disconnect(); live.delete(entry) }
    osc.start(t0)
    osc.stop(t1 + 0.02)
  }
}

export function disposeSound() {
  on = false
  footsteps = false
  controller?.dispose()
  controller = null
  for (const { osc, gain } of live) { try { osc.stop() } catch { /* already stopped */ } osc.disconnect(); gain.disconnect() }
  live.clear()
  master?.disconnect()
  master = null
  const ctx = context
  context = null
  void ctx?.close().catch(() => {})
  for (const k of Object.keys(lastPlayed) as (keyof typeof lastPlayed)[]) delete lastPlayed[k]
}
