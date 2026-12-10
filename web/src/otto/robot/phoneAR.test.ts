import { describe, expect, it, vi } from 'vitest'
import {
  disposePhoneARResources, isAndroidPhone, isValidPhoneARPose, phoneARPlacementMatrix,
  phoneARErrorMessage, phoneARHandInput, phoneARTouchActions, isHandSelectEvent, supportsPhoneAR, supportsPhoneARAnchors, supportsPhoneARHitTest,
  phoneARSessionInit, type XRSupportProbeLike as XRSystemLike,
} from './phoneAR'

describe('phone WebXR target detection', () => {
  it('only offers the first AR slice on Android mobile browsers', async () => {
    const xr = { isSessionSupported: vi.fn(async () => true) } as unknown as XRSystemLike
    const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36'
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1'
    expect(isAndroidPhone(android)).toBe(true)
    expect(await supportsPhoneAR(xr, android)).toBe(true)
    expect(await supportsPhoneAR(xr, iphone)).toBe(false)
    expect(await supportsPhoneAR(xr, 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36')).toBe(false)
    expect(xr.isSessionSupported).toHaveBeenCalledTimes(1)
  })

  it('fails closed when immersive-ar is unavailable or detection rejects', async () => {
    const unavailable = { isSessionSupported: vi.fn(async () => false) } as unknown as XRSystemLike
    expect(await supportsPhoneAR(unavailable, 'Android Mobile')).toBe(false)
    const broken = { isSessionSupported: vi.fn(async () => { throw new Error('XR unavailable') }) } as unknown as XRSystemLike
    expect(await supportsPhoneAR(broken, 'Android Mobile')).toBe(false)
    expect(await supportsPhoneAR(undefined, 'Android Mobile')).toBe(false)
  })
})

describe('phone AR errors and cleanup', () => {
  it('explains permission failures without implying that AR is required', () => {
    expect(phoneARErrorMessage({ name: 'NotAllowedError' })).toContain('permission')
    expect(phoneARErrorMessage({ name: 'NotSupportedError' })).toContain('2D')
    expect(phoneARErrorMessage(new Error('unknown'))).toContain('2D')
  })

  it('cancels the last XR frame, removes the end listener and releases renderer resources', () => {
    const cancelAnimationFrame = vi.fn()
    const removeEventListener = vi.fn()
    const disposeRenderer = vi.fn()
    const onEnd = vi.fn()
    disposePhoneARResources({ cancelAnimationFrame, removeEventListener }, 7, onEnd, disposeRenderer)
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7)
    expect(removeEventListener).toHaveBeenCalledWith('end', onEnd)
    expect(disposeRenderer).toHaveBeenCalledOnce()
  })

  it('does not cancel an absent XR frame', () => {
    const cancelAnimationFrame = vi.fn()
    const removeEventListener = vi.fn()
    const disposeRenderer = vi.fn()
    const onEnd = vi.fn()
    disposePhoneARResources({ cancelAnimationFrame, removeEventListener }, null, onEnd, disposeRenderer)
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
    expect(removeEventListener).toHaveBeenCalledWith('end', onEnd)
    expect(disposeRenderer).toHaveBeenCalledOnce()
  })

  it('disposes the renderer when session creation fails before an XR session exists', () => {
    const disposeRenderer = vi.fn()
    disposePhoneARResources(null, null, null, disposeRenderer)
    expect(disposeRenderer).toHaveBeenCalledOnce()
  })
})


describe('phone AR placement capabilities', () => {
  it('detects hit-test and anchor support without assuming either capability exists', () => {
    expect(supportsPhoneARHitTest({ requestHitTestSource: async () => ({ cancel: () => {} }) })).toBe(true)
    expect(supportsPhoneARHitTest({})).toBe(false)
    expect(supportsPhoneARAnchors({ createAnchor: async () => ({ anchorSpace: {} }) })).toBe(true)
    expect(supportsPhoneARAnchors({})).toBe(false)
  })

  it('rejects missing, malformed and non-finite hit-test poses', () => {
    expect(isValidPhoneARPose(null)).toBe(false)
    expect(isValidPhoneARPose(new Float32Array(15))).toBe(false)
    const invalid = new Float32Array(16)
    invalid[4] = Number.NaN
    expect(isValidPhoneARPose(invalid)).toBe(false)
    const valid = new Float32Array(16)
    valid[0] = valid[5] = valid[10] = valid[15] = 1
    expect(isValidPhoneARPose(valid)).toBe(true)
  })

  it('offsets Otto from the confirmed hit pose without changing its orientation', () => {
    const hitPose = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      2, 0.5, -3, 1,
    ])
    const placed = phoneARPlacementMatrix(hitPose)
    expect(placed[0]).toBe(1)
    expect(placed[5]).toBe(1)
    expect(placed[10]).toBe(1)
    expect(placed[12]).toBe(2)
    expect(placed[13]).toBeCloseTo(0.86)
    expect(placed[14]).toBe(-3)
  })

  it('cancels hit testing and deletes an anchor during resource cleanup', () => {
    const cancel = vi.fn()
    const deleteAnchor = vi.fn()
    const disposeRenderer = vi.fn()
    const source = { cancel }
    const anchor = { anchorSpace: {}, delete: deleteAnchor }
    disposePhoneARResources(null, null, null, disposeRenderer, source, anchor)
    expect(cancel).toHaveBeenCalledOnce()
    expect(deleteAnchor).toHaveBeenCalledOnce()
    expect(disposeRenderer).toHaveBeenCalledOnce()
  })
})

