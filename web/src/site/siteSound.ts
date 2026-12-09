// The site's sound: off until the visitor turns it on (a click, so no sound before a gesture: D-11). Kit cues go through
// the kit's SoundController; the site's own cues (ticks, blips) are added by the otto-sound-engineer agent.

import { SoundController, type SoundCue } from '../otto'

export type SiteCue = 'tick' | 'faceChange' | 'chapter' | 'boot'
export const SOUND_KEY = 'otto-site:sound'

let controller: SoundController | null = null
let on = false

export function soundOn() { return on }

export function setSoundOn(next: boolean) {
  on = next
  try { localStorage.setItem(SOUND_KEY, next ? '1' : '0') } catch { /* private window: not remembered */ }
  if (next && !controller) controller = new SoundController()
  controller?.setEnabled(next)
}

/** The saved choice; never turns sound on by itself (that needs the visitor's click). */
export function savedSoundOn(): boolean {
  try { return localStorage.getItem(SOUND_KEY) === '1' } catch { return false }
}

export function playKit(cue: SoundCue) { if (on) controller?.play(cue) }

// CREATIVE: placeholder (the sound engineer fills these in).
export function playSite(_cue: SiteCue) {}

export function disposeSound() { controller?.dispose(); controller = null }
