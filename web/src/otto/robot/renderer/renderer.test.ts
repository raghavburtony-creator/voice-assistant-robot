// Otto's 3D model and rig (D-42): the shapes are closed and face out, he stands on the floor, the gestures' signs
// still mean what gestures.ts says, the moves settle, and every uniform the renderer sets is one its programs declare.
import { describe, expect, it } from 'vitest'
import { invert, multiply, signedVolume, transformPoint, mat4 } from './mesh'
import { FIGURE, buildOtto } from './model'
import { HOP_S, Motion, REST, hopCurve, solvePose, type PoseInput } from './rig'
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
