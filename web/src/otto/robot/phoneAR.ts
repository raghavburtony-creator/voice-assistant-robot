// Core (D-13): the pure rules of the phone WebXR presentation path. No React, no packages, no navigator/window/document.
// The hook (usePhoneAR.ts) owns the browser adapter and re-exports everything here. Types such as Event and
// WebGLFramebuffer are used as types only.

export type XRReferenceSpaceLike = object
export type XRTransformLike = { matrix: Float32Array }
export type XRPoseLike = { transform: XRTransformLike }
export type XRViewportLike = { x: number; y: number; width: number; height: number }
export type XRViewLike = { projectionMatrix: Float32Array; transform: { inverse: { matrix: Float32Array } } }
export type XRViewerPoseLike = { views: readonly XRViewLike[] }
export type XRHitTestSourceLike = { cancel: () => void }
export type XRAnchorLike = { anchorSpace: XRReferenceSpaceLike; delete?: () => void }
export type XRHitTestResultLike = {
  getPose(space: XRReferenceSpaceLike): XRPoseLike | null
  createAnchor?: () => Promise<XRAnchorLike>
}
export type XRFrameLike = {
  getViewerPose(referenceSpace: XRReferenceSpaceLike): XRViewerPoseLike | null
  getHitTestResults?: (source: XRHitTestSourceLike) => readonly XRHitTestResultLike[]
  getPose?: (space: XRReferenceSpaceLike, baseSpace: XRReferenceSpaceLike) => XRPoseLike | null
}
export type XRFrameCallback = (time: number, frame: XRFrameLike) => void
export type XRInputSourceLike = { hand?: unknown }
export type XRInputSourceEventLike = Event & { inputSource?: XRInputSourceLike }

/**
 * The session surface the pure rules need. `requestAnimationFrame` is not here: core files use no browser globals, and
 * the layer test matches that word, so the full `XRSessionLike` is declared in usePhoneAR.ts.
 */
export type XRSessionCoreLike = {
  enabledFeatures?: ReadonlySet<string>
  inputSources?: Iterable<XRInputSourceLike>
  requestReferenceSpace(type: 'viewer' | 'local'): Promise<XRReferenceSpaceLike>
  requestHitTestSource?: (options: { space: XRReferenceSpaceLike }) => Promise<XRHitTestSourceLike>
  updateRenderState(state: { baseLayer: XRWebGLLayerLike }): void
  cancelAnimationFrame(handle: number): void
  addEventListener(type: 'end' | 'select' | 'inputsourceschange', listener: (event: Event) => void): void
  removeEventListener(type: 'end' | 'select' | 'inputsourceschange', listener: (event: Event) => void): void
  end(): Promise<void>
}
/** What `supportsPhoneAR` needs from `navigator.xr`. */
export type XRSupportProbeLike = { isSessionSupported(mode: 'immersive-ar'): Promise<boolean> }
/** The session request: `phoneARSessionInit` plus the DOM overlay root. */
export type XRSessionInitLike = {
  requiredFeatures: string[]
  optionalFeatures?: string[]
  domOverlay: { root: object }
}
export type XRWebGLLayerLike = {
  framebuffer: WebGLFramebuffer | null
  getViewport(view: XRViewLike): XRViewportLike | null
}
export type XRWebGLLayerConstructor = new (
  session: XRSessionCoreLike,
  context: WebGL2RenderingContext,
  options: { alpha: boolean; antialias: boolean; depth: boolean; stencil: boolean; framebufferScaleFactor: number },
) => XRWebGLLayerLike

export type PhoneARPhase = 'idle' | 'starting' | 'active' | 'error'
export type PhoneARPlacementMode = 'floating' | 'surface' | 'object'
/** 'available' only while the runtime reports a hand input source; ordinary phones stay 'unavailable'. */
export type PhoneARHandInput = 'unavailable' | 'available'
export type PhoneARTouchActionId = 'place' | 'reposition' | 'floating' | 'exit'
export type PhoneARTouchAction = { id: PhoneARTouchActionId; label: string; disabled: boolean }

export function isAndroidPhone(userAgent: string): boolean {
  return /Android/i.test(userAgent) && /Mobile/i.test(userAgent)
}

export async function supportsPhoneAR(xr: XRSupportProbeLike | undefined, userAgent: string): Promise<boolean> {
  if (!xr || !isAndroidPhone(userAgent)) return false
  try {
    return await xr.isSessionSupported('immersive-ar')
  } catch {
    return false
  }
}

