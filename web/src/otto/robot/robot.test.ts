import { describe, expect, it } from 'vitest'
import { EYE_GLYPHS, FACES, FACE_MOOD, MOUTH_SHAPES, ROBOT_EXPRESSIONS, STATUS_FACES } from './robot'

describe('FACES', () => {
  it('has an entry for every expression and no extras', () => {
    expect(Object.keys(FACES).sort()).toEqual([...ROBOT_EXPRESSIONS].sort())
  })
  it('lists each expression once', () => {
    expect(new Set(ROBOT_EXPRESSIONS).size).toBe(ROBOT_EXPRESSIONS.length)
  })
  it('uses only known glyphs and mouths', () => {
    for (const [name, f] of Object.entries(FACES)) {
      expect(EYE_GLYPHS, `${name} glyphL`).toContain(f.glyphL)
      expect(EYE_GLYPHS, `${name} glyphR`).toContain(f.glyphR)
      expect(MOUTH_SHAPES, `${name} mouth`).toContain(f.mouth)
    }
  })
  it('keeps every number in a sane range', () => {
    for (const [name, f] of Object.entries(FACES)) {
      const w = (ok: boolean) => expect(ok, name).toBe(true)
      w(f.open >= 0 && f.open <= 1.3)
      for (const v of [f.joy, f.blush, f.sweat, f.tear]) w(v >= 0 && v <= 1)
      w(f.glow >= 0 && f.glow <= 1.2)
      w(f.blink > 0)
      w(f.color === null || /^#[0-9a-f]{6}$/i.test(f.color))
    }
  })
  it('gives no two faces the same shape', () => {
    const seen = new Map<string, string>()
    for (const [name, f] of Object.entries(FACES)) {
      const key = JSON.stringify(f)
      expect(seen.get(key), `${name} duplicates ${seen.get(key)}`).toBeUndefined()
      seen.set(key, name)
    }
  })
})

describe('FACE_MOOD', () => {
  const moodFaces = ROBOT_EXPRESSIONS.filter((e) => !STATUS_FACES.includes(e))
  it('covers exactly the non-status faces', () => {
    expect(Object.keys(FACE_MOOD).sort()).toEqual([...moodFaces].sort())
  })
  it('keeps coordinates on the plane and spread apart', () => {
    const pts = Object.entries(FACE_MOOD) as [string, { valence: number; energy: number }][]
    for (const [name, m] of pts) {
      expect(Math.abs(m.valence), name).toBeLessThanOrEqual(1)
      expect(Math.abs(m.energy), name).toBeLessThanOrEqual(1)
    }
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i][1].valence - pts[j][1].valence, pts[i][1].energy - pts[j][1].energy)
        expect(d, `${pts[i][0]} vs ${pts[j][0]}`).toBeGreaterThanOrEqual(0.18)
      }
    }
  })
  it('lists only real expressions as status faces', () => {
    for (const s of STATUS_FACES) expect(ROBOT_EXPRESSIONS).toContain(s)
  })
})
