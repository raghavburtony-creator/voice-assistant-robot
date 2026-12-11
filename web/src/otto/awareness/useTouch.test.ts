// @vitest-environment happy-dom
import { act, createElement, createRef, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OttoEvent } from './events'
import { touchEvent, useTouch } from './useTouch'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null })

function setup(enabled = true) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const ref = createRef<HTMLElement>() as RefObject<HTMLElement | null>
  ;(ref as { current: HTMLElement | null }).current = el
  const events: OttoEvent[] = []
  const stage = { carry: vi.fn(), drop: vi.fn(async () => true) }
  const captured = new Set<number>()
  el.setPointerCapture = (id: number) => { captured.add(id) }
  el.releasePointerCapture = (id: number) => { captured.delete(id) }
  el.hasPointerCapture = (id: number) => captured.has(id)
  const add = vi.spyOn(el, 'addEventListener')
  const remove = vi.spyOn(el, 'removeEventListener')
  function Harness() { useTouch({ robot: ref, enabled, stage, handle: e => events.push(e) }); return null }
  host = document.createElement('div')
  root = createRoot(host)
  act(() => root?.render(createElement(Harness)))
  const fire = (type: string, x: number, t0: number) => {
    let t = t0
    const e = new Event(type) as Event & Record<string, unknown>
    t += 1000
    Object.assign(e, { clientX: x, clientY: 0, pointerId: 1 })
    Object.defineProperty(e, 'timeStamp', { value: t })
    act(() => { el.dispatchEvent(e) })
  }
  return { el, events, stage, captured, add, remove, fire }
}

describe('touchEvent', () => {
  it('maps outcomes to express events with a text counterpart', () => {
    expect(touchEvent({ kind: 'pet' })).toMatchObject({ type: 'express', message: 'Otto enjoys being stroked', data: { expression: 'shy', gesture: 'leanInto', faceMs: 2500 } })
    expect(touchEvent({ kind: 'tickle' })).toMatchObject({ message: 'Otto giggles', data: { expression: 'giggle', gesture: 'wiggle', faceMs: 2000 } })
    expect(touchEvent({ kind: 'dizzy', ms: 3000 })).toMatchObject({ message: 'Otto is dizzy', data: { expression: 'dizzy', gesture: 'wobble', faceMs: 3000 } })
    expect(touchEvent({ kind: 'angry', ms: 2000 })).toMatchObject({ message: 'Otto is annoyed', data: { expression: 'angry', faceMs: 2000 } })
    expect(touchEvent({ kind: 'carryStart', x: 1 })).toMatchObject({ message: 'Otto is being carried', data: { expression: 'scared', gesture: 'dangle', faceMs: 8000 } })
    expect(touchEvent({ kind: 'tap' })).toEqual({ type: 'interact', importance: 'normal', topic: 'click' })
    expect(touchEvent({ kind: 'drop', x: 1 })).toMatchObject({ message: 'Otto is put down', data: { expression: 'happy', faceMs: 1200 } })
  })
})

describe('useTouch', () => {
  it('a tap sends the click interaction', () => {
    const s = setup()
    s.fire('pointerdown', 10, 0)
    s.fire('pointerup', 10, 50)
    expect(s.events).toEqual([{ type: 'interact', importance: 'normal', topic: 'click' }])
  })

  it('carry moves the stage and drops on release, and releases pointer capture', () => {
    const s = setup()
    s.fire('pointerdown', 10, 0)
    // Not captured by a plain press (it would retarget the click that opens the panel); only once a carry starts.
    expect(s.captured.size).toBe(0)
    s.fire('pointermove', 40, 300)
    expect(s.captured.size).toBe(1)
    s.fire('pointermove', 80, 400)
    expect(s.stage.carry).toHaveBeenNthCalledWith(1, 40)
    expect(s.stage.carry).toHaveBeenNthCalledWith(2, 80)
    expect(s.events.map(e => e.topic)).toEqual(['carry'])
    s.fire('pointerup', 80, 500)
    expect(s.events.map(e => e.topic)).toEqual(['carry', 'drop'])
    expect(s.stage.drop).toHaveBeenCalledTimes(1)
    expect(s.captured.size).toBe(0)
  })

  it('a cancelled pointer drops him and releases capture', () => {
    const s = setup()
    s.fire('pointerdown', 10, 0)
    s.fire('pointermove', 40, 300)
    s.fire('pointercancel', 40, 400)
    expect(s.stage.drop).toHaveBeenCalledTimes(1)
    expect(s.captured.size).toBe(0)
  })

  it('unmount while carrying puts him down, releases capture and removes every listener', () => {
    const s = setup()
    s.fire('pointerdown', 10, 0)
    s.fire('pointermove', 40, 300)
    act(() => root?.unmount())
    root = null
    expect(s.stage.drop).toHaveBeenCalledTimes(1)
    expect(s.captured.size).toBe(0)
    const added = s.add.mock.calls.map(c => c[0]).sort()
    const removed = s.remove.mock.calls.map(c => c[0]).sort()
    expect(added.length).toBeGreaterThan(0)
    expect(removed).toEqual(added)
  })

  it('does nothing when disabled', () => {
    const s = setup(false)
    expect(s.add).not.toHaveBeenCalled()
  })
})
