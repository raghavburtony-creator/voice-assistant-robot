// What Otto wears: the pop-out / swap / pop-in rules (props.ts, core), and how the robot's shader picks the variant
// that draws them (clay-robot.tsx), so wearing nothing stays the robot's own, cheapest program.
import { describe, expect, it } from 'vitest'
import { NO_PROPS, PROPS, PROP_SLOTS, propId, type PropSet } from './robot'
import { PROP_IN_S, PROP_OUT_S, PROP_OVERSHOOT, createPropEase, popIn, stepProps, type PropEase } from './props'
import { PROPS_PATCHES, fragSource, shaderVariant, type ClayControl } from '../../components/originkit/ui/clay-robot'

const DT = 1 / 60
const wear = (over: Partial<PropSet>): PropSet => ({ ...NO_PROPS, ...over })
/** Steps `frames` frames, recording the head slot each frame. */
function run(ease: PropEase, worn: PropSet, frames: number, still = false) {
  const log: { id: number; pop: number; moving: boolean }[] = []
  for (let i = 0; i < frames; i++) {
    const moving = stepProps(ease, worn, DT, still)
    log.push({ id: ease.head.id, pop: ease.head.pop, moving })
  }
  return log
}

describe('popIn', () => {
  it('runs 0 to 1 with a small overshoot and lands exactly on 1', () => {
    expect(popIn(0)).toBe(0)
    expect(popIn(1)).toBe(1)
    expect(popIn(2)).toBe(1)
    let peak = 0
    for (let u = 0; u <= 1; u += 0.001) peak = Math.max(peak, popIn(u))
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeCloseTo(1 + PROP_OVERSHOOT, 2)
  })
})

describe('what Otto wears, slot by slot', () => {
  it('starts with what he has on at full size, and nothing at id 0', () => {
    const ease = createPropEase(wear({ eyes: 'sunglasses', neck: 'scarf' }))
    expect([ease.eyes.id, ease.eyes.pop]).toEqual([propId('eyes', 'sunglasses'), 1])
    expect([ease.head.id, ease.head.pop]).toEqual([0, 0])
    expect([ease.neck.id, ease.neck.pop]).toEqual([propId('neck', 'scarf'), 1])
    expect(stepProps(ease, wear({ eyes: 'sunglasses', neck: 'scarf' }), DT, false)).toBe(false) // already at rest
  })

  it('pops a prop onto an empty slot: in over PROP_IN_S, a little past full size, then exactly 1 at rest', () => {
    const ease = createPropEase()
    const log = run(ease, wear({ head: 'crown' }), 30)
    expect(log[0].id).toBe(propId('head', 'crown')) // nothing to pop out first
    expect(Math.max(...log.map(f => f.pop))).toBeGreaterThan(1)
    const settled = log.findIndex(f => !f.moving)
    expect(settled * DT).toBeGreaterThanOrEqual(PROP_IN_S - DT)
    expect(settled * DT).toBeLessThan(PROP_IN_S + 3 * DT)
    expect(log[29]).toEqual({ id: propId('head', 'crown'), pop: 1, moving: false })
  })

  it('swaps a prop by popping it out, changing it while hidden, and popping the new one in (never a morph)', () => {
    const ease = createPropEase(wear({ head: 'crown' }))
    const log = run(ease, wear({ head: 'topHat' }), 40)
    const swap = log.findIndex(f => f.id === propId('head', 'topHat'))
    // The old prop shrinks for ~PROP_OUT_S first, and the swap happens only at pop 0.
    expect(swap * DT).toBeGreaterThanOrEqual(PROP_OUT_S - 2 * DT)
    expect(swap * DT).toBeLessThan(PROP_OUT_S + 2 * DT)
    expect(log[swap].pop).toBe(0)
    for (let i = 0; i < swap; i++) {
      expect(log[i].id).toBe(propId('head', 'crown'))
      if (i > 0) expect(log[i].pop).toBeLessThan(log[i - 1].pop)
    }
    expect(log[39]).toEqual({ id: propId('head', 'topHat'), pop: 1, moving: false })
  })

  it('takes a prop off by popping it out to exactly 0 and id 0, then rests', () => {
    const ease = createPropEase(wear({ head: 'halo' }))
    const log = run(ease, NO_PROPS, 20)
    expect(log[19]).toEqual({ id: 0, pop: 0, moving: false })
    const gone = log.findIndex(f => f.id === 0)
    expect(log[gone].pop).toBe(0) // snapped, not a tiny leftover that keeps the props program in use
    expect(gone * DT).toBeLessThan(PROP_OUT_S + 2 * DT)
  })

  it('changes at once under reduced motion: no pop, no overshoot (D-07)', () => {
    const ease = createPropEase(wear({ head: 'crown' }))
    const on = run(ease, wear({ head: 'beanie' }), 1, true)
    expect(on[0]).toEqual({ id: propId('head', 'beanie'), pop: 1, moving: true })
    expect(run(ease, wear({ head: 'beanie' }), 1, true)[0].moving).toBe(false)
    const off = run(ease, NO_PROPS, 1, true)
    expect(off[0]).toEqual({ id: 0, pop: 0, moving: true })
    const fresh = createPropEase()
    expect(Math.max(...run(fresh, wear({ head: 'halo' }), 30, true).map(f => f.pop))).toBe(1)
  })

  it('pops the slots independently, so a hat change leaves the glasses alone', () => {
    const ease = createPropEase(wear({ eyes: 'monocle', head: 'crown' }))
    for (let i = 0; i < 30; i++) {
      stepProps(ease, wear({ eyes: 'monocle', head: 'chefHat' }), DT, false)
      expect([ease.eyes.id, ease.eyes.pop]).toEqual([propId('eyes', 'monocle'), 1])
    }
  })

  it('brings back a prop asked for again while it is popping out, without swapping', () => {
    const ease = createPropEase(wear({ head: 'crown' }))
    run(ease, wear({ head: 'topHat' }), 2)
    expect(ease.head.pop).toBeLessThan(1)
    const log = run(ease, wear({ head: 'crown' }), 30)
    expect(log.every(f => f.id === propId('head', 'crown'))).toBe(true)
    expect(log[29]).toEqual({ id: propId('head', 'crown'), pop: 1, moving: false })
  })

  it('keeps every id and pop in range whatever is asked, frame to frame', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const pick = <T,>(xs: readonly T[]): T | null => (rnd() < 0.25 ? null : xs[Math.floor(rnd() * xs.length)])
    const ease = createPropEase()
    let worn: PropSet = NO_PROPS
    for (let i = 0; i < 3000; i++) {
      if (rnd() < 0.08) worn = { eyes: pick(PROPS.eyes), head: pick(PROPS.head), neck: pick(PROPS.neck) }
      stepProps(ease, worn, DT * (0.5 + rnd()), rnd() < 0.1)
      for (const slot of PROP_SLOTS) {
        const s = ease[slot]
        expect(Number.isInteger(s.id) && s.id >= 0 && s.id <= PROPS[slot].length).toBe(true)
        expect(s.pop).toBeGreaterThanOrEqual(0)
        expect(s.pop).toBeLessThanOrEqual(1 + PROP_OVERSHOOT + 0.01)
        if (s.id === 0) expect(s.pop).toBe(0)
      }
    }
  })
})

