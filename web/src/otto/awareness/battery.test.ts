import { describe, expect, it, vi } from 'vitest'
import { watchLowBattery } from './battery'

function fakeBattery(level: number, charging = false) {
  const listeners = new Map<string, Set<() => void>>()
  return {
    level, charging,
    addEventListener: (t: string, fn: () => void) => { (listeners.get(t) ?? listeners.set(t, new Set()).get(t)!).add(fn) },
    removeEventListener: (t: string, fn: () => void) => { listeners.get(t)?.delete(fn) },
    fire: (t: string) => listeners.get(t)?.forEach(fn => fn()),
    count: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  }
}
const flush = () => new Promise(r => setTimeout(r, 0))

describe('watchLowBattery', () => {
  it('does nothing where getBattery is missing or fails', async () => {
    const onLow = vi.fn()
    watchLowBattery(onLow, {})()
    watchLowBattery(onLow, { getBattery: () => Promise.reject(new Error('no')) })()
    watchLowBattery(onLow, { getBattery: () => { throw new Error('policy') } })()
    await flush()
    expect(onLow).not.toHaveBeenCalled()
  })

  it('fires once when the level falls below 15 % unplugged, again only after recovering', async () => {
    const b = fakeBattery(0.5), onLow = vi.fn()
    const stop = watchLowBattery(onLow, { getBattery: async () => b })
    await flush()
    b.level = 0.14; b.fire('levelchange'); b.fire('levelchange')
    expect(onLow).toHaveBeenCalledTimes(1)
    b.charging = true; b.fire('chargingchange')
    b.charging = false; b.fire('chargingchange')
    expect(onLow).toHaveBeenCalledTimes(2)
    stop()
  })

  it('calls onRecover when the battery stops being low', async () => {
    const b = fakeBattery(0.1), onLow = vi.fn(), onRecover = vi.fn()
    const stop = watchLowBattery(onLow, { getBattery: async () => b }, onRecover)
    await flush()
    expect(onLow).toHaveBeenCalledTimes(1)
    expect(onRecover).not.toHaveBeenCalled()
    b.charging = true; b.fire('chargingchange')
    expect(onRecover).toHaveBeenCalledTimes(1)
    stop()
  })

  it('is silent while charging, and reports at start when already low', async () => {
    const charging = fakeBattery(0.05, true), onLow = vi.fn()
    watchLowBattery(onLow, { getBattery: async () => charging })
    await flush()
    expect(onLow).not.toHaveBeenCalled()
    const low = fakeBattery(0.1)
    watchLowBattery(onLow, { getBattery: async () => low })
    await flush()
    expect(onLow).toHaveBeenCalledTimes(1)
  })

  it('removes its listeners on stop, even if stopped before the battery resolved', async () => {
    const b = fakeBattery(0.5)
    const stop = watchLowBattery(() => {}, { getBattery: async () => b })
    await flush()
    expect(b.count()).toBe(2)
    stop()
    expect(b.count()).toBe(0)
    const early = fakeBattery(0.5)
    watchLowBattery(() => {}, { getBattery: async () => early })()
    await flush()
    expect(early.count()).toBe(0)
  })
})
