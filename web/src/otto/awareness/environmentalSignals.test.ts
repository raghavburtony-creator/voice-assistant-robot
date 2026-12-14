import { afterEach, describe, expect, it, vi } from 'vitest'
import { isFastScroll, watchFastScroll, watchPrefersDark } from './environmentalSignals'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('isFastScroll', () => {
  it('compares speed, either direction', () => {
    expect(isFastScroll(300, 100, 2500)).toBe(true)
    expect(isFastScroll(-300, 100, 2500)).toBe(true)
    expect(isFastScroll(100, 100, 2500)).toBe(false)
    expect(isFastScroll(500, 0, 2500)).toBe(false)
  })
})

describe('watchPrefersDark', () => {
  it('reports now and on change, and removes its listener', () => {
    let listener: (() => void) | undefined
    const query = {
      matches: true,
      addEventListener: vi.fn((_: string, l: () => void) => { listener = l }),
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('window', { matchMedia: vi.fn(() => query) })
    const seen: boolean[] = []
    const stop = watchPrefersDark(d => seen.push(d))
    query.matches = false
    listener?.()
    expect(seen).toEqual([true, false])
    stop()
    expect(query.removeEventListener).toHaveBeenCalledWith('change', listener)
  })
  it('does nothing without matchMedia', () => {
    vi.stubGlobal('window', {})
    expect(() => watchPrefersDark(() => {})()).not.toThrow()
  })
})

describe('watchFastScroll', () => {
  it('turns on for a fast scroll, off after settling, and cleans up', () => {
    vi.useFakeTimers()
    const handlers: Record<string, () => void> = {}
    const win = {
      scrollY: 0,
      addEventListener: vi.fn((t: string, h: () => void) => { handlers[t] = h }),
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('window', win)
    const seen: boolean[] = []
    const stop = watchFastScroll(f => seen.push(f), { pxPerSecond: 1000, sampleMs: 50, settleMs: 500 })
    vi.advanceTimersByTime(100)
    win.scrollY = 500 // 500px in 100ms
    handlers.scroll()
    expect(seen).toEqual([true])
    vi.advanceTimersByTime(600)
    expect(seen).toEqual([true, false])
    stop()
    expect(win.removeEventListener).toHaveBeenCalledWith('scroll', handlers.scroll)
  })
  it('ignores slow scrolling', () => {
    vi.useFakeTimers()
    const handlers: Record<string, () => void> = {}
    const win = { scrollY: 0, addEventListener: (t: string, h: () => void) => { handlers[t] = h }, removeEventListener: vi.fn() }
    vi.stubGlobal('window', win)
    const seen: boolean[] = []
    watchFastScroll(f => seen.push(f), { pxPerSecond: 1000, sampleMs: 50 })
    vi.advanceTimersByTime(100)
    win.scrollY = 20
    handlers.scroll()
    expect(seen).toEqual([])
  })
})
