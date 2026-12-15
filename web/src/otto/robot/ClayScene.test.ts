// ClayScene drives the Clay Robot's eye glyphs, resting mouth and screen effects through its `control` hook. The robot
// itself (WebGL) is mocked: the test captures the control object and steps its per-frame update directly, in Node.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClayControl } from './renderer/ClayRobot'

let captured: ClayControl | null = null
vi.mock('./renderer/ClayRobot', () => ({
  default: (props: { control: ClayControl }) => { captured = props.control; return null },
}))
// Test faces, so the checks do not depend on the shipped FACES values.
vi.mock('./robot', async importOriginal => {
  const real = await importOriginal<typeof import('./robot')>()
  const faces = {
    ...real.FACES,
    starry: { ...real.FACES.happy, glyphL: 'star', glyphR: 'star', mouth: 'smile' },
    dizzy: { ...real.FACES.happy, glyphL: 'spiral', glyphR: 'spiral', mouth: 'wobble' },
    crying: { ...real.FACES.happy, glyphL: 'tee', glyphR: 'tee', tear: 1, blush: 0.5, sweat: 0.25 },
    curious: { ...real.FACES.happy, roll: 0.12, pitch: 0.1 },
  }
  return { ...real, FACES: faces }
})

async function mount(expression: string, reduced = false): Promise<ClayControl> {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }) })
  const { renderToString } = await import('react-dom/server')
  const { createElement } = await import('react')
  const { default: ClayScene } = await import('./ClayScene')
  captured = null
  renderToString(createElement(ClayScene, { pose: 'idle', expression } as never))
  if (!captured) throw new Error('ClayScene did not hand the robot a control')
  return captured
}
const run = (ctl: ClayControl, seconds: number, dt = 1 / 60) => {
  const fades: number[] = []
  let keepsDrawing = false
  for (let t = 0; t < seconds; t += dt) { keepsDrawing = ctl.update(dt); fades.push(ctl.glyphFade) }
  return { fades, keepsDrawing }
}

describe('ClayScene eye glyphs', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('the robot’s own faces keep the round eye and no effects; sad rests on a flat mouth, as in the drawings', async () => {
    const ctl = await mount('sad')
    run(ctl, 1)
    expect([ctl.glyphL, ctl.glyphR, ctl.glyphFade, ctl.mouthShape]).toEqual([0, 0, 1, 2])
    expect([ctl.blush, ctl.sweat, ctl.tear]).toEqual([0, 0, 0])
  })

  it('switches a glyph by fading out, swapping while hidden, and fading back in (never a morph)', async () => {
    const { glyphId, mouthId } = await import('./robot')
    const ctl = await mount('starry')
    let swappedAt = -1
    let fadeAtSwap = 1
    const dt = 1 / 60
    for (let i = 0; i < 60; i++) {
      ctl.update(dt)
      if (swappedAt < 0 && ctl.glyphL === glyphId('star')) { swappedAt = i; fadeAtSwap = ctl.glyphFade }
    }
    expect(swappedAt).toBeGreaterThanOrEqual(3) // ~0.08 s of fading out first
    expect(swappedAt).toBeLessThan(10)
    expect(fadeAtSwap).toBe(0)
    expect([ctl.glyphL, ctl.glyphR, ctl.glyphFade]).toEqual([glyphId('star'), glyphId('star'), 1])
    expect(ctl.mouthShape).toBe(mouthId('smile'))
    expect(ctl.mouthFade).toBe(1)
  })

  it('swaps at once under reduced motion', async () => {
    const { glyphId } = await import('./robot')
    const ctl = await mount('starry', true)
    ctl.update(1 / 60)
    expect([ctl.glyphL, ctl.glyphFade]).toEqual([glyphId('star'), 1])
  })

  it('runs the effect clock for animated glyphs and keeps drawing; reduced motion freezes it', async () => {
    const moving = await mount('dizzy')
    const a = run(moving, 1)
    expect(moving.fxTime).toBeGreaterThan(0.8)
    expect(a.keepsDrawing).toBe(true)

    const still = await mount('dizzy', true)
    const b = run(still, 1)
    expect(still.fxTime).toBe(0)
    expect(b.keepsDrawing).toBe(false)
  })

  it('snaps the head roll and pitch to the face under reduced motion, and eases them otherwise (D-07)', async () => {
    const still = await mount('curious', true)
    still.update(1 / 60)
    expect(still.roll).toBeCloseTo(-0.12, 6) // ClayScene's roll is the face's, negated for Clay's convention
    expect(still.pitch).toBeCloseTo(-0.1, 6)

    const moving = await mount('curious')
    moving.update(1 / 60)
    expect(Math.abs(moving.roll)).toBeLessThan(0.02)
    expect(Math.abs(moving.pitch)).toBeLessThan(0.02)
  })

  it('eases blush, sweat and tears in from the face, and tears run the effect clock', async () => {
    const ctl = await mount('crying')
    run(ctl, 2)
    expect(ctl.tear).toBeCloseTo(1, 2)
    expect(ctl.blush).toBeCloseTo(0.5, 2)
    expect(ctl.sweat).toBeCloseTo(0.25, 2)
    expect(ctl.fxTime).toBeGreaterThan(1.5)
  })
})

