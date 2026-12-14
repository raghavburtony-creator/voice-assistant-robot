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
export type XRAnchorLike = {
  anchorSpace: XRReferenceSpaceLike
  delete?: () => void
  /** WebXR persistent anchors (#220): an opaque id the runtime can restore later. Absent where not supported. */
  requestPersistentHandle?: () => Promise<string>
}
export type XRHitTestResultLike = {
  getPose(space: XRReferenceSpaceLike): XRPoseLike | null
  createAnchor?: () => Promise<XRAnchorLike>
}
/** The WebXR depth-sensing CPU path's per-view result (`XRCPUDepthInformation`). Read only through `phoneARDepthSample`. */
export type XRCPUDepthInformationLike = {
  width?: unknown
  height?: unknown
  data?: unknown
  rawValueToMeters?: unknown
  normDepthBufferFromNormView?: { matrix?: unknown } | null
}
export type XRFrameLike = {
  getViewerPose(referenceSpace: XRReferenceSpaceLike): XRViewerPoseLike | null
  getHitTestResults?: (source: XRHitTestSourceLike) => readonly XRHitTestResultLike[]
  getPose?: (space: XRReferenceSpaceLike, baseSpace: XRReferenceSpaceLike) => XRPoseLike | null
  getDepthInformation?: (view: XRViewLike) => XRCPUDepthInformationLike | null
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
  /** Set by the browser only when `depth-sensing` was granted. */
  depthUsage?: string
  depthDataFormat?: string
  inputSources?: Iterable<XRInputSourceLike>
  /** WebXR persistent anchors (#220). Absent on runtimes that keep anchors for one session only. */
  persistentAnchors?: readonly string[]
  restorePersistentAnchor?: (handle: string) => Promise<XRAnchorLike>
  deletePersistentAnchor?: (handle: string) => Promise<void>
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
export type XRDepthSensingInitLike = { usagePreference: string[]; dataFormatPreference: string[] }
export type XRSessionInitLike = {
  requiredFeatures: string[]
  optionalFeatures?: string[]
  depthSensing?: XRDepthSensingInitLike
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

/**
 * Capabilities that shape the session request. `depthSensing` is true only when the browser exposes the WebXR
 * depth-sensing CPU interface (the hook checks for `XRCPUDepthInformation`), so depth is never asked of a browser that
 * cannot hand it back in a form the adapter uses.
 */
export type PhoneARSessionCaps = { depthSensing?: boolean }

/**
 * The depth request: CPU-optimised only (the adapter uploads the buffer itself), in the two formats it can decode.
 * ASSUMPTION: Chrome for Android accepts these enum values; 'unsigned-short' is left out because a browser that does
 * not know an enum value rejects the whole session request.
 */
export const PHONE_AR_DEPTH_SENSING: XRDepthSensingInitLike = {
  usagePreference: ['cpu-optimized'],
  dataFormatPreference: ['luminance-alpha', 'float32'],
}

/**
 * The WebXR feature lists for a session request. The caller adds the DOM overlay root. Floating asks for nothing
 * optional. Placement modes may also ask for optional depth sensing (#219), only when the browser exposes it: occlusion
 * matters only once Otto sits in the room, and a viewer-relative plane is never hidden behind the room.
 */
export function phoneARSessionInit(
  mode: PhoneARPlacementMode,
  caps: PhoneARSessionCaps = {},
): { requiredFeatures: string[]; optionalFeatures?: string[]; depthSensing?: XRDepthSensingInitLike } {
  if (mode === 'floating') return { requiredFeatures: ['dom-overlay'] }
  const optionalFeatures = ['local', 'hit-test', 'anchors', 'hand-tracking']
  if (!caps.depthSensing) return { requiredFeatures: ['dom-overlay'], optionalFeatures }
  return {
    requiredFeatures: ['dom-overlay'],
    optionalFeatures: [...optionalFeatures, 'depth-sensing'],
    depthSensing: {
      usagePreference: [...PHONE_AR_DEPTH_SENSING.usagePreference],
      dataFormatPreference: [...PHONE_AR_DEPTH_SENSING.dataFormatPreference],
    },
  }
}

// ---- Depth occlusion (#219) ----

export type PhoneARDepthFormat = 'luminance-alpha' | 'float32'
/** 'unavailable': not granted or not usable. 'active': occluding with fresh depth. 'paused': granted, but no usable depth lately. */
export type PhoneARDepthOcclusion = 'unavailable' | 'active' | 'paused'
/** One view's validated depth buffer, ready to upload. It lives for one frame and is never kept or sent. */
export type PhoneARDepthSample = {
  format: PhoneARDepthFormat
  width: number
  height: number
  data: ArrayBuffer
  rawValueToMeters: number
  /** Normalized view coordinates (origin top left) to normalized depth-buffer coordinates, column-major. */
  uvTransform: Float32Array
}

/** Frames of missing or invalid depth after which occlusion stops and Otto is drawn in front again (about half a second). */
export const PHONE_AR_DEPTH_MAX_STALE_FRAMES = 30
/** Largest depth buffer accepted per side; phone runtimes report buffers of a few hundred pixels. */
export const PHONE_AR_DEPTH_MAX_SIDE = 4096
/** Half-width in metres of the soft edge where a real surface meets Otto's plane. */
export const PHONE_AR_DEPTH_EDGE_METERS = 0.04

const DEPTH_FORMATS: readonly PhoneARDepthFormat[] = ['luminance-alpha', 'float32']

export function phoneARDepthBytesPerPixel(format: PhoneARDepthFormat): number {
  return format === 'float32' ? 4 : 2
}

/**
 * The format the adapter can use from a granted session, or null. Depth counts only when the session granted
 * `depth-sensing` with CPU-optimised usage and a format the adapter decodes; anything else falls back to no occlusion.
 */
export function phoneARDepthFormat(
  session: Pick<XRSessionCoreLike, 'enabledFeatures' | 'depthUsage' | 'depthDataFormat'> | null,
): PhoneARDepthFormat | null {
  if (!session?.enabledFeatures?.has('depth-sensing')) return null
  if (session.depthUsage !== 'cpu-optimized') return null
  const format = session.depthDataFormat
  return DEPTH_FORMATS.find(item => item === format) ?? null
}

/**
 * Checks one view's depth information and returns it in a shape safe to upload, or null when it is absent,
 * malformed or the wrong size. Nothing about the buffer is trusted: a short buffer would make the upload throw.
 */
export function phoneARDepthSample(
  info: XRCPUDepthInformationLike | null | undefined,
  format: PhoneARDepthFormat,
): PhoneARDepthSample | null {
  if (!info) return null
  const { width, height, data, rawValueToMeters } = info
  if (typeof width !== 'number' || typeof height !== 'number') return null
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null
  if (width <= 0 || height <= 0 || width > PHONE_AR_DEPTH_MAX_SIDE || height > PHONE_AR_DEPTH_MAX_SIDE) return null
  if (typeof rawValueToMeters !== 'number' || !Number.isFinite(rawValueToMeters) || rawValueToMeters <= 0) return null
  if (!(data instanceof ArrayBuffer)) return null
  if (data.byteLength !== width * height * phoneARDepthBytesPerPixel(format)) return null
  const matrix = info.normDepthBufferFromNormView?.matrix
  if (!(matrix instanceof Float32Array) || !isValidPhoneARPose(matrix)) return null
  return { format, width, height, data, rawValueToMeters, uvTransform: new Float32Array(matrix) }
}

/** Counts frames since the last usable depth sample; a usable sample resets it. */
export function phoneARDepthMissingFrames(previous: number, gotSample: boolean): number {
  return gotSample ? 0 : Math.min(previous + 1, PHONE_AR_DEPTH_MAX_STALE_FRAMES + 1)
}

/** The occlusion state for the overlay and renderer. A short gap keeps the last depth so Otto does not flicker. */
export function phoneARDepthOcclusion(format: PhoneARDepthFormat | null, missingFrames: number): PhoneARDepthOcclusion {
  if (!format) return 'unavailable'
  return missingFrames <= PHONE_AR_DEPTH_MAX_STALE_FRAMES ? 'active' : 'paused'
}

/**
 * Maps a point in the WebGL viewport (origin bottom left, 0..1) to depth-buffer coordinates. The shader does the same
 * sum; this copy exists so the convention is tested.
 * ASSUMPTION: WebXR normalized view coordinates have their origin at the top left, as in the depth-sensing
 * specification's examples, so the viewport's y is flipped before the transform. Only a real device can confirm it.
 */
export function phoneARDepthUv(uvTransform: Float32Array, viewportX: number, viewportY: number): [number, number] {
  const x = viewportX
  const y = 1 - viewportY
  return [
    uvTransform[0] * x + uvTransform[4] * y + uvTransform[12],
    uvTransform[1] * x + uvTransform[5] * y + uvTransform[13],
  ]
}

/** Decodes one raw depth value to metres, as the shader does: luminance-alpha is a little-endian 16-bit integer. */
export function phoneARDepthMeters(sample: PhoneARDepthSample, column: number, row: number): number {
  const index = row * sample.width + column
  if (sample.format === 'float32') return new Float32Array(sample.data)[index] * sample.rawValueToMeters
  const bytes = new Uint8Array(sample.data)
  return (bytes[index * 2] + bytes[index * 2 + 1] * 256) * sample.rawValueToMeters
}

/**
 * How much of Otto shows at one pixel: 1 when the real surface is behind his plane, 0 when it is clearly in front,
 * with a soft edge between. A depth of 0 means "no reading" and hides nothing. Mirrors the presentation shader.
 */
export function phoneARDepthVisibility(realMeters: number, ottoMeters: number): number {
  if (!(realMeters > 0) || !Number.isFinite(realMeters)) return 1
  const edge = PHONE_AR_DEPTH_EDGE_METERS
  const t = Math.min(1, Math.max(0, (realMeters - ottoMeters + edge) / (2 * edge)))
  return t * t * (3 - 2 * t)
}

// Saved placement (#220). A visitor may ask Otto to come back to a placed spot. Only where the runtime offers WebXR
// persistent anchors, only after that explicit press, and only the runtime's opaque handle is kept: never a pose, a
// camera frame, depth, a room mesh, a label or a location. Everywhere else an anchor lives for one AR session.

/** The placement modes that can be saved: floating Otto is viewer-relative and has no spot. */
export type PhoneARSavedMode = Exclude<PhoneARPlacementMode, 'floating'>

/**
 * What is kept on this device. `forget` marks a handle the visitor cleared outside a session: the runtime still holds
 * it, so it is deleted at the next session that can, and the record is never restored.
 */
export type PhoneARSavedPlacement = {
  v: 1
  handle: string
  mode: PhoneARSavedMode
  savedAt: number
  forget?: true
}

/**
 * A saved spot is restorable for 30 days. After that it reads as a `forget` mark for 30 more days, so a session that can
 * delete the handle from the runtime does; then the record is dropped whatever happened.
 */
export const PHONE_AR_PLACEMENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
export const PHONE_AR_PLACEMENT_FORGET_MS = 2 * PHONE_AR_PLACEMENT_RETENTION_MS

/** How long a saved spot may take to come back before Otto gives up and opens floating. */
export const PHONE_AR_RESTORE_TIMEOUT_MS = 10_000

/** RFC 9562 text form, which the Anchors Module requires of a persistent handle. Anything else is not stored. */
const HANDLE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isPhoneARAnchorHandle(value: unknown): value is string {
  return typeof value === 'string' && HANDLE_PATTERN.test(value)
}

/** Whether this session can restore and delete persistent anchors. Both are needed: a spot that can't be cleared is not saved. */
export function supportsPhoneARPersistence(
  session: Pick<XRSessionCoreLike, 'restorePersistentAnchor' | 'deletePersistentAnchor'> | null,
): boolean {
  return typeof session?.restorePersistentAnchor === 'function' && typeof session.deletePersistentAnchor === 'function'
}

/** Whether the visitor can be offered "Remember this spot" for this anchor in this session. */
export function canSavePhoneARPlacement(
  anchor: Pick<XRAnchorLike, 'requestPersistentHandle'> | null,
  session: Pick<XRSessionCoreLike, 'restorePersistentAnchor' | 'deletePersistentAnchor'> | null,
): boolean {
  return typeof anchor?.requestPersistentHandle === 'function' && supportsPhoneARPersistence(session)
}

/** The record to store: exactly these fields, so nothing else about the room can ride along. */
export function phoneARSavedPlacement(handle: string, mode: PhoneARSavedMode, now: number): PhoneARSavedPlacement | null {
  if (!isPhoneARAnchorHandle(handle) || !Number.isFinite(now)) return null
  return { v: 1, handle, mode, savedAt: Math.floor(now) }
}

export function serializePhoneARSavedPlacement(record: PhoneARSavedPlacement): string {
  const { v, handle, mode, savedAt, forget } = record
  return JSON.stringify(forget ? { v, handle, mode, savedAt, forget } : { v, handle, mode, savedAt })
}

/**
 * Reads a stored record. Anything malformed or from the future reads as nothing saved. A record past its retention reads
 * as a `forget` mark, so its handle is still deleted from the runtime, and as nothing once the mark has expired too.
 */
export function parsePhoneARSavedPlacement(text: string | null, now: number): PhoneARSavedPlacement | null {
  if (text === null) return null
  let value: unknown
  try { value = JSON.parse(text) } catch { return null }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (record.v !== 1 || !isPhoneARAnchorHandle(record.handle)) return null
  if (record.mode !== 'surface' && record.mode !== 'object') return null
  const savedAt = record.savedAt
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt > now + 60_000) return null
  if (now - savedAt > PHONE_AR_PLACEMENT_FORGET_MS) return null
  if (record.forget !== undefined && record.forget !== true) return null
  const forget = record.forget === true || now - savedAt > PHONE_AR_PLACEMENT_RETENTION_MS
  return { v: 1, handle: record.handle, mode: record.mode, savedAt, ...(forget ? { forget: true as const } : {}) }
}

/** Whether a stored record is one the visitor still has saved (not one waiting to be deleted). */
export function isPhoneARPlacementSaved(record: PhoneARSavedPlacement | null): record is PhoneARSavedPlacement {
  return record !== null && record.forget !== true
}

/**
 * What to do with a saved spot when a placement session starts.
 * - `none`: nothing saved for this mode; aim and place as usual.
 * - `restore`: ask the runtime for the anchor.
 * - `unsupported`: this runtime can't restore persistent anchors.
 * - `missing`: the runtime no longer lists the handle (it expired or was evicted).
 */
export type PhoneARRestorePlan = 'none' | 'restore' | 'unsupported' | 'missing'

export function phoneARRestorePlan(
  record: PhoneARSavedPlacement | null,
  mode: PhoneARPlacementMode,
  session: Pick<XRSessionCoreLike, 'persistentAnchors' | 'restorePersistentAnchor' | 'deletePersistentAnchor'>,
): PhoneARRestorePlan {
  if (!isPhoneARPlacementSaved(record) || record.mode !== mode) return 'none'
  if (!supportsPhoneARPersistence(session)) return 'unsupported'
  const listed = session.persistentAnchors
  if (Array.isArray(listed) && !listed.includes(record.handle)) return 'missing'
  return 'restore'
}

/** The notice after a saved spot could not be restored. Otto opens floating, and the saved spot has been cleared. */
export function phoneARRestoreFailureNotice(plan: PhoneARRestorePlan, error?: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  const reason = plan === 'unsupported'
    ? 'This browser can no longer restore saved spots'
    : plan === 'missing'
      ? 'The browser no longer has the spot you saved'
      : name === 'NotAllowedError' || name === 'SecurityError'
        ? 'The browser did not allow Otto to restore the spot you saved'
        : 'The spot you saved could not be found'
  return `${reason}, so Otto opened in floating mode. The saved spot is cleared; exit and place Otto again to pick a new one.`
}

/** The notice after "Remember this spot" failed. Otto stays where he is for this session. */
export function phoneARSaveFailureNotice(error?: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  return name === 'NotAllowedError' || name === 'SecurityError'
    ? 'The browser did not allow saving this spot. Otto stays here for this AR session only.'
    : 'This spot could not be saved. Otto stays here for this AR session only.'
}

// ---- Frame timing for device measurement (#221) ----

/** The recent window the lab's frame readout summarises. Long enough to smooth a hiccup, short enough to follow a mode change. */
export const PHONE_AR_FRAME_WINDOW_MS = 10_000
/** A frame longer than this missed a 30 fps budget. */
export const PHONE_AR_SLOW_FRAME_MS = 1000 / 30

export type PhoneARFrameSummary = {
  /** Frames in the recent window. */
  frames: number
  /** Average frames per second over the recent window. */
  fps: number
  /** Median and 95th-percentile frame time over the recent window, in milliseconds. */
  p50Ms: number
  p95Ms: number
  /** The longest frame in the recent window, in milliseconds. */
  maxMs: number
  /** Frames in the recent window that took longer than PHONE_AR_SLOW_FRAME_MS. */
  slowFrames: number
  /** Seconds since the first frame of this session, and the average fps over all of it (sustained performance). */
  sessionSeconds: number
  sessionFps: number
}

export type PhoneARFrameTimer = {
  /** Records one XR frame, by the timestamp the runtime passed to the frame callback. */
  add(timeMs: number): void
  /** The current summary, or null before two frames. */
  summary(): PhoneARFrameSummary | null
  /** Forgets every frame, for a new session. */
  reset(): void
}

function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

/**
 * Frame timing for measuring a device (#221): the gaps between XR frame timestamps over a recent window, plus a count
 * since the session began. Timestamps only; nothing about the camera, the room or the pose is kept.
 */
export function createPhoneARFrameTimer(windowMs: number = PHONE_AR_FRAME_WINDOW_MS): PhoneARFrameTimer {
  let times: number[] = []
  let first: number | null = null
  let last: number | null = null
  let total = 0
  return {
    add(timeMs) {
      if (!Number.isFinite(timeMs) || (last !== null && timeMs <= last)) return
      if (first === null) first = timeMs
      last = timeMs
      total += 1
      times.push(timeMs)
      const from = timeMs - windowMs
      let drop = 0
      while (drop < times.length - 1 && times[drop] < from) drop += 1
      if (drop > 0) times = times.slice(drop)
    },
    summary() {
      if (times.length < 2 || first === null || last === null) return null
      const gaps = times.slice(1).map((t, i) => t - times[i])
      const sorted = [...gaps].sort((a, b) => a - b)
      const span = times[times.length - 1] - times[0]
      const sessionMs = last - first
      return {
        frames: gaps.length,
        fps: (gaps.length * 1000) / span,
        p50Ms: percentile(sorted, 0.5),
        p95Ms: percentile(sorted, 0.95),
        maxMs: sorted[sorted.length - 1],
        slowFrames: gaps.filter(gap => gap > PHONE_AR_SLOW_FRAME_MS).length,
        sessionSeconds: sessionMs / 1000,
        sessionFps: sessionMs > 0 ? ((total - 1) * 1000) / sessionMs : 0,
      }
    },
    reset() {
      times = []
      first = null
      last = null
      total = 0
    },
  }
}

/** One line for the lab's AR overlay, e.g. "58.9 fps (10 s) · p95 18.2 ms · max 41.0 ms · 3 slow · 59.6 fps over 2 min". */
export function phoneARFrameLine(summary: PhoneARFrameSummary | null): string {
  if (!summary) return 'Measuring frames…'
  const over = summary.sessionSeconds >= 120
    ? `${Math.round(summary.sessionSeconds / 60)} min`
    : `${Math.round(summary.sessionSeconds)} s`
  return `${summary.fps.toFixed(1)} fps (10 s) · p50 ${summary.p50Ms.toFixed(1)} ms · p95 ${summary.p95Ms.toFixed(1)} ms`
    + ` · max ${summary.maxMs.toFixed(1)} ms · ${summary.slowFrames} slow · ${summary.sessionFps.toFixed(1)} fps over ${over}`
}
