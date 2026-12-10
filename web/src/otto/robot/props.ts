// What Otto wears, as the robot draws it: per slot, the prop id being drawn and how much of it shows (its "pop").
// Pure rules (core, D-13); ClayScene.tsx steps them once a frame and hands the result to the shader.
//
// A slot that changes pops out (pop 1 -> 0 over PROP_OUT_S), swaps the id while hidden, then pops back in (0 -> 1 over
// PROP_IN_S, with a small overshoot). Putting something on an empty slot only pops in; taking it off only pops out,
// and once a slot is empty its id is 0, so nothing worn means nothing for the shader to draw (it can use its cheapest
// program again). Under reduced motion (D-07) a change is instant: the new prop at pop 1, no overshoot.

import { PROP_SLOTS, propId, type PropSet, type PropSlot } from './robot'

/** Seconds to pop a prop out, and to pop the next one in. */
export const PROP_OUT_S = 0.08
export const PROP_IN_S = 0.18
/** How far past full size the pop-in goes (back-out easing), as a fraction. */
export const PROP_OVERSHOOT = 0.06

export type PropSlotState = { id: number; pop: number; phase: 'rest' | 'out' | 'in'; t: number }
export type PropEase = Record<PropSlot, PropSlotState>

/** Back-out easing for u in 0..1: 0 -> 1, peaking at 1 + PROP_OVERSHOOT on the way. */
const BACK = 1.32 // gives a peak of about PROP_OVERSHOOT (checked in props.test.ts)
export function popIn(u: number): number {
  if (u <= 0) return 0
  if (u >= 1) return 1
  const v = u - 1
  return 1 + (BACK + 1) * v * v * v + BACK * v * v
}

/** The slots at rest, showing `worn` at full size (what he has on when the robot first appears). */
export function createPropEase(worn?: PropSet | null): PropEase {
  const slot = (s: PropSlot): PropSlotState => {
    const id = worn ? propId(s, worn[s]) : 0
    return { id, pop: id ? 1 : 0, phase: 'rest', t: 0 }
  }
  return { eyes: slot('eyes'), head: slot('head'), neck: slot('neck') }
}

/** Steps one slot toward wearing `want` (a shader id). Returns whether anything changed. */
function stepSlot(s: PropSlotState, want: number, dt: number, still: boolean): boolean {
  const was = s.id, wasPop = s.pop
  if (still) {
    s.id = want
    s.pop = want ? 1 : 0
    s.phase = 'rest'
    s.t = 0
    return s.id !== was || s.pop !== wasPop
  }
  if (want !== s.id) {
    // Nothing showing: swap at once and pop in (or rest, empty). Otherwise pop out first, from wherever it is.
    if (s.id === 0 || s.pop === 0) { s.id = want; s.phase = want ? 'in' : 'rest'; s.t = 0; s.pop = 0 }
    else s.phase = 'out'
  } else if (s.phase === 'out') {
    // Asked back for what is already going: pop it in again from about where it is.
    s.phase = 'in'
    s.t = Math.min(1, Math.max(0, s.pop)) * 0.5 * PROP_IN_S
  }
  if (s.phase === 'out') {
    s.pop = Math.max(0, Math.min(s.pop, 1) - dt / PROP_OUT_S)
    if (s.pop < 1e-3) { // snapped, so a leftover never keeps the props program in use
      s.pop = 0
      s.id = want
      s.phase = want ? 'in' : 'rest'
      s.t = 0
    }
  } else if (s.phase === 'in') {
    s.t += dt
    if (s.t >= PROP_IN_S) { s.pop = 1; s.phase = 'rest'; s.t = 0 }
    else s.pop = popIn(s.t / PROP_IN_S)
  }
  return s.id !== was || s.pop !== wasPop || s.phase !== 'rest'
}

/** Steps every slot toward `worn`. Returns true while any slot is popping (keep drawing), false once all rest. */
export function stepProps(ease: PropEase, worn: PropSet, dt: number, still: boolean): boolean {
  let moving = false
  for (const slot of PROP_SLOTS) if (stepSlot(ease[slot], propId(slot, worn[slot]), dt, still)) moving = true
  return moving
}
