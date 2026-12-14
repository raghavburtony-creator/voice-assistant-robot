import { describe, expect, it } from 'vitest'
import { ACTIVATE_SETTLE_MS, CARRY, createActivateGate, createTouch, PET, POKE, REVERSAL_MIN_PX, TAP, TICKLE, type TouchOutcome } from './touch'

const kinds = (o: TouchOutcome[]) => o.map(x => x.kind)

/** Hover strokes: n+1 legs of `amp` px, one every `stepMs`, so n reversals. Returns the outcomes with the time of each. */
function strokes(m = createTouch(), reversals: number, amp: number, stepMs: number, t0 = 0) {
  const out: TouchOutcome[] = []
  let x = 100
  out.push(...m.feed({ type: 'move', x, y: 0, t: t0 }))
  for (let i = 0; i <= reversals; i++) {
    x += i % 2 === 0 ? amp : -amp
    out.push(...m.feed({ type: 'move', x, y: 0, t: t0 + (i + 1) * stepMs }))
  }
  return out
}

describe('tap', () => {
  it('a quick press and release is a tap', () => {
    const m = createTouch()
    expect(m.feed({ type: 'down', x: 0, y: 0, t: 0 })).toEqual([])
    expect(m.feed({ type: 'up', x: 0, y: 0, t: TAP.maxMs })).toEqual([{ kind: 'tap' }])
  })
  it('a press held past the tap limit is not a tap', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(m.feed({ type: 'up', x: 0, y: 0, t: TAP.maxMs + 1 })).toEqual([])
  })
  it('uses the clock when an input has no time', () => {
    let t = 0
    const m = createTouch(() => t)
    m.feed({ type: 'down', x: 0, y: 0 })
    t = 100
    expect(kinds(m.feed({ type: 'up', x: 0, y: 0 }))).toEqual(['tap'])
  })
})

describe('pet', () => {
  it('3 reversals, slowly, within the window', () => {
    // 3 reversals, 400 ms apart (span 800 ms), 40 px legs: 100 px/s
    expect(kinds(strokes(createTouch(), 3, 40, 400))).toEqual(['pet'])
  })
  it('2 reversals are not enough', () => {
    expect(strokes(createTouch(), 2, 40, 400)).toEqual([])
  })
  it('at the window edge (1500 ms) still pets; 1 ms over does not', () => {
    // reversal times are steps 2,3,4 (the first move only sets the origin and leg 1 sets the direction).
    expect(kinds(strokes(createTouch(), 3, 40, PET.windowMs / 2))).toEqual(['pet'])
    expect(strokes(createTouch(), 3, 40, PET.windowMs / 2 + 0.5)).toEqual([])
  })
  it('too fast is not a pet (at the speed limit it is not slow)', () => {
    // 3 reversals over 2 intervals; speed = leg px / stepMs. Just under: 599 px/s, at: 600 px/s.
    expect(kinds(strokes(createTouch(), 3, 59.9, 100))).toEqual(['pet'])
    expect(strokes(createTouch(), 3, 60, 100)).not.toContainEqual({ kind: 'pet' })
  })
  it('jitter under the reversal minimum is not stroking', () => {
    expect(strokes(createTouch(), 6, REVERSAL_MIN_PX - 1, 100)).toEqual([])
    expect(kinds(strokes(createTouch(), 3, REVERSAL_MIN_PX, 100))).toEqual(['pet'])
  })
  it('works while held down (slow strokes after leaving the slop early)', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 100, y: 0, t: 0 })
    const out = strokes(m, 3, 40, 100, 10)
    expect(kinds(out)).toContain('pet')
    expect(m.carrying).toBe(false)
  })
  it('one burst gives one outcome, then it can pet again after the cooldown', () => {
    const m = createTouch()
    const first = strokes(m, 8, 40, 100)
    expect(first.filter(o => o.kind === 'pet')).toHaveLength(1)
    const later = strokes(m, 3, 40, 100, 20000)
    expect(kinds(later)).toEqual(['pet'])
  })
})

