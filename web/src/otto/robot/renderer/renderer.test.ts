// Otto's 3D model and rig (D-42): the shapes are closed and face out, he stands on the floor, the gestures' signs
// still mean what gestures.ts says, the moves settle, and every uniform the renderer sets is one its programs declare.
import { describe, expect, it } from 'vitest'
import { invert, multiply, signedVolume, transformPoint, mat4 } from './mesh'
import { FIGURE, buildOtto } from './model'
import { HOP_S, Motion, REST, hopCurve, solvePose, type PoseInput } from './rig'
import { createGestureController } from '../gestures'
import { BACKDROP_FRAGMENT, MESH_VERTEX, PROPS_FRAGMENT, meshFragSource } from './shaders'
import rendererSource from './ClayRobot.tsx?raw'

const posed = (over: Partial<PoseInput> = {}) => solvePose({ ...REST, ...over })
const parts = buildOtto()
/** The lowest and highest point of the named parts, scene units, in a pose. */
function spanY(pose: ReturnType<typeof solvePose>, names: (n: string) => boolean): [number, number] {
  let lo = Infinity, hi = -Infinity
  for (const part of parts) {
    if (!names(part.name)) continue
    const m = pose.world[part.node], p = part.mesh.positions
    for (let i = 0; i < p.length; i += 3) {
      const y = transformPoint(m, [p[i], p[i + 1], p[i + 2]])[1]
      lo = Math.min(lo, y); hi = Math.max(hi, y)
    }
  }
  return [lo, hi]
}
const toFigure = (y: number) => (y - FIGURE.ground) / FIGURE.scale

describe('the model', () => {
  it('is made of closed shapes that face outward, small enough for 16-bit indices', () => {
    for (const part of parts) {
      expect(signedVolume(part.mesh), part.name).toBeGreaterThan(0)
      expect(part.mesh.positions.length / 3, part.name).toBeLessThan(65536)
    }
  })

  it('stands on the floor, the top of his head at one figure unit', () => {
    const rest = posed()
    expect(toFigure(spanY(rest, n => n.startsWith('foot'))[0])).toBeCloseTo(0, 1)
    expect(toFigure(spanY(rest, n => n === 'head_shell')[1])).toBeCloseTo(1, 1)
  })
})

