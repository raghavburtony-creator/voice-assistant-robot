import { describe, expect, it, vi } from 'vitest'
import {
  disposePhoneARResources, isAndroidPhone, phoneARErrorMessage, supportsPhoneAR,
  type XRSystemLike,
} from './usePhoneAR'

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
