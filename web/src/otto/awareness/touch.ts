// How Otto is touched, as a small state machine over pointer events (pure: the hook in useTouch.ts feeds it). It tells a tap
// from a pet (slow stroking), a tickle (fast wiggling), a poke burst (dizzy, then angry if it keeps on) and a carry (held, then
// dragged, then dropped). Everything is local: nothing here reaches the model. The outcomes become `express` events in useTouch.ts.

/** Stroking: back-and-forth moves of the pointer over him (held down, or just hovering), slowly. */
export const PET = {
  /** Direction reversals of x needed. */
  reversals: 3,
  /** They must all fall within this many ms (inclusive). */
  windowMs: 1500,
  /** Mean speed over those reversals must stay under this (px/s). */
  maxSpeed: 600,
  /** Quiet time after a pet or a tickle before another can fire (one burst, one outcome). */
  cooldownMs: 2000,
} as const

/** Tickling: the same wiggling, fast. */
export const TICKLE = {
  reversals: 4,
  windowMs: 1000,
  /** Mean speed must be at least this (px/s). */
  minSpeed: PET.maxSpeed,
} as const

/** A turn of the pointer counts as a reversal only after it has gone this far back (px): jitter is not stroking. */
export const REVERSAL_MIN_PX = 4

/** Poking: fast repeated presses. */
export const POKE = {
  /** Presses needed within `windowMs` (inclusive). */
  downs: 5,
  windowMs: 2000,
  /** The first burst makes him dizzy for exactly this long. */
  dizzyMs: 3000,
  /** A second burst within this long of the first makes him angry instead. */
  repeatWithinMs: 10000,
  angryMs: 2000,
} as const

/** Carrying: held still this long, then moved this far. */
export const CARRY = {
  /** Held at least this long (ms, strictly more) before the first move counts as a carry. */
  holdMs: 200,
  /** Moved farther than this (px, strictly more) from where it was pressed. */
  movePx: 6,
} as const

/** A press shorter than this, with no drag, is a tap (the old click). */
export const TAP = { maxMs: 500 } as const

export type TouchInput = { type: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number; t?: number }

export type TouchOutcome =
  | { kind: 'tap' }
  | { kind: 'pet' }
  | { kind: 'tickle' }
  | { kind: 'poke'; count: number }
  | { kind: 'dizzy'; ms: number }
  | { kind: 'angry'; ms: number }
  | { kind: 'carryStart'; x: number }
  | { kind: 'carryMove'; x: number }
  | { kind: 'drop'; x: number }

export type Touch = {
  feed(input: TouchInput): TouchOutcome[]
  /** Forget everything (a carry in progress ends silently; use feed({type:'cancel'}) to get its drop). */
  reset(): void
  readonly carrying: boolean
  readonly pressed: boolean
}

type Reversal = { t: number; path: number }

