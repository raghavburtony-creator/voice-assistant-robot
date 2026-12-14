import { describe, expect, it, vi } from 'vitest'
import {
  disposePhoneARResources, isAndroidPhone, isValidPhoneARPose, phoneARPlacementMatrix,
  phoneARErrorMessage, phoneARHandInput, phoneARTouchActions, isHandSelectEvent, supportsPhoneAR, supportsPhoneARAnchors, supportsPhoneARHitTest,
  phoneARSessionInit, type XRSupportProbeLike as XRSystemLike,
  PHONE_AR_DEPTH_MAX_STALE_FRAMES, phoneARDepthBytesPerPixel, phoneARDepthFormat, phoneARDepthMeters,
  phoneARDepthMissingFrames, phoneARDepthOcclusion, phoneARDepthSample, phoneARDepthUv, phoneARDepthVisibility,
  type PhoneARDepthSample,
  PHONE_AR_PLACEMENT_FORGET_MS, PHONE_AR_PLACEMENT_RETENTION_MS, canSavePhoneARPlacement, isPhoneARAnchorHandle, isPhoneARPlacementSaved,
  parsePhoneARSavedPlacement, phoneARRestoreFailureNotice, phoneARRestorePlan, phoneARSavedPlacement,
  phoneARSaveFailureNotice, serializePhoneARSavedPlacement, supportsPhoneARPersistence,
  createPhoneARFrameTimer, phoneARFrameLine,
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

describe('phone AR depth occlusion (#219)', () => {
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  const luminanceAlpha = (values: number[]) => new Uint8Array(values.flatMap(value => [value & 0xff, value >> 8])).buffer
  const info = (overrides: Record<string, unknown> = {}) => ({
    width: 2,
    height: 2,
    data: luminanceAlpha([1000, 2000, 0, 65535]),
    rawValueToMeters: 0.001,
    normDepthBufferFromNormView: { matrix: identity },
    ...overrides,
  })

  it('asks for depth only in placement modes and only when the browser exposes it', () => {
    expect(phoneARSessionInit('floating', { depthSensing: true })).toEqual({ requiredFeatures: ['dom-overlay'] })
    expect(phoneARSessionInit('surface', { depthSensing: false }).optionalFeatures).not.toContain('depth-sensing')
    expect(phoneARSessionInit('surface', { depthSensing: false })).not.toHaveProperty('depthSensing')
    for (const mode of ['surface', 'object'] as const) {
      expect(phoneARSessionInit(mode, { depthSensing: true })).toEqual({
        requiredFeatures: ['dom-overlay'],
        optionalFeatures: ['local', 'hit-test', 'anchors', 'hand-tracking', 'depth-sensing'],
        depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
      })
    }
  })

  it('uses depth only when the session granted it, CPU-optimised, in a format the renderer decodes', () => {
    const granted = new Set(['depth-sensing'])
    expect(phoneARDepthFormat(null)).toBeNull()
    expect(phoneARDepthFormat({ enabledFeatures: new Set(['local']), depthUsage: 'cpu-optimized', depthDataFormat: 'float32' })).toBeNull()
    expect(phoneARDepthFormat({ enabledFeatures: granted, depthUsage: 'gpu-optimized', depthDataFormat: 'float32' })).toBeNull()
    expect(phoneARDepthFormat({ enabledFeatures: granted, depthUsage: 'cpu-optimized', depthDataFormat: 'unsigned-short' })).toBeNull()
    expect(phoneARDepthFormat({ enabledFeatures: granted, depthUsage: 'cpu-optimized' })).toBeNull()
    expect(phoneARDepthFormat({ enabledFeatures: granted, depthUsage: 'cpu-optimized', depthDataFormat: 'float32' })).toBe('float32')
    expect(phoneARDepthFormat({ enabledFeatures: granted, depthUsage: 'cpu-optimized', depthDataFormat: 'luminance-alpha' })).toBe('luminance-alpha')
  })

  it('accepts a well-formed buffer in either format and copies the transform', () => {
    const sample = phoneARDepthSample(info(), 'luminance-alpha')
    expect(sample).toMatchObject({ format: 'luminance-alpha', width: 2, height: 2, rawValueToMeters: 0.001 })
    expect(sample?.uvTransform).toEqual(identity)
    expect(sample?.uvTransform).not.toBe(identity)
    const floats = new Float32Array([1, 2, 0, 3]).buffer
    expect(phoneARDepthSample(info({ data: floats, rawValueToMeters: 1 }), 'float32')).toMatchObject({ format: 'float32' })
    expect(phoneARDepthBytesPerPixel('float32')).toBe(4)
    expect(phoneARDepthBytesPerPixel('luminance-alpha')).toBe(2)
  })

  it('rejects absent, malformed or mis-sized depth so the upload can never throw', () => {
    expect(phoneARDepthSample(null, 'float32')).toBeNull()
    expect(phoneARDepthSample(undefined, 'float32')).toBeNull()
    const bad: Record<string, unknown>[] = [
      { width: 0 }, { width: -2 }, { width: 2.5 }, { width: '2' }, { height: 5000, width: 1 },
      { rawValueToMeters: 0 }, { rawValueToMeters: Number.NaN }, { rawValueToMeters: -1 }, { rawValueToMeters: undefined },
      { data: new Uint8Array(8) }, { data: new ArrayBuffer(6) }, { data: null },
      { normDepthBufferFromNormView: null }, { normDepthBufferFromNormView: { matrix: [1, 0, 0, 0] } },
      { normDepthBufferFromNormView: { matrix: new Float32Array(15) } },
      { normDepthBufferFromNormView: { matrix: new Float32Array(16).fill(Number.POSITIVE_INFINITY) } },
    ]
    for (const overrides of bad) expect(phoneARDepthSample(info(overrides), 'luminance-alpha'), JSON.stringify(overrides)).toBeNull()
    // A luminance-alpha sized buffer is the wrong size for float32.
    expect(phoneARDepthSample(info(), 'float32')).toBeNull()
  })

  it('keeps the last depth through a short gap, then pauses occlusion until depth returns', () => {
    let missing = PHONE_AR_DEPTH_MAX_STALE_FRAMES + 1
    expect(phoneARDepthOcclusion('float32', missing)).toBe('paused')
    missing = phoneARDepthMissingFrames(missing, true)
    expect(missing).toBe(0)
    expect(phoneARDepthOcclusion('float32', missing)).toBe('active')
    for (let frame = 0; frame < PHONE_AR_DEPTH_MAX_STALE_FRAMES; frame += 1) missing = phoneARDepthMissingFrames(missing, false)
    expect(phoneARDepthOcclusion('float32', missing)).toBe('active')
    missing = phoneARDepthMissingFrames(missing, false)
    expect(phoneARDepthOcclusion('float32', missing)).toBe('paused')
    for (let frame = 0; frame < 1000; frame += 1) missing = phoneARDepthMissingFrames(missing, false)
    expect(missing).toBe(PHONE_AR_DEPTH_MAX_STALE_FRAMES + 1)
    expect(phoneARDepthOcclusion('float32', phoneARDepthMissingFrames(missing, true))).toBe('active')
    expect(phoneARDepthOcclusion(null, 0)).toBe('unavailable')
  })

  it('decodes luminance-alpha as a little-endian 16-bit value and float32 as is', () => {
    const sample = phoneARDepthSample(info(), 'luminance-alpha') as PhoneARDepthSample
    expect(phoneARDepthMeters(sample, 0, 0)).toBeCloseTo(1)
    expect(phoneARDepthMeters(sample, 1, 0)).toBeCloseTo(2)
    expect(phoneARDepthMeters(sample, 0, 1)).toBe(0)
    expect(phoneARDepthMeters(sample, 1, 1)).toBeCloseTo(65.535)
    const floats = phoneARDepthSample(info({ data: new Float32Array([0.5, 1, 2, 4]).buffer, rawValueToMeters: 2 }), 'float32') as PhoneARDepthSample
    expect(phoneARDepthMeters(floats, 1, 1)).toBe(8)
  })

  it('maps the bottom-left viewport origin to the top-left view origin before the depth transform', () => {
    expect(phoneARDepthUv(identity, 0, 0)).toEqual([0, 1])
    expect(phoneARDepthUv(identity, 1, 1)).toEqual([1, 0])
    // A transform that swaps axes and offsets them (a portrait buffer on a landscape view).
    const swap = new Float32Array([0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0.1, 0.2, 0, 1])
    const [u, v] = phoneARDepthUv(swap, 0.25, 0.75)
    expect(u).toBeCloseTo(0.35)
    expect(v).toBeCloseTo(0.45)
  })

  it('hides Otto only where a real surface is clearly in front, with a soft edge, and never without a reading', () => {
    expect(phoneARDepthVisibility(0.5, 1.5)).toBe(0)
    expect(phoneARDepthVisibility(3, 1.5)).toBe(1)
    expect(phoneARDepthVisibility(1.5, 1.5)).toBeCloseTo(0.5)
    expect(phoneARDepthVisibility(0, 1.5)).toBe(1)
    expect(phoneARDepthVisibility(Number.NaN, 1.5)).toBe(1)
    expect(phoneARDepthVisibility(Number.POSITIVE_INFINITY, 1.5)).toBe(1)
  })
})

describe('phone AR saved placement (#220)', () => {
  const handle = '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12'
  const now = 1_800_000_000_000
  const persistent = {
    restorePersistentAnchor: vi.fn(async () => ({ anchorSpace: {} })),
    deletePersistentAnchor: vi.fn(async () => {}),
  }

  it('accepts only an RFC 9562 handle, so nothing descriptive can be stored in its place', () => {
    expect(isPhoneARAnchorHandle(handle)).toBe(true)
    expect(isPhoneARAnchorHandle(handle.toUpperCase())).toBe(true)
    for (const bad of ['', 'kitchen table', `${handle} `, `${handle}x`, '{"x":1}', 42, null, undefined]) {
      expect(isPhoneARAnchorHandle(bad), String(bad)).toBe(false)
    }
  })

  it('stores exactly the handle, the mode and when it was saved', () => {
    const record = phoneARSavedPlacement(handle, 'surface', now + 0.7)
    expect(record).toEqual({ v: 1, handle, mode: 'surface', savedAt: now })
    expect(Object.keys(JSON.parse(serializePhoneARSavedPlacement(record!))).sort()).toEqual(['handle', 'mode', 'savedAt', 'v'])
    expect(JSON.parse(serializePhoneARSavedPlacement({ ...record!, forget: true }))).toEqual({ ...record, forget: true })
    // Extra fields on the object passed in never reach storage.
    const padded = { ...record!, pose: [1, 2, 3], label: 'kitchen' } as unknown as typeof record & object
    expect(Object.keys(JSON.parse(serializePhoneARSavedPlacement(padded!)))).not.toContain('pose')
    expect(phoneARSavedPlacement('not-a-handle', 'object', now)).toBeNull()
    expect(phoneARSavedPlacement(handle, 'object', Number.NaN)).toBeNull()
  })

  it('reads back a saved spot; an expired one only as a mark to delete, then as nothing; malformed or future ones as nothing', () => {
    const text = serializePhoneARSavedPlacement(phoneARSavedPlacement(handle, 'object', now)!)
    expect(parsePhoneARSavedPlacement(text, now + 1000)).toEqual({ v: 1, handle, mode: 'object', savedAt: now })
    expect(isPhoneARPlacementSaved(parsePhoneARSavedPlacement(text, now + PHONE_AR_PLACEMENT_RETENTION_MS))).toBe(true)
    // Past its retention the handle is still read, so a session that can deletes it from the runtime, but never restored.
    const expired = parsePhoneARSavedPlacement(text, now + PHONE_AR_PLACEMENT_RETENTION_MS + 1)
    expect(expired).toEqual({ v: 1, handle, mode: 'object', savedAt: now, forget: true })
    expect(isPhoneARPlacementSaved(expired)).toBe(false)
    expect(parsePhoneARSavedPlacement(text, now + PHONE_AR_PLACEMENT_FORGET_MS)).not.toBeNull()
    expect(parsePhoneARSavedPlacement(text, now + PHONE_AR_PLACEMENT_FORGET_MS + 1)).toBeNull()
    expect(parsePhoneARSavedPlacement(text, now - 120_000)).toBeNull()
    for (const bad of [
      null, '', 'nope', '[]', 'null',
      JSON.stringify({ v: 2, handle, mode: 'surface', savedAt: now }),
      JSON.stringify({ v: 1, handle: 'x', mode: 'surface', savedAt: now }),
      JSON.stringify({ v: 1, handle, mode: 'floating', savedAt: now }),
      JSON.stringify({ v: 1, handle, mode: 'surface', savedAt: 'yesterday' }),
      JSON.stringify({ v: 1, handle, mode: 'surface', savedAt: now, forget: 'yes' }),
    ]) {
      expect(parsePhoneARSavedPlacement(bad, now), String(bad)).toBeNull()
    }
    const forgotten = parsePhoneARSavedPlacement(JSON.stringify({ v: 1, handle, mode: 'surface', savedAt: now, forget: true }), now)
    expect(forgotten).toEqual({ v: 1, handle, mode: 'surface', savedAt: now, forget: true })
    expect(isPhoneARPlacementSaved(forgotten)).toBe(false)
  })

  it('offers saving only when the anchor can give a handle and the session can restore and delete it', () => {
    const anchor = { requestPersistentHandle: async () => handle }
    expect(supportsPhoneARPersistence(persistent)).toBe(true)
    expect(supportsPhoneARPersistence({ restorePersistentAnchor: persistent.restorePersistentAnchor })).toBe(false)
    expect(supportsPhoneARPersistence(null)).toBe(false)
    expect(canSavePhoneARPlacement(anchor, persistent)).toBe(true)
    expect(canSavePhoneARPlacement({}, persistent)).toBe(false)
    expect(canSavePhoneARPlacement(anchor, {})).toBe(false)
    expect(canSavePhoneARPlacement(null, persistent)).toBe(false)
  })

  it('restores only a saved spot of the same mode that the runtime still lists', () => {
    const saved = phoneARSavedPlacement(handle, 'surface', now)
    expect(phoneARRestorePlan(null, 'surface', persistent)).toBe('none')
    expect(phoneARRestorePlan(saved, 'object', persistent)).toBe('none')
    expect(phoneARRestorePlan(saved, 'floating', persistent)).toBe('none')
    expect(phoneARRestorePlan({ ...saved!, forget: true }, 'surface', persistent)).toBe('none')
    expect(phoneARRestorePlan(saved, 'surface', persistent)).toBe('restore')
    expect(phoneARRestorePlan(saved, 'surface', { ...persistent, persistentAnchors: [handle] })).toBe('restore')
    expect(phoneARRestorePlan(saved, 'surface', { ...persistent, persistentAnchors: [] })).toBe('missing')
    expect(phoneARRestorePlan(saved, 'surface', {})).toBe('unsupported')
  })

  it('explains every failed restore and every failed save in words the visitor can act on', () => {
    const denied = new DOMException('no', 'NotAllowedError')
    expect(phoneARRestoreFailureNotice('unsupported')).toMatch(/^This browser can no longer restore saved spots, so Otto opened in floating mode\./)
    expect(phoneARRestoreFailureNotice('missing')).toMatch(/^The browser no longer has the spot you saved/)
    expect(phoneARRestoreFailureNotice('restore', denied)).toMatch(/^The browser did not allow Otto to restore/)
    expect(phoneARRestoreFailureNotice('restore', new Error('x'))).toMatch(/^The spot you saved could not be found/)
    for (const plan of ['unsupported', 'missing', 'restore'] as const) {
      expect(phoneARRestoreFailureNotice(plan)).toContain('The saved spot is cleared')
    }
    expect(phoneARSaveFailureNotice(denied)).toBe('The browser did not allow saving this spot. Otto stays here for this AR session only.')
    expect(phoneARSaveFailureNotice(new Error('x'))).toBe('This spot could not be saved. Otto stays here for this AR session only.')
  })
})

describe('phone AR frame timing (#221)', () => {
  it('summarises nothing before two frames, then reports fps and frame times', () => {
    const timer = createPhoneARFrameTimer()
    expect(timer.summary()).toBeNull()
    timer.add(1000)
    expect(timer.summary()).toBeNull()
    for (let i = 1; i <= 60; i += 1) timer.add(1000 + i * (1000 / 60))
    const s = timer.summary()!
    expect(s.frames).toBe(60)
    expect(s.fps).toBeCloseTo(60, 5)
    expect(s.p50Ms).toBeCloseTo(16.667, 2)
    expect(s.p95Ms).toBeCloseTo(16.667, 2)
    expect(s.slowFrames).toBe(0)
    expect(s.sessionSeconds).toBeCloseTo(1, 5)
    expect(s.sessionFps).toBeCloseTo(60, 5)
  })

  it('counts slow frames and keeps the worst one', () => {
    const timer = createPhoneARFrameTimer()
    const gaps = [16, 16, 50, 16, 40, 16]
    let t = 0
    timer.add(t)
    for (const gap of gaps) timer.add(t += gap)
    const s = timer.summary()!
    expect(s.maxMs).toBe(50)
    expect(s.slowFrames).toBe(2)
    expect(s.p50Ms).toBe(16)
    expect(s.p95Ms).toBe(50)
  })

  it('keeps only the recent window for fps, but the whole session for sustained fps', () => {
    const timer = createPhoneARFrameTimer(1000)
    let t = 0
    timer.add(t)
    for (let i = 0; i < 60; i += 1) timer.add(t += 1000 / 60) // one second at 60 fps
    for (let i = 0; i < 30; i += 1) timer.add(t += 1000 / 30) // then one second at 30 fps
    const s = timer.summary()!
    expect(s.fps).toBeCloseTo(30, 0)
    expect(s.sessionSeconds).toBeCloseTo(2, 5)
    expect(s.sessionFps).toBeCloseTo(45, 0)
  })

  it('ignores timestamps that do not move forward, and resets', () => {
    const timer = createPhoneARFrameTimer()
    timer.add(0)
    timer.add(16)
    timer.add(16)
    timer.add(Number.NaN)
    timer.add(10)
    expect(timer.summary()!.frames).toBe(1)
    timer.reset()
    expect(timer.summary()).toBeNull()
  })

  it('writes one readable line', () => {
    expect(phoneARFrameLine(null)).toBe('Measuring frames…')
    const line = phoneARFrameLine({ frames: 600, fps: 59.94, p50Ms: 16.6, p95Ms: 18.24, maxMs: 41, slowFrames: 3, sessionSeconds: 150, sessionFps: 59.6 })
    expect(line).toBe('59.9 fps (10 s) · p50 16.6 ms · p95 18.2 ms · max 41.0 ms · 3 slow · 59.6 fps over 3 min')
  })
})