describe('ClayScene props', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  async function mountWorn(worn: unknown, reduced = false): Promise<ClayControl> {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }) })
    const { renderToString } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { default: ClayScene } = await import('./ClayScene')
    captured = null
    renderToString(createElement(ClayScene, { pose: 'idle', expression: 'happy', worn } as never))
    if (!captured) throw new Error('ClayScene did not hand the robot a control')
    return captured
  }

  it('wears nothing by default: every slot id 0 and pop 0, so the robot keeps its own program', async () => {
    const ctl = await mountWorn(undefined)
    run(ctl, 1)
    expect([ctl.propEyes, ctl.propHead, ctl.propNeck]).toEqual([0, 0, 0])
    expect(ctl.propPop).toEqual({ eyes: 0, head: 0, neck: 0 })
  })

  it('shows what he has on from the first frame, in its slots, and then lets the robot rest', async () => {
    const { propId } = await import('./robot')
    const ctl = await mountWorn({ eyes: 'skiGoggles', head: 'crown', neck: 'scarf' })
    expect([ctl.propEyes, ctl.propHead, ctl.propNeck]).toEqual([propId('eyes', 'skiGoggles'), propId('head', 'crown'), propId('neck', 'scarf')])
    expect(ctl.propPop).toEqual({ eyes: 1, head: 1, neck: 1 })
    const { keepsDrawing } = run(ctl, 3)
    expect(keepsDrawing).toBe(false)
    expect(ctl.propPop).toEqual({ eyes: 1, head: 1, neck: 1 })
  })

  it('wears the same under reduced motion (D-07)', async () => {
    const { propId } = await import('./robot')
    const ctl = await mountWorn({ eyes: null, head: 'halo', neck: null }, true)
    ctl.update(1 / 60)
    expect([ctl.propEyes, ctl.propHead, ctl.propNeck]).toEqual([0, propId('head', 'halo'), 0])
    expect(ctl.propPop).toEqual({ eyes: 0, head: 1, neck: 0 })
  })

  async function mountSitting(sitting: boolean, reduced = false): Promise<ClayControl> {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }) })
    const { renderToString } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { default: ClayScene } = await import('./ClayScene')
    captured = null
    renderToString(createElement(ClayScene, { pose: 'idle', expression: 'happy', sitting } as never))
    if (!captured) throw new Error('ClayScene did not hand the robot a control')
    return captured
  }

  it('stands by default and eases down when sitting, keeping the robot drawing on the way', async () => {
    expect((await mountSitting(false)).sit ?? 0).toBe(0)
    const ctl = await mountSitting(true)
    expect(ctl.update(1 / 60)).toBe(true)
    expect(ctl.sit).toBeGreaterThan(0)
    expect(ctl.sit).toBeLessThan(0.2)
    run(ctl, 4)
    expect(ctl.sit).toBe(1)
  })

  it('sits at once under reduced motion (D-07)', async () => {
    const ctl = await mountSitting(true, true)
    ctl.update(1 / 60)
    expect(ctl.sit).toBe(1)
  })
})