describe('tickle', () => {
  it('4 reversals fast within 1000 ms', () => {
    // legs of 100 px every 100 ms: 1000 px/s; 4 reversals span 300 ms
    expect(kinds(strokes(createTouch(), 4, 100, 100))).toEqual(['tickle'])
  })
  it('3 fast reversals are not a tickle (nor a pet)', () => {
    expect(strokes(createTouch(), 3, 100, 100)).toEqual([])
  })
  it('at the window edge (1000 ms) tickles; over it does not', () => {
    const edge = TICKLE.windowMs / 3
    expect(kinds(strokes(createTouch(), 4, 400, edge))).toEqual(['tickle'])
    expect(strokes(createTouch(), 4, 400, edge + 0.5)).not.toContainEqual({ kind: 'tickle' })
  })
  it('at the speed edge tickles; just under it does not', () => {
    expect(kinds(strokes(createTouch(), 4, 60, 100))).toEqual(['tickle']) // 600 px/s
    expect(strokes(createTouch(), 4, 59.9, 100)).not.toContainEqual({ kind: 'tickle' })
  })
  it('gives one outcome for one burst', () => {
    expect(strokes(createTouch(), 12, 100, 100).filter(o => o.kind === 'tickle')).toHaveLength(1)
  })
})

describe('poke', () => {
  const pokes = (m: ReturnType<typeof createTouch>, n: number, gap: number, t0 = 0) => {
    const out: TouchOutcome[] = []
    for (let i = 0; i < n; i++) {
      out.push(...m.feed({ type: 'down', x: 0, y: 0, t: t0 + i * gap }))
      out.push(...m.feed({ type: 'up', x: 0, y: 0, t: t0 + i * gap + 10 }))
    }
    return out
  }
  it('4 presses are only taps', () => {
    expect(kinds(pokes(createTouch(), 4, 100))).toEqual(['tap', 'tap', 'tap', 'tap'])
  })
  it('the 5th within 2000 ms makes him dizzy for exactly 3000 ms', () => {
    const out = pokes(createTouch(), 5, POKE.windowMs / 4)
    expect(out).toContainEqual({ kind: 'poke', count: 5 })
    expect(out).toContainEqual({ kind: 'dizzy', ms: 3000 })
    expect(kinds(out).filter(k => k === 'tap')).toHaveLength(4) // the 5th press is not also a click
  })
  it('5 presses spread over 2001 ms are not a burst', () => {
    expect(kinds(pokes(createTouch(), 5, 500.25))).not.toContain('dizzy')
  })
  it('a second burst within 10000 ms is angry for 2000 ms; later is dizzy again', () => {
    const m = createTouch()
    pokes(m, 5, 100) // burst at t=400
    expect(pokes(m, 5, 100, 4000)).toContainEqual({ kind: 'angry', ms: 2000 }) // burst at 4400, 4000 after the first
    const m2 = createTouch()
    pokes(m2, 5, 100)
    expect(pokes(m2, 5, 100, 10401)).toContainEqual({ kind: 'dizzy', ms: 3000 }) // burst at 10801: 10401 after
    const m3 = createTouch()
    pokes(m3, 5, 100)
    expect(pokes(m3, 5, 100, 10000)).toContainEqual({ kind: 'angry', ms: 2000 }) // burst at 10400: exactly 10000 after
  })
  it('presses while dizzy are ignored: one burst, one outcome', () => {
    const m = createTouch()
    const out = pokes(m, 5, 100)
    expect(kinds(out)).not.toContain('angry')
    const during = pokes(m, 12, 100, 1000) // all inside the 3000 ms dizzy
    expect(during).toEqual([])
  })
})

describe('carry', () => {
  it('held over 200 ms then moved over 6 px picks him up; up drops him', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 50, y: 0, t: 0 })
    expect(m.feed({ type: 'move', x: 60, y: 0, t: CARRY.holdMs + 1 })).toEqual([{ kind: 'carryStart', x: 60 }])
    expect(m.carrying).toBe(true)
    expect(m.feed({ type: 'move', x: 90, y: 0, t: 400 })).toEqual([{ kind: 'carryMove', x: 90 }])
    expect(m.feed({ type: 'up', x: 95, y: 0, t: 500 })).toEqual([{ kind: 'drop', x: 95 }])
    expect(m.carrying).toBe(false)
  })
  it('held exactly 200 ms is not yet a carry', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(kinds(m.feed({ type: 'move', x: 30, y: 0, t: CARRY.holdMs }))).not.toContain('carryStart')
    expect(m.carrying).toBe(false)
  })
  it('moving exactly 6 px is not enough; 7 is', () => {
    const a = createTouch()
    a.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(a.feed({ type: 'move', x: CARRY.movePx, y: 0, t: 300 })).toEqual([])
    const b = createTouch()
    b.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(kinds(b.feed({ type: 'move', x: CARRY.movePx + 1, y: 0, t: 300 }))).toEqual(['carryStart'])
  })
  it('a drag that left early (a swipe) never becomes a carry, and is not a tap', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    m.feed({ type: 'move', x: 30, y: 0, t: 100 })
    expect(m.feed({ type: 'move', x: 60, y: 0, t: 400 })).toEqual([])
    expect(m.feed({ type: 'up', x: 60, y: 0, t: 450 })).toEqual([])
  })
  it('a long press without moving is neither tap nor carry', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(m.feed({ type: 'up', x: 0, y: 0, t: 2000 })).toEqual([])
  })
  it('does not pet while carried', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    m.feed({ type: 'move', x: 50, y: 0, t: 300 })
    const out = strokes(m, 6, 40, 100, 400)
    expect(kinds(out).every(k => k === 'carryMove')).toBe(true)
  })
})

