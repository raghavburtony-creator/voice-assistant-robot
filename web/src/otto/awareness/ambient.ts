// Pure rules for the faces Otto wears on his own (core: plain fields in, answers out; useAwareness reads the browser).

import type { RobotExpression } from '../robot/robot'

/** The fields of a media element that decide whether it is audible playback. */
export type MediaFacts = { paused: boolean; muted: boolean; volume: number; hasSrcObject: boolean }

/**
 * Whether a media element counts as music or sound the visitor can hear. A muted or silent element, or one fed from a
 * MediaStream (a camera preview, such as a shared-camera preview), is not playback.
 */
export const isAudiblePlayback = (m: MediaFacts): boolean =>
  !m.paused && !m.muted && !m.hasSrcObject && Number.isFinite(m.volume) && m.volume > 0

/** How long after he turns idle he gets bored: half way to falling asleep, at least a second. */
export const boredDelayMs = (idleLookAroundMs: number, sleepTimeoutMs: number): number => {
  const gap = (sleepTimeoutMs - idleLookAroundMs) / 2
  return Number.isFinite(gap) ? Math.max(1000, gap) : 1000
}

/** The face of a task that is running: searching, and focused once it has run `thinkingAfterMs`. */
export const taskFace = (runningMs: number, thinkingAfterMs: number): { face: RobotExpression; thinking: boolean } =>
  runningMs >= thinkingAfterMs ? { face: 'focused', thinking: true } : { face: 'searching', thinking: false }
