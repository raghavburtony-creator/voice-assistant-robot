import { describe, expect, it } from 'vitest'
import { PLAY_CARDS, PLAY_START, isDone, noticed, observe } from './play'

const express = (topic: string, faceMs?: number) => ({ type: 'express', topic, data: faceMs === undefined ? {} : { faceMs } })

describe('play', () => {
  it('has one card per touch topic', () => {
    expect(PLAY_CARDS.map(c => c.topic)).toEqual(['pet', 'tickle', 'dizzy', 'carry'])
  })
  it('ticks the card of the topic and no other', () => {
    for (const { topic } of PLAY_CARDS) {
      const s = observe(PLAY_START, express(topic))
      expect(PLAY_CARDS.filter(c => isDone(s, c.topic)).map(c => c.topic)).toEqual([topic])
    }
  })
  it('keeps what was ticked and does not double it', () => {
    let s = observe(PLAY_START, express('pet'))
    s = observe(s, express('dizzy', 3000))
    s = observe(s, express('pet'))
    expect(s.done).toEqual(['pet', 'dizzy'])
    expect(s.n).toBe(3)
  })
  it('says how long he is dizzy, from the event', () => {
    expect(noticed(express('dizzy', 3000))?.said).toBe('Dizzy for 3 seconds')
    expect(noticed(express('dizzy', 1000))?.said).toBe('Dizzy for 1 second')
    expect(noticed(express('dizzy'))?.said).toBe('Dizzy for 3 seconds')
    expect(noticed(express('dizzy', Number.NaN))?.ms).toBe(3000)
  })
  it('anger is said but ticks no card', () => {
    const s = observe(PLAY_START, express('angry', 2000))
    expect(s.said).toMatch(/annoyed/)
    expect(s.done).toEqual([])
  })
  it('ignores events that are not touches', () => {
    expect(observe(PLAY_START, { type: 'interact', topic: 'click' })).toBe(PLAY_START)
    expect(observe(PLAY_START, express('curious'))).toBe(PLAY_START)
    expect(observe(PLAY_START, { type: 'success', topic: 'pet' })).toBe(PLAY_START)
  })
  it('a carry stays until something else is said', () => {
    expect(noticed(express('carry', 8000))?.ms).toBe(0)
  })
})
