// Otto being touched: attaches pointer listeners to the robot, runs them through the touch machine (touch.ts) and turns what it
// finds into `express` events on the usual reaction path (reactions.ts), with a text counterpart for screen readers (D-06). Carrying
// also moves him on the stage. All of it is local; nothing reaches the model. Faces and words are kept under reduced motion and
// while asleep (the reactor damps motion elsewhere, D-07).

import { useEffect, useRef, type RefObject } from 'react'
import type { StageController } from '../movement/stage'
import type { OttoEvent } from './events'
import { createTouch, type TouchOutcome } from './touch'

/** The part of the stage a carry needs (StageController has these). */
type CarryStage = Pick<StageController, 'carry' | 'drop'>

type Options = {
  robot: RefObject<HTMLElement | null>
  enabled: boolean
  stage: CarryStage
  handle: (event: OttoEvent) => void
}

const express = (topic: string, message: string, data: Record<string, unknown>): OttoEvent =>
  ({ type: 'express', importance: 'normal', topic, message, data })

/** What an outcome shows: the express event, or null for ones that show nothing by themselves. */
export function touchEvent(outcome: TouchOutcome): OttoEvent | null {
  switch (outcome.kind) {
    case 'tap': return { type: 'interact', importance: 'normal', topic: 'click' }
    case 'pet': return express('pet', 'Otto enjoys being stroked', { expression: 'shy', gesture: 'leanInto', faceMs: 2500 })
    case 'tickle': return express('tickle', 'Otto giggles', { expression: 'giggle', gesture: 'wiggle', faceMs: 2000 })
    case 'dizzy': return express('dizzy', 'Otto is dizzy', { expression: 'dizzy', gesture: 'wobble', faceMs: outcome.ms })
    case 'angry': return express('angry', 'Otto is annoyed', { expression: 'angry', faceMs: outcome.ms })
    case 'drop': return express('drop', 'Otto is put down', { expression: 'happy', faceMs: 1200 })
    case 'carryStart': return express('carry', 'Otto is being carried', { expression: 'scared', gesture: 'dangle', faceMs: 8000 })
    default: return null
  }
}

export function useTouch({ robot, enabled, stage, handle }: Options): void {
  const live = useRef({ stage, handle })
  useEffect(() => { live.current = { stage, handle } })

  useEffect(() => {
    const el = robot.current
    if (!el || !enabled) return
    const machine = createTouch(() => performance.now())
    let captured: number | null = null
    let pointerId = 0
    // Captured only once a carry starts: capturing every press would retarget the click away from Otto's own children (the tap that opens the panel).
    const capture = () => { try { el.setPointerCapture?.(pointerId); captured = pointerId } catch { captured = null } }

    const release = () => {
      if (captured === null) return
      const id = captured
      captured = null
      try { if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id) } catch { /* already gone */ }
    }
    const run = (outcomes: TouchOutcome[]) => {
      for (const o of outcomes) {
        const { stage: s, handle: h } = live.current
        if (o.kind === 'carryStart') { capture(); s.carry(o.x) } else if (o.kind === 'carryMove') s.carry(o.x)
        else if (o.kind === 'drop') void s.drop().catch(() => undefined)
        const event = touchEvent(o)
        if (event) h(event)
      }
    }
    const input = (type: 'down' | 'move' | 'up' | 'cancel', e: PointerEvent) =>
      run(machine.feed({ type, x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now() }))
    const last = { x: 0, y: 0 }

    const onDown = (e: PointerEvent) => {
      last.x = e.clientX; last.y = e.clientY
      pointerId = e.pointerId
      input('down', e)
    }
    const onMove = (e: PointerEvent) => { last.x = e.clientX; last.y = e.clientY; input('move', e) }
    const onUp = (e: PointerEvent) => { release(); input('up', e) }
    const onCancel = (e: PointerEvent) => { release(); input('cancel', e) }
    // A captured pointer does not "leave"; this is for an uncaptured one. Either way nothing may stay held.
    const onLeave = (e: PointerEvent) => { if (machine.pressed && captured === null) onCancel(e) }
    const onLost = (e: PointerEvent) => { captured = null; if (machine.pressed) input('cancel', e) }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onCancel)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('lostpointercapture', onLost)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onCancel)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('lostpointercapture', onLost)
      release()
      // A carry in progress ends here: put him down, silently.
      if (machine.carrying) void live.current.stage.drop().catch(() => undefined)
      machine.reset()
    }
  }, [robot, enabled])
}