/** The shader as the driver sees it for given defines: keeps the lines whose #if OTTO_* blocks are on. */
function preprocess(src: string): string {
  const defs: Record<string, number> = {}
  const out: string[] = []
  const stack: { on: boolean }[] = []
  for (const line of src.split('\n')) {
    const t = line.trim()
    const def = /^#define (OTTO_\w+) (\d)/.exec(t)
    if (def) { defs[def[1]] = Number(def[2]); continue }
    const cond = /^#if (OTTO_\w+)/.exec(t)
    if (cond) { stack.push({ on: !!defs[cond[1]] }); continue }
    if (/^#else/.test(t) && stack.length) { stack[stack.length - 1].on = !stack[stack.length - 1].on; continue }
    if (/^#endif/.test(t) && stack.length) { stack.pop(); continue }
    if (stack.every(s => s.on)) out.push(line)
  }
  return out.join('\n')
}

describe('the shader variant that draws what he wears', () => {
  const ctl = (over: Partial<ClayControl>): ClayControl => ({
    glyphL: 0, glyphR: 0, glyphFade: 1, mouthShape: 0, mouthFade: 1, blush: 0, sweat: 0, tear: 0,
    propEyes: 0, propHead: 0, propNeck: 0, ...over,
  }) as ClayControl

  it('draws nothing worn with the robot’s own program, and any prop (popping or not) with the props one', () => {
    expect(shaderVariant(null)).toBe(0)
    expect(shaderVariant(ctl({}))).toBe(0)
    expect(shaderVariant(ctl({ propPop: { eyes: 0, head: 0, neck: 0 } }))).toBe(0)
    expect(shaderVariant(ctl({ glyphL: 2 }))).toBe(1)
    expect(shaderVariant(ctl({ propHead: 4 }))).toBe(2)
    expect(shaderVariant(ctl({ propNeck: 1, propPop: { eyes: 0, head: 0, neck: 0 } }))).toBe(2)
    expect(shaderVariant(ctl({ propEyes: 6, glyphL: 3 }))).toBe(2) // the props variant carries the faces code too
  })

  it('compiles no props code into the default or faces variants', () => {
    for (const faces of [false, true]) {
      const src = preprocess(fragSource(faces))
      expect(src).not.toMatch(/uProp|uPop|propsHead|neckProp|propOverlay|propPaint/)
      expect(src).toContain('vec2 head(vec3 p, bool fine)')
    }
    expect(fragSource(false)).toBe(fragSource(false, false))
    const dressed = preprocess(fragSource(true, true))
    expect(dressed).toMatch(/propsMarch\(ro, rd/)
    expect(dressed).toMatch(/glyphSD/) // with the faces code
  })

  it('keeps props out of the robot’s own field, so its shadows, occlusion and normals cost what they did', () => {
    const body = (src: string, name: string) => { const i = src.indexOf(name); return src.slice(i, src.indexOf('\n}\n', i)) }
    const plain = preprocess(fragSource(true)), dressed = preprocess(fragSource(true, true))
    for (const fn of ['vec2 head(vec3 p, bool fine)', 'vec2 sceneD(vec3 ps, bool fine)', 'float softShadow(', 'float calcAO(']) {
      expect(body(dressed, fn), fn).toBe(body(plain, fn))
    }
    // The props field is compiled into the march and the normal's loop only.
    expect(dressed.match(/propsD\(/g)?.length).toBe(3) // its definition and those two calls
  })

  it('draws every prop the kit lists', () => {
    const dressed = preprocess(fragSource(true, true))
    for (const slot of PROP_SLOTS) for (const name of PROPS[slot]) expect(dressed, `${slot} ${name}`).toContain(`// ${name}`)
  })

  it('splices the props code in at anchors that each occur once, every piece marked as Otto’s (D-10)', () => {
    for (const faces of [false, true]) {
      const plain = fragSource(faces)
      const dressed = fragSource(faces, true)
      for (const [anchor, text] of PROPS_PATCHES) {
        expect(plain.split(anchor).length - 1, anchor).toBe(1)
        expect(dressed).toContain(text)
        expect(text, anchor).toMatch(/Otto/)
      }
    }
  })
})