describe('phone AR touch actions', () => {
  const ids = (state: Parameters<typeof phoneARTouchActions>[0]) => phoneARTouchActions(state).map(a => a.id)

  it('keeps only Exit in floating mode and always keeps Exit available', () => {
    expect(ids({ mode: 'floating', placed: false, hasHit: false })).toEqual(['exit'])
    for (const mode of ['floating', 'surface', 'object'] as const) {
      for (const placed of [false, true]) {
        expect(ids({ mode, placed, hasHit: true })).toContain('exit')
      }
    }
  })

  it('disables Place until a hit pose exists, then offers Reposition once placed', () => {
    const waiting = phoneARTouchActions({ mode: 'surface', placed: false, hasHit: false })
    expect(waiting.find(a => a.id === 'place')?.disabled).toBe(true)
    const ready = phoneARTouchActions({ mode: 'object', placed: false, hasHit: true })
    expect(ready.find(a => a.id === 'place')?.disabled).toBe(false)
    const placed = phoneARTouchActions({ mode: 'surface', placed: true, hasHit: false })
    expect(placed.map(a => a.id)).toEqual(['reposition', 'floating', 'exit'])
    expect(placed.every(a => !a.disabled)).toBe(true)
  })
})

describe('phone AR hand input capability', () => {
  const hand = { hand: {} }

  it('is unavailable on an ordinary phone session with no hand tracking', () => {
    expect(phoneARHandInput(null)).toBe('unavailable')
    expect(phoneARHandInput({})).toBe('unavailable')
    expect(phoneARHandInput({ enabledFeatures: new Set(['local', 'hit-test']), inputSources: [{}] })).toBe('unavailable')
  })

  it('is unavailable when the feature was requested but no hand source exists, or the feature was not granted', () => {
    expect(phoneARHandInput({ enabledFeatures: new Set(['hand-tracking']), inputSources: [{}] })).toBe('unavailable')
    expect(phoneARHandInput({ enabledFeatures: new Set(['hand-tracking']), inputSources: [] })).toBe('unavailable')
    expect(phoneARHandInput({ enabledFeatures: new Set(['local']), inputSources: [hand] })).toBe('unavailable')
  })

  it('is available only with the granted feature and a hand input source', () => {
    expect(phoneARHandInput({ enabledFeatures: new Set(['hand-tracking']), inputSources: [{}, hand] })).toBe('available')
  })

  it('treats only a hand source select as a pinch, never a phone tap', () => {
    const select = (inputSource?: unknown) => Object.assign(new Event('select'), { inputSource })
    expect(isHandSelectEvent(select(hand))).toBe(true)
    expect(isHandSelectEvent(select({}))).toBe(false)
    expect(isHandSelectEvent(select(undefined))).toBe(false)
    expect(isHandSelectEvent(new Event('end'))).toBe(false)
  })
})

describe('phone AR session init', () => {
  it('asks for the overlay only in floating mode', () => {
    expect(phoneARSessionInit('floating')).toEqual({ requiredFeatures: ['dom-overlay'] })
  })

  it('adds the optional placement features for surface and object modes', () => {
    for (const mode of ['surface', 'object'] as const) {
      expect(phoneARSessionInit(mode, {})).toEqual({
        requiredFeatures: ['dom-overlay'],
        optionalFeatures: ['local', 'hit-test', 'anchors', 'hand-tracking'],
      })
    }
  })
})