/** `now` supplies the time for an input that has no `t`. */
export function createTouch(now?: () => number): Touch {
  let pressed = false
  let carrying = false
  let swiped = false
  let downT = 0
  let downX = 0
  let downY = 0
  let suppressTap = false

  let downs: number[] = []
  let burstAt = Number.NEGATIVE_INFINITY
  let quietUntil = Number.NEGATIVE_INFINITY // poke cooldown (dizzy or angry is showing)
  let strokeQuietUntil = Number.NEGATIVE_INFINITY

  // Stroke tracking.
  let reversals: Reversal[] = []
  let dir = 0
  let ext = 0
  let lastX = 0
  let hasLast = false
  let path = 0

  const resetStroke = () => { reversals = []; dir = 0; hasLast = false; path = 0 }

  const stroke = (x: number, t: number): TouchOutcome[] => {
    if (!hasLast) { hasLast = true; lastX = x; ext = x; return [] }
    path += Math.abs(x - lastX)
    lastX = x
    if (dir === 0) {
      if (Math.abs(x - ext) >= REVERSAL_MIN_PX) { dir = x > ext ? 1 : -1; ext = x }
      return []
    }
    if ((x - ext) * dir > 0) { ext = x; return [] }
    if (Math.abs(x - ext) < REVERSAL_MIN_PX) return []
    dir = -dir
    ext = x
    reversals.push({ t, path })
    const horizon = Math.max(PET.windowMs, TICKLE.windowMs)
    reversals = reversals.filter(r => t - r.t <= horizon)
    if (t < strokeQuietUntil) return []
    const speed = (n: number) => {
      const span = reversals.slice(-n)
      const ms = span[span.length - 1].t - span[0].t
      return ms > 0 ? ((span[span.length - 1].path - span[0].path) / ms) * 1000 : Number.POSITIVE_INFINITY
    }
    const within = (n: number, windowMs: number) =>
      reversals.length >= n && reversals[reversals.length - 1].t - reversals[reversals.length - n].t <= windowMs
    let out: TouchOutcome | null = null
    if (within(TICKLE.reversals, TICKLE.windowMs) && speed(TICKLE.reversals) >= TICKLE.minSpeed) out = { kind: 'tickle' }
    else if (within(PET.reversals, PET.windowMs) && speed(PET.reversals) < PET.maxSpeed) out = { kind: 'pet' }
    if (!out) return []
    resetStroke()
    strokeQuietUntil = t + PET.cooldownMs
    return [out]
  }

  const feed = (input: TouchInput): TouchOutcome[] => {
    const t = input.t ?? now?.() ?? 0
    const { x, y } = input
    switch (input.type) {
      case 'down': {
        pressed = true; swiped = false; suppressTap = false
        downT = t; downX = x; downY = y
        if (t < quietUntil) { suppressTap = true; return [] }
        downs = downs.filter(d => t - d <= POKE.windowMs)
        downs.push(t)
        if (downs.length < POKE.downs) return []
        const count = downs.length
        downs = []
        const angry = t - burstAt <= POKE.repeatWithinMs
        burstAt = t
        suppressTap = true
        resetStroke()
        const ms = angry ? POKE.angryMs : POKE.dizzyMs
        quietUntil = t + ms
        return [{ kind: 'poke', count }, angry ? { kind: 'angry', ms } : { kind: 'dizzy', ms }]
      }
      case 'move': {
        if (carrying) return [{ kind: 'carryMove', x }]
        if (pressed && !swiped && Math.hypot(x - downX, y - downY) > CARRY.movePx) {
          if (t - downT > CARRY.holdMs) {
            carrying = true
            resetStroke()
            return [{ kind: 'carryStart', x }]
          }
          swiped = true
        }
        return stroke(x, t)
      }
      case 'up': {
        if (carrying) { carrying = false; pressed = false; return [{ kind: 'drop', x }] }
        const wasTap = pressed && !swiped && !suppressTap && t - downT <= TAP.maxMs
        pressed = false
        return wasTap ? [{ kind: 'tap' }] : []
      }
      case 'cancel': {
        const wasCarrying = carrying
        carrying = false; pressed = false; swiped = false
        resetStroke()
        return wasCarrying ? [{ kind: 'drop', x }] : []
      }
    }
  }

  const reset = () => {
    pressed = false; carrying = false; swiped = false; suppressTap = false
    downs = []; burstAt = Number.NEGATIVE_INFINITY; quietUntil = Number.NEGATIVE_INFINITY; strokeQuietUntil = Number.NEGATIVE_INFINITY
    resetStroke()
  }

  return { feed, reset, get carrying() { return carrying }, get pressed() { return pressed } }
}

/** A click on the robot opens the panel only once the clicks have stopped for this long (ms). */
export const ACTIVATE_SETTLE_MS = 300

export type ActivateGate = {
  /** One click on the robot. */
  click(): void
  /** Drop a pending activation (unmount). */
  cancel(): void
}

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void }

/**
 * Turns clicks on the robot into "open the panel", without spoiling a poke. Opening the panel on the first click made Otto
 * step aside for it (or hide, on a phone) under the visitor's pointer, so the rest of a five-click burst landed on the panel
 * and he never got dizzy. Here a click waits ACTIVATE_SETTLE_MS for the next one: a run of fewer than POKE.downs clicks then
 * opens the panel once, and a run that reaches a poke burst (touch.ts makes him dizzy or angry) opens nothing.
 */
export function createActivateGate(activate: () => void, timers: Timers, settleMs: number = ACTIVATE_SETTLE_MS): ActivateGate {
  let count = 0
  let pending: unknown = null
  const cancel = () => { if (pending !== null) timers.clear(pending); pending = null; count = 0 }
  return {
    click() {
      count += 1
      if (pending !== null) timers.clear(pending)
      pending = timers.set(() => {
        pending = null
        const poked = count >= POKE.downs
        count = 0
        if (!poked) activate()
      }, settleMs)
    },
    cancel,
  }
}