describe('the rig', () => {
  it('turns his face to the viewer’s right for +yaw and +turn, up for +pitch', () => {
    const face = (pose: ReturnType<typeof solvePose>) => {
      const m = pose.world.head, o = transformPoint(m, [0, 0.25, 0]), f = transformPoint(m, [0, 0.25, 0.3])
      return [f[0] - o[0], f[1] - o[1]]
    }
    expect(face(posed({ yaw: 0.4 }))[0]).toBeGreaterThan(0)
    expect(face(posed({ turn: 0.4 }))[0]).toBeGreaterThan(0)
    expect(face(posed({ pitch: 0.3 }))[1]).toBeGreaterThan(0)
  })

  it('lifts a waving hand above its shoulder', () => {
    const wave = posed({ armR: { raise: 2.3, swing: 0, ext: 0 } })
    expect(transformPoint(wave.world.handR, [0, 0, 0])[1]).toBeGreaterThan(transformPoint(wave.world.shoulderR, [0, 0, 0])[1])
    const rest = posed()
    expect(transformPoint(rest.world.handR, [0, 0, 0])[1]).toBeLessThan(transformPoint(rest.world.shoulderR, [0, 0, 0])[1])
  })

  it('moves a hand through every raise without stopping dead or jumping', () => {
    // Hard limits once made the wave and the cheer stall at the top of each swing and then jerk: the hand's step for
    // an even step of raise must never collapse or leap.
    const hand = (raise: number) => transformPoint(posed({ armR: { raise, swing: 0, ext: 1 } }).world.handR, [0, -0.03, 0])
    const steps: number[] = []
    let prev = hand(0)
    for (let r = 0.02; r <= 2.6; r += 0.02) {
      const h = hand(r)
      steps.push(Math.hypot(h[0] - prev[0], h[1] - prev[1], h[2] - prev[2]))
      prev = h
    }
    const top = Math.max(...steps)
    for (let i = 1; i < steps.length; i++) {
      expect(Math.abs(steps[i] - steps[i - 1]), 'raise ' + (0.02 * (i + 1)).toFixed(2)).toBeLessThan(0.12 * top)
    }
    // up to the top of a wave's swing the hand keeps moving
    expect(Math.min(...steps.slice(0, Math.round(2.3 / 0.02)))).toBeGreaterThan(0.15 * top)
  })

  it('waves without the hand freezing at the top of a swing', () => {
    const c = createGestureController()
    c.play('welcomeWave', { force: true })
    let prev: number[] | null = null, still = 0, longest = 0
    for (let i = 0; i < 60 * 2.3; i++) {
      const g = c.update(1 / 60)
      const h = transformPoint(posed({ armR: { ...g.handR } }).world.handR, [0, -0.03, 0])
      if (prev && i > 40 && i < 100) {
        const speed = Math.hypot(h[0] - prev[0], h[1] - prev[1], h[2] - prev[2]) * 60
        still = speed < 0.1 ? still + 1 : 0
        longest = Math.max(longest, still)
      }
      prev = h
    }
    expect(longest).toBeLessThanOrEqual(3)
  })

  it('sits him down on the floor, feet forward', () => {
    const sit = posed({ sit: 1 }), rest = posed()
    expect(transformPoint(sit.world.torso, [0, 0, 0])[1]).toBeLessThan(transformPoint(rest.world.torso, [0, 0, 0])[1])
    expect(transformPoint(sit.world.footL, [0, 0, 0])[2]).toBeGreaterThan(transformPoint(rest.world.footL, [0, 0, 0])[2])
    expect(toFigure(spanY(sit, n => n === 'torso')[0])).toBeGreaterThan(-0.03)
  })

  it('hops up and lands back where he started', () => {
    expect(hopCurve(-1, 0.064).y).toBe(0)
    expect(hopCurve(HOP_S * 0.45, 0.064).y).toBeGreaterThan(0.04)
    expect(hopCurve(HOP_S, 0.064)).toEqual({ y: 0, squash: 0, air: 0 })
  })

  it('keeps every joint matrix invertible', () => {
    for (const [name, m] of Object.entries(posed({ squash: 0.1, walk: 1, walkPhase: 1.1, sit: 0.4 }).world)) {
      const id = multiply(mat4(), m, invert(m))
      for (let i = 0; i < 16; i++) expect(id[i], name).toBeCloseTo(i % 5 === 0 ? 1 : 0, 4)
    }
  })
})

describe('the moves', () => {
  const still = { travel: 0, yaw: 0, pitch: 0, roll: 0, still: false }
  it('hops once per tap and settles', () => {
    const m = new Motion()
    expect(m.tap()).toBe(true)
    expect(m.tap()).toBe(false) // not while in the air
    let moving = true, t = 0
    while (moving && t < 3) { moving = m.step(1 / 60, still); t += 1 / 60 }
    expect(moving).toBe(false)
    expect(t).toBeGreaterThan(HOP_S - 0.02)
    expect(m.hopping).toBe(false)
  })

  it('walks while the stage moves him and stops when it stops', () => {
    const m = new Motion()
    for (let i = 0; i < 60; i++) m.step(1 / 60, { ...still, travel: 200 })
    expect(m.walk).toBeGreaterThan(0.9)
    expect(m.walkPhase).toBeGreaterThan(0)
    let moving = true
    for (let i = 0; i < 600 && moving; i++) moving = m.step(1 / 60, still)
    expect(moving).toBe(false)
    expect(m.walk).toBe(0)
  })

  it('keeps him still under reduced motion (D-07)', () => {
    const m = new Motion()
    m.tap()
    expect(m.step(1 / 60, { ...still, travel: 200, yaw: 0.5, still: true })).toBe(false)
    expect([m.walk, m.hop, ...m.antenna]).toEqual([0, -1, 0, 0])
  })
})

describe('the renderer', () => {
  it('sets only uniforms its programs declare', () => {
    const src = rendererSource
    const declared = (glsl: string) => new Set([...glsl.matchAll(/uniform\s+\w+\s+(\w+)/g)].map(m => m[1]))
    const check = (letter: string, glsl: string) => {
      const known = declared(glsl)
      const used = [...src.matchAll(new RegExp(`\\b${letter}\\('(u\\w+)'\\)`, 'g'))].map(m => m[1])
      expect(used.length, letter).toBeGreaterThan(3)
      for (const name of used) expect(known.has(name), `${letter}: ${name}`).toBe(true)
    }
    check('b', BACKDROP_FRAGMENT)
    check('u', MESH_VERTEX + meshFragSource(true))
    check('v', PROPS_FRAGMENT)
  })
})
