import { describe as suite, expect, it } from 'vitest'
import { NO_PROPS, PROPS, PROP_SLOTS, ROBOT_EXPRESSIONS, isPropFor } from '../otto/robot/robot'
import { PROP_LABEL, describe, newlyWorn, randomOutfit, reactionFor, sameOutfit, takeOff, toggleProp, wear, wornNames } from './outfit'

suite('outfit', () => {
  it('has a label for every prop', () => {
    for (const s of PROP_SLOTS) for (const p of PROPS[s]) expect(PROP_LABEL[p]).toBeTruthy()
  })
  it('toggles a prop on and off within its slot', () => {
    const on = toggleProp(NO_PROPS, 'eyes', 'sunglasses')
    expect(on.eyes).toBe('sunglasses')
    expect(toggleProp(on, 'eyes', 'sunglasses').eyes).toBeNull()
    expect(toggleProp(on, 'eyes', 'monocle').eyes).toBe('monocle')
    expect(on).not.toBe(NO_PROPS)
    expect(NO_PROPS.eyes).toBeNull()
  })
  it('wears, takes off and describes', () => {
    const set = wear(wear(NO_PROPS, 'eyes', 'sunglasses'), 'head', 'crown')
    expect(describe(set)).toBe('sunglasses, crown')
    expect(describe(NO_PROPS)).toBe('nothing')
    expect(wornNames(takeOff(set, 'eyes'))).toEqual(['crown'])
  })
  it('reacts with a real face', () => {
    expect(reactionFor('sunglasses')).toBe('smug')
    expect(reactionFor('crown')).toBe('proud')
    expect(reactionFor('scarf')).toBe('happy')
    for (const s of PROP_SLOTS) for (const p of PROPS[s]) expect(ROBOT_EXPRESSIONS).toContain(reactionFor(p))
  })
  it('random outfits are valid and always differ', () => {
    const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length] }
    for (const rand of [Math.random, () => 0.99, () => 0, seq([0.1, 0.5, 0.2, 0.7, 0.9, 0.3])]) {
      for (const from of [NO_PROPS, wear(NO_PROPS, 'eyes', 'roundGlasses')]) {
        const next = randomOutfit(from, rand)
        for (const s of PROP_SLOTS) expect(next[s] === null || isPropFor(s, next[s])).toBe(true)
        expect(sameOutfit(next, from)).toBe(false)
      }
    }
  })
  it('finds the newly worn prop', () => {
    const a = wear(NO_PROPS, 'head', 'crown')
    expect(newlyWorn(NO_PROPS, a)).toBe('crown')
    expect(newlyWorn(a, a)).toBeNull()
    expect(newlyWorn(a, NO_PROPS)).toBeNull()
  })
})