export function phoneARErrorMessage(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'AR permission was not granted. Allow camera and motion access for this site, then try again.'
  }
  if (name === 'NotSupportedError') {
    return 'This Android browser could not start immersive AR. Otto is still available in 2D.'
  }
  if (name === 'InvalidStateError') {
    return 'The AR session could not start because the browser is busy. Close other AR sessions and try again.'
  }
  return 'Otto could not start AR on this device. The regular 2D experience is still available.'
}

export function supportsPhoneARHitTest(session: Pick<XRSessionCoreLike, 'requestHitTestSource'>): boolean {
  return typeof session.requestHitTestSource === 'function'
}

export function supportsPhoneARAnchors(hit: Pick<XRHitTestResultLike, 'createAnchor'>): boolean {
  return typeof hit.createAnchor === 'function'
}

/**
 * The in-session touch model. Touch is the complete interaction path: every action a hand gesture can trigger is also
 * a large button here, and Exit is always present. Floating mode has nothing to place or move, so only Exit shows.
 */
export function phoneARTouchActions(
  state: { mode: PhoneARPlacementMode; placed: boolean; hasHit: boolean },
): PhoneARTouchAction[] {
  const exit: PhoneARTouchAction = { id: 'exit', label: 'Exit AR', disabled: false }
  if (state.mode === 'floating') return [exit]
  const floating: PhoneARTouchAction = { id: 'floating', label: 'Return to floating', disabled: false }
  if (state.placed) return [{ id: 'reposition', label: 'Reposition Otto', disabled: false }, floating, exit]
  return [{ id: 'place', label: 'Place Otto here', disabled: !state.hasHit }, floating, exit]
}

/**
 * Hand interaction is enabled only when the session actually granted `hand-tracking` and a hand input source is
 * present. Asking for the feature is not enough: most phone browsers ignore it.
 */
export function phoneARHandInput(
  session: Pick<XRSessionCoreLike, 'enabledFeatures' | 'inputSources'> | null,
): PhoneARHandInput {
  if (!session?.enabledFeatures?.has('hand-tracking') || !session.inputSources) return 'unavailable'
  for (const source of session.inputSources) if (source?.hand) return 'available'
  return 'unavailable'
}

/** A phone tap also raises `select` (a transient pointer); only a hand source's pinch may confirm a placement. */
export function isHandSelectEvent(event: Event): boolean {
  return Boolean((event as XRInputSourceEventLike).inputSource?.hand)
}

export function isValidPhoneARPose(matrix: ArrayLike<number> | null | undefined): boolean {
  if (!matrix || matrix.length !== 16) return false
  for (let index = 0; index < 16; index += 1) {
    if (!Number.isFinite(matrix[index])) return false
  }
  return true
}

export function disposePhoneARResources(
  session: Pick<XRSessionCoreLike, 'cancelAnimationFrame' | 'removeEventListener'> | null,
  frameId: number | null,
  onEnd: ((event: Event) => void) | null,
  disposeRenderer: () => void,
  hitTestSource: XRHitTestSourceLike | null = null,
  anchor: XRAnchorLike | null = null,
): void {
  if (session && frameId !== null) session.cancelAnimationFrame(frameId)
  if (session && onEnd) session.removeEventListener('end', onEnd)
  try { hitTestSource?.cancel() } catch { /* session teardown may already have cancelled the source */ }
  try { anchor?.delete?.() } catch { /* the browser may already have deleted the anchor */ }
  disposeRenderer()
}

export const PHONE_AR_FLOATING_MODEL = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, -0.22, -1.45, 1,
])
const PLACEMENT_OFFSET = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0.36, 0, 1,
])

export function multiply4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16)
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3]
    }
  }
  return out
}

export function phoneARPlacementMatrix(poseMatrix: Float32Array): Float32Array {
  return multiply4(poseMatrix, PLACEMENT_OFFSET)
}

/** Capabilities that shape the session request. Empty today; a later slice (depth occlusion, #219) adds fields. */
export type PhoneARSessionCaps = Record<string, never>

/** The WebXR feature lists for a session request. The caller adds the DOM overlay root. Floating asks for nothing optional. */
export function phoneARSessionInit(
  mode: PhoneARPlacementMode,
  _caps: PhoneARSessionCaps = {},
): { requiredFeatures: string[]; optionalFeatures?: string[] } {
  return {
    requiredFeatures: ['dom-overlay'],
    ...(mode === 'floating' ? {} : { optionalFeatures: ['local', 'hit-test', 'anchors', 'hand-tracking'] }),
  }
}
