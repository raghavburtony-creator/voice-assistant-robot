import { describe, expect, it } from 'vitest'
import { boredDelayMs, isAudiblePlayback, taskFace } from './ambient'

const PLAYING = { paused: false, muted: false, volume: 1, hasSrcObject: false }

describe('isAudiblePlayback', () => {
  it('counts a playing, unmuted element with volume', () => expect(isAudiblePlayback(PLAYING)).toBe(true))
  it('ignores paused, muted, silent and MediaStream (camera preview) elements', () => {
    expect(isAudiblePlayback({ ...PLAYING, paused: true })).toBe(false)
    expect(isAudiblePlayback({ ...PLAYING, muted: true })).toBe(false)
    expect(isAudiblePlayback({ ...PLAYING, volume: 0 })).toBe(false)
    expect(isAudiblePlayback({ ...PLAYING, volume: NaN })).toBe(false)
    expect(isAudiblePlayback({ ...PLAYING, hasSrcObject: true })).toBe(false)
  })
})

describe('boredDelayMs', () => {
  it('is half way to sleep, never under a second', () => {
    expect(boredDelayMs(20_000, 120_000)).toBe(50_000)
    expect(boredDelayMs(20_000, 20_500)).toBe(1000)
    expect(boredDelayMs(NaN, 1)).toBe(1000)
  })
})

describe('taskFace', () => {
  it('searches, then is focused and thinking after thinkingAfterMs', () => {
    expect(taskFace(3999, 4000)).toEqual({ face: 'searching', thinking: false })
    expect(taskFace(4000, 4000)).toEqual({ face: 'focused', thinking: true })
  })
})
