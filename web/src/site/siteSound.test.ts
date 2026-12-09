import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { disposeSound, playSite, savedSoundOn, setFootsteps, setSoundOn, setVolume, step, VOLUME_KEY } from './siteSound'

class P { value = 0; setValueAtTime() {} exponentialRampToValueAtTime() {} setTargetAtTime() {} }
class N { connect() {} disconnect() {} }
class Osc extends N { type = ''; frequency = new P(); onended: (() => void) | null = null; start() {} stop() {} }
class Gain extends N { gain = new P() }
class Ctx {
  static all: Ctx[] = []
  state = 'running'; currentTime = 1; destination = new N(); oscs: Osc[] = []; closed = false
  constructor() { Ctx.all.push(this) }
  createOscillator() { const o = new Osc(); this.oscs.push(o); return o }
  createGain() { return new Gain() }
  createDynamicsCompressor() { return Object.assign(new N(), { threshold: new P(), ratio: new P() }) }
  resume() { return Promise.resolve() }
  close() { this.closed = true; return Promise.resolve() }
}
let store: Record<string, string> = {}
const fakeStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v } }
const nodes = () => Ctx.all.reduce((n, c) => n + c.oscs.length, 0)

beforeEach(() => { Ctx.all = []; vi.useFakeTimers(); vi.stubGlobal('AudioContext', Ctx); store = {}; vi.stubGlobal('localStorage', fakeStorage) })
afterEach(() => { disposeSound(); setFootsteps(false); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('siteSound', () => {
  it('plays nothing, and makes no context, before setSoundOn(true)', () => {
    playSite('tick'); step()
    expect(Ctx.all).toHaveLength(0)
  })

  it('schedules nodes on one shared context when on', () => {
    setSoundOn(true)
    expect(Ctx.all).toHaveLength(0) // lazy
    playSite('faceChange')
    playSite('boot')
    expect(Ctx.all).toHaveLength(1)
    expect(nodes()).toBe(5)
  })

  it('drops a burst instead of queueing it', () => {
    setSoundOn(true)
    for (let i = 0; i < 10; i++) playSite('tick')
    expect(nodes()).toBe(1)
    vi.advanceTimersByTime(41)
    playSite('tick')
    expect(nodes()).toBe(2)
  })

  it('needs both sound and footsteps for step()', () => {
    setSoundOn(true); step()
    expect(nodes()).toBe(0)
    setFootsteps(true); step()
    expect(nodes()).toBe(1)
    step() // inside the cadence gap
    expect(nodes()).toBe(1)
    setSoundOn(false); vi.advanceTimersByTime(1000); step()
    expect(nodes()).toBe(1)
  })

  it('closes the context on dispose', () => {
    setSoundOn(true); playSite('tick')
    disposeSound()
    expect(Ctx.all[0].closed).toBe(true)
  })

  it('does not throw when localStorage fails, and remembers volume when it works', () => {
    setVolume(0.3)
    expect(store[VOLUME_KEY]).toBe('0.3')
    const deny = () => { throw new Error('denied') }
    vi.stubGlobal('localStorage', { getItem: deny, setItem: deny })
    expect(() => { setVolume(0.5); setSoundOn(true) }).not.toThrow()
    expect(savedSoundOn()).toBe(false)
  })
})
