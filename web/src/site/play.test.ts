import { describe, expect, it } from 'vitest'
import { PLAY_BACK, PLAY_CARDS, PLAY_IDLE, PLAY_START, isDone, noticed, observe, type Decision } from './play'

const express = (topic: string, faceMs?: number) => ({ type: 'express', topic, data: faceMs === undefined ? {} : { faceMs } })
const kept = (faceMs?: number): Decision => ({ size: 'small', face: 'dizzy', faceMs })

describe('play', () => {
  it('has one card per touch topic', () => {
    expect(PLAY_CARDS.map(c => c.topic)).toEqual(['pet', 'tickle', 'dizzy', 'carry'])
  })
  it('ticks the card of the topic and no other (the carry card on the drop)', () => {
    for (const { topic } of PLAY_CARDS) {
      const s = observe(PLAY_START, express(topic === 'carry' ? 'drop' : topic), kept())
      expect(PLAY_CARDS.filter(c => isDone(s, c.topic)).map(c => c.topic)).toEqual([topic])
    }
  })
  it('picking him up says so but ticks nothing; putting him down ticks and then goes quiet', () => {
    const up = observe(PLAY_START, express('carry'), kept())
    expect(up.said).toMatch(/carried/)
    expect(up.done).toEqual([])
    expect(up.ms).toBe(0)
    const down = observe(up, express('drop'), kept())
    expect(down.said).toBe('He is back on the ground.')
    expect(down.done).toEqual(['carry'])
    expect(down.ms).toBeGreaterThan(0)
    expect(down.then).toBe(PLAY_IDLE)
  })
  it('keeps what was ticked and does not double it', () => {
    let s = observe(PLAY_START, express('pet'), kept())
    s = observe(s, express('dizzy', 3000), kept(3000))
    s = observe(s, express('pet'), kept())
    expect(s.done).toEqual(['pet', 'dizzy'])
    expect(s.n).toBe(3)
    expect(s.then).toBe(PLAY_BACK)
  })
  it('says how long he is dizzy, from his decision first, then the event', () => {
    expect(noticed(express('dizzy', 3000))?.said).toBe('Dizzy for 3 seconds')
    expect(noticed(express('dizzy', 1000))?.said).toBe('Dizzy for 1 second')
    expect(noticed(express('dizzy'))?.said).toBe('Dizzy for 3 seconds')
    expect(noticed(express('dizzy', Number.NaN))?.ms).toBe(3000)
    expect(noticed(express('dizzy', 3000), kept(2000))?.said).toBe('Dizzy for 2 seconds')
  })
  it('anger is said but ticks no card', () => {
    const s = observe(PLAY_START, express('angry', 2000), kept(2000))
    expect(s.said).toMatch(/annoyed/)
    expect(s.done).toEqual([])
  })
  it('claims nothing he did not do: no decision, size none, or no face kept', () => {
    expect(observe(PLAY_START, express('pet'))).toBe(PLAY_START)
    expect(observe(PLAY_START, express('pet'), { size: 'none' })).toBe(PLAY_START)
    expect(observe(PLAY_START, express('pet'), { size: 'none', face: 'shy' })).toBe(PLAY_START)
    expect(observe(PLAY_START, express('dizzy', 3000), { size: 'small' })).toBe(PLAY_START)
    expect(observe(PLAY_START, express('drop'), { size: 'small' })).toBe(PLAY_START)
  })
  it('ignores events that are not touches', () => {
    expect(observe(PLAY_START, { type: 'interact', topic: 'click' }, kept())).toBe(PLAY_START)
    expect(observe(PLAY_START, express('curious'), kept())).toBe(PLAY_START)
    expect(observe(PLAY_START, { type: 'success', topic: 'pet' }, kept())).toBe(PLAY_START)
  })
})