describe('cancel and reset', () => {
  it('cancel while pressed gives nothing and no tap follows', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    expect(m.feed({ type: 'cancel', x: 0, y: 0, t: 50 })).toEqual([])
    expect(m.pressed).toBe(false)
    expect(m.feed({ type: 'up', x: 0, y: 0, t: 60 })).toEqual([])
  })
  it('cancel while carried drops him (a ghost never sticks)', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    m.feed({ type: 'move', x: 40, y: 0, t: 300 })
    expect(m.feed({ type: 'cancel', x: 40, y: 0, t: 400 })).toEqual([{ kind: 'drop', x: 40 }])
    expect(m.carrying).toBe(false)
  })
  it('cancel forgets a half-finished stroke', () => {
    const m = createTouch()
    strokes(m, 2, 40, 100)
    m.feed({ type: 'cancel', x: 0, y: 0, t: 300 })
    expect(strokes(m, 2, 40, 100, 400)).toEqual([])
  })
  it('reset ends a carry silently', () => {
    const m = createTouch()
    m.feed({ type: 'down', x: 0, y: 0, t: 0 })
    m.feed({ type: 'move', x: 40, y: 0, t: 300 })
    m.reset()
    expect(m.carrying).toBe(false)
    expect(m.pressed).toBe(false)
  })
})

describe('createActivateGate', () => {
  /** A hand-driven clock: `advance` runs every timer that falls due. */
  function clock() {
    let now = 0
    let next = 1
    const timers = new Map<number, { at: number; fn: () => void }>()
    return {
      timers: {
        set: (fn: () => void, ms: number) => { const id = next++; timers.set(id, { at: now + ms, fn }); return id },
        clear: (id: unknown) => { timers.delete(id as number) },
      },
      advance(ms: number) {
        now += ms
        for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { timers.delete(id); t.fn() }
      },
      get pending() { return timers.size },
    }
  }

  it('opens the panel once the single click has settled, not before', () => {
    const c = clock(); let opened = 0
    const gate = createActivateGate(() => { opened++ }, c.timers)
    gate.click()
    c.advance(ACTIVATE_SETTLE_MS - 1)
    expect(opened).toBe(0)
    c.advance(1)
    expect(opened).toBe(1)
  })

  it('opens the panel once for a short run of clicks', () => {
    const c = clock(); let opened = 0
    const gate = createActivateGate(() => { opened++ }, c.timers)
    for (let i = 0; i < POKE.downs - 1; i++) { gate.click(); c.advance(100) }
    c.advance(ACTIVATE_SETTLE_MS)
    expect(opened).toBe(1)
  })

  it('opens nothing for a poke burst, and the next lone click opens it again', () => {
    const c = clock(); let opened = 0
    const gate = createActivateGate(() => { opened++ }, c.timers)
    for (let i = 0; i < POKE.downs; i++) { gate.click(); c.advance(50) }
    c.advance(ACTIVATE_SETTLE_MS)
    expect(opened).toBe(0)
    gate.click()
    c.advance(ACTIVATE_SETTLE_MS)
    expect(opened).toBe(1)
  })

  it('clicks further apart than the settle time are separate', () => {
    const c = clock(); let opened = 0
    const gate = createActivateGate(() => { opened++ }, c.timers)
    gate.click(); c.advance(ACTIVATE_SETTLE_MS)
    gate.click(); c.advance(ACTIVATE_SETTLE_MS)
    expect(opened).toBe(2)
  })

  it('cancel drops a pending activation', () => {
    const c = clock(); let opened = 0
    const gate = createActivateGate(() => { opened++ }, c.timers)
    gate.click()
    gate.cancel()
    c.advance(ACTIVATE_SETTLE_MS * 2)
    expect(opened).toBe(0)
    expect(c.pending).toBe(0)
  })
})
