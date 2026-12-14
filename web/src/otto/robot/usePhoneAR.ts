import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { STORAGE_PREFIX } from '../../otto.config'
import { readStoredText, useStoredValue, writeStoredText } from '../storage'
import {
  PHONE_AR_RESTORE_TIMEOUT_MS, canSavePhoneARPlacement, isPhoneARPlacementSaved, parsePhoneARSavedPlacement, phoneARRestoreFailureNotice,
  phoneARRestorePlan, phoneARSavedPlacement, phoneARSaveFailureNotice, serializePhoneARSavedPlacement,
  supportsPhoneARPersistence, type PhoneARSavedMode, type PhoneARSavedPlacement,
  createPhoneARFrameTimer, type PhoneARFrameSummary, type PhoneARFrameTimer,
  PHONE_AR_DEPTH_EDGE_METERS, PHONE_AR_DEPTH_MAX_STALE_FRAMES, PHONE_AR_FLOATING_MODEL, disposePhoneARResources,
  isHandSelectEvent, isValidPhoneARPose, multiply4, phoneARDepthFormat, phoneARDepthMissingFrames,
  phoneARDepthOcclusion, phoneARDepthSample, phoneARErrorMessage, phoneARHandInput, phoneARPlacementMatrix,
  phoneARSessionInit, supportsPhoneAR, supportsPhoneARAnchors, supportsPhoneARHitTest,
  type PhoneARDepthFormat, type PhoneARDepthOcclusion, type PhoneARDepthSample,
  type PhoneARHandInput, type PhoneARPhase, type PhoneARPlacementMode, type XRAnchorLike,
  type XRFrameCallback, type XRFrameLike, type XRHitTestResultLike, type XRHitTestSourceLike,
  type XRReferenceSpaceLike, type XRSessionCoreLike, type XRSessionInitLike, type XRSupportProbeLike, type XRViewLike,
  type XRWebGLLayerConstructor, type XRWebGLLayerLike,
} from './phoneAR'

// The pure rules live in phoneAR.ts (core, D-13); re-exported so existing imports keep working.
export * from './phoneAR'

export type XRSessionLike = XRSessionCoreLike & {
  requestAnimationFrame(callback: XRFrameCallback): number
}
export type XRSystemLike = XRSupportProbeLike & {
  requestSession(mode: 'immersive-ar', init: XRSessionInitLike): Promise<XRSessionLike>
}
type XRNavigator = Navigator & { xr?: XRSystemLike }
type XRCompatibleContext = WebGL2RenderingContext & { makeXRCompatible?: () => Promise<void> }

/**
 * Where a saved AR spot is kept (#220): only the runtime's opaque anchor handle, the mode and when it was saved. Never a
 * pose, frame, depth, mesh, label or location. See `PhoneARSavedPlacement` for the retention rule.
 */
export const PHONE_AR_PLACEMENT_KEY = `${STORAGE_PREFIX}:ar-placement`

/** The current placement and "Remember this spot": not offered, offered, being saved, or the saved spot. */
export type PhoneARPlacementSave = 'unavailable' | 'available' | 'saving' | 'saved'

const readSavedPlacement = () => parsePhoneARSavedPlacement(readStoredText(PHONE_AR_PLACEMENT_KEY), Date.now())
const parseSavedPlacementText = (text: string) => parsePhoneARSavedPlacement(text, Date.now())
const writeSavedPlacement = (record: PhoneARSavedPlacement | null) =>
  writeStoredText(PHONE_AR_PLACEMENT_KEY, record ? serializePhoneARSavedPlacement(record) : null)

export type PhoneARControls = {
  supported: boolean | null
  phase: PhoneARPhase
  error: string | null
  capturing: boolean
  placementMode: PhoneARPlacementMode
  hasPlacementHit: boolean
  placed: boolean
  placementNotice: string | null
  handInput: PhoneARHandInput
  /** Whether real surfaces can hide a placed Otto (#219). Depth stays in this tab's memory for one frame. */
  depthOcclusion: PhoneARDepthOcclusion
  /** The mode of the spot the visitor saved on this device, or null (#220). */
  savedPlacement: PhoneARSavedMode | null
  /** True while a saved spot is being restored: aiming is paused until it comes back or Otto opens floating (#220). */
  restoringPlacement: boolean
  /** Whether the current placement can be, is being, or has been saved (#220). */
  placementSave: PhoneARPlacementSave
  /** Saves the current placement's persistent anchor handle, after the visitor's press only. */
  savePlacement: () => void
  /** Forgets the saved spot, in or out of an AR session. */
  forgetSavedPlacement: () => void
  /** Frame timing of the running session, refreshed about once a second; null unless `frameTiming` was asked for (#221). */
  frameSummary: PhoneARFrameSummary | null
  /** Whether this hook times frames at all (`frameTiming`), so the overlay shows the readout only in the lab. */
  frameTiming: boolean
  canvasRef: RefObject<HTMLCanvasElement | null>
  overlayRootRef: RefObject<HTMLDivElement | null>
  captureRobotFrame: (source: HTMLCanvasElement) => void
  start: (mode?: PhoneARPlacementMode) => Promise<void>
  confirmPlacement: () => void
  reposition: () => void
  returnToFloating: () => void
  exit: () => void
}

/** Depth for one frame: the granted format, and whether a placed Otto should be occluded this frame. */
type PhoneARDepthInput = { format: PhoneARDepthFormat; occlude: boolean }

type PhoneARRenderer = {
  /** Draws one frame and returns the depth occlusion state it worked out ('unavailable' without depth input). */
  draw: (
    frame: XRFrameLike,
    referenceSpace: XRReferenceSpaceLike,
    layer: XRWebGLLayerLike,
    snapshot: HTMLCanvasElement,
    textureDirty: boolean,
    modelMatrix: Float32Array | null,
    depth: PhoneARDepthInput | null,
  ) => PhoneARDepthOcclusion
  dispose: () => void
}

/** Reads one view's CPU depth, or null. The browser throws when depth is not ready for this frame; that is a gap, not an error. */
function readDepth(frame: XRFrameLike, view: XRViewLike, format: PhoneARDepthFormat): PhoneARDepthSample | null {
  if (typeof frame.getDepthInformation !== 'function') return null
  try {
    return phoneARDepthSample(frame.getDepthInformation(view), format)
  } catch {
    return null
  }
}

/** True when the browser exposes the WebXR depth-sensing CPU interface the adapter reads. */
function browserExposesDepthSensing(): boolean {
  return typeof window !== 'undefined' &&
    typeof (window as Window & { XRCPUDepthInformation?: unknown }).XRCPUDepthInformation === 'function'
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Could not allocate an AR shader.')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const detail = gl.getShaderInfoLog(shader) || 'unknown shader error'
    gl.deleteShader(shader)
    throw new Error('Could not compile the AR presentation shader: ' + detail)
  }
  return shader
}

/** Draw the existing Otto canvas as a transparent plane; this is a presentation adapter, not another robot. */
function createPhoneARRenderer(gl: WebGL2RenderingContext): PhoneARRenderer {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, [
    '#version 300 es',
    'in vec3 aPosition;',
    'in vec2 aUv;',
    'uniform mat4 uProjection;',
    'uniform mat4 uModelView;',
    'out vec2 vUv;',
    'out float vViewDepth;',
    'void main() {',
    '  vUv = aUv;',
    '  vec4 viewPosition = uModelView * vec4(aPosition, 1.0);',
    '  vViewDepth = -viewPosition.z;',
    '  gl_Position = uProjection * viewPosition;',
    '}',
  ].join('\n'))
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D uOtto;',
    // Depth occlusion (#219). uDepthMode: 0 off, 1 luminance-alpha (16-bit little-endian), 2 float32.
    'uniform sampler2D uDepth;',
    'uniform int uDepthMode;',
    'uniform float uRawToMeters;',
    'uniform float uDepthEdge;',
    'uniform mat4 uDepthUv;',
    'uniform vec4 uViewport;',
    'in vec2 vUv;',
    'in float vViewDepth;',
    'out vec4 outColor;',
    'void main() {',
    '  vec4 color = texture(uOtto, vUv);',
    '  if (uDepthMode != 0) {',
    '    vec2 view = (gl_FragCoord.xy - uViewport.xy) / uViewport.zw;',
    // Same sum as phoneARDepthUv: normalized view coordinates start at the top left, so y is flipped.
    '    vec2 uv = (uDepthUv * vec4(view.x, 1.0 - view.y, 0.0, 1.0)).xy;',
    '    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {',
    '      vec4 texel = texture(uDepth, uv);',
    '      float raw = uDepthMode == 1 ? dot(texel.ra, vec2(255.0, 65280.0)) : texel.r;',
    '      float real = raw * uRawToMeters;',
    // Same curve as phoneARDepthVisibility: no reading (0) hides nothing.
    '      if (real > 0.0) color.a *= smoothstep(-uDepthEdge, uDepthEdge, real - vViewDepth);',
    '    }',
    '  }',
    '  outColor = color;',
    '}',
  ].join('\n'))
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    throw new Error('Could not allocate the AR presentation program.')
  }
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.bindAttribLocation(program, 0, 'aPosition')
  gl.bindAttribLocation(program, 1, 'aUv')
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const detail = gl.getProgramInfoLog(program) || 'unknown program error'
    gl.deleteProgram(program)
    throw new Error('Could not link the AR presentation program: ' + detail)
  }

  const vertices = new Float32Array([
    -0.42, -0.315, 0, 0, 0,
     0.42, -0.315, 0, 1, 0,
    -0.42,  0.315, 0, 0, 1,
     0.42,  0.315, 0, 1, 1,
  ])
  const buffer = gl.createBuffer()
  const texture = gl.createTexture()
  const depthTexture = gl.createTexture()
  if (!buffer || !texture || !depthTexture) {
    if (buffer) gl.deleteBuffer(buffer)
    if (texture) gl.deleteTexture(texture)
    if (depthTexture) gl.deleteTexture(depthTexture)
    gl.deleteProgram(program)
    throw new Error('Could not allocate the AR presentation resources.')
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]))

  // The depth texture lives on unit 1, nearest-sampled: depth must not be blended across an object's edge, and
  // float textures are not filterable without an extension.
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, depthTexture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  // A 1x1 "no reading" (0) placeholder: the sampler is active on every draw, and an empty texture is not renderable.
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, 1, 1, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0]))
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)

  const projectionLocation = gl.getUniformLocation(program, 'uProjection')
  const modelViewLocation = gl.getUniformLocation(program, 'uModelView')
  const textureLocation = gl.getUniformLocation(program, 'uOtto')
  const depthLocation = gl.getUniformLocation(program, 'uDepth')
  const depthModeLocation = gl.getUniformLocation(program, 'uDepthMode')
  const rawToMetersLocation = gl.getUniformLocation(program, 'uRawToMeters')
  const depthEdgeLocation = gl.getUniformLocation(program, 'uDepthEdge')
  const depthUvLocation = gl.getUniformLocation(program, 'uDepthUv')
  const viewportLocation = gl.getUniformLocation(program, 'uViewport')
  gl.useProgram(program)
  gl.uniform1i(textureLocation, 0)
  gl.uniform1i(depthLocation, 1)
  gl.uniform1i(depthModeLocation, 0)
  gl.uniform1f(depthEdgeLocation, PHONE_AR_DEPTH_EDGE_METERS)

  // The last uploaded depth, reused through a short gap so Otto does not flicker. Only this frame-loop holds it.
  let depthLoaded: PhoneARDepthSample | null = null
  let depthMissingFrames = PHONE_AR_DEPTH_MAX_STALE_FRAMES + 1
  const uploadDepth = (sample: PhoneARDepthSample) => {
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, depthTexture)
    // Depth rows are stored top row first and sampled with the buffer's own coordinates: no flip. Rows of a 2-byte
    // format need not be 4-byte aligned.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    if (sample.format === 'float32') {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, sample.width, sample.height, 0, gl.RED, gl.FLOAT,
        new Float32Array(sample.data))
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, sample.width, sample.height, 0, gl.LUMINANCE_ALPHA,
        gl.UNSIGNED_BYTE, new Uint8Array(sample.data))
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1)
    gl.activeTexture(gl.TEXTURE0)
    depthLoaded = sample
  }
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)

  return {
    draw(frame, referenceSpace, layer, snapshot, textureDirty, modelMatrix, depth) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer)
      gl.clearColor(0, 0, 0, 0)
      if (textureDirty && snapshot.width > 0 && snapshot.height > 0) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot)
      }
      const pose = frame.getViewerPose(referenceSpace)
      const samples = depth && pose ? pose.views.map(view => readDepth(frame, view, depth.format)) : []
      depthMissingFrames = phoneARDepthMissingFrames(depthMissingFrames, samples.some(Boolean))
      const occlusion = phoneARDepthOcclusion(depth?.format ?? null, depthMissingFrames)
      if (occlusion !== 'active') depthLoaded = null
      if (!pose) {
        gl.clear(gl.COLOR_BUFFER_BIT)
        return occlusion
      }
      gl.useProgram(program)
      for (const [index, view] of pose.views.entries()) {
        const viewport = layer.getViewport(view)
        if (!viewport) continue
        const sample = samples[index]
        if (sample) uploadDepth(sample)
        const occluding = occlusion === 'active' && depth?.occlude === true ? depthLoaded : null
        gl.uniform1i(depthModeLocation, occluding ? (occluding.format === 'float32' ? 2 : 1) : 0)
        if (occluding) {
          gl.uniform1f(rawToMetersLocation, occluding.rawValueToMeters)
          gl.uniformMatrix4fv(depthUvLocation, false, occluding.uvTransform)
          gl.uniform4f(viewportLocation, viewport.x, viewport.y, viewport.width, viewport.height)
        }
        gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height)
        gl.enable(gl.SCISSOR_TEST)
        gl.scissor(viewport.x, viewport.y, viewport.width, viewport.height)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.disable(gl.SCISSOR_TEST)
        const viewModel = multiply4(view.transform.inverse.matrix, modelMatrix ?? PHONE_AR_FLOATING_MODEL)
        gl.uniformMatrix4fv(projectionLocation, false, view.projectionMatrix)
        gl.uniformMatrix4fv(modelViewLocation, false, viewModel)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      return occlusion
    },
    dispose() {
      depthLoaded = null
      gl.deleteTexture(depthTexture)
      gl.deleteTexture(texture)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    },
  }
}

/**
 * Phone AR is an opt-in presentation path. The existing WebGL2 robot remains the source image and all robot state
 * remains in the existing kit; only the image is placed on a viewer-relative WebXR plane.
 */
const LOST_HIT_NOTICE = 'No valid surface or target pose was detected. Aim again and retry.'

export type PhoneAROptions = {
  /** Time each XR frame for device measurement (#221). The lab turns this on; the app leaves it off. */
  frameTiming?: boolean
}

/** How often the frame summary is copied into React state, so timing never re-renders every frame. */
const FRAME_SUMMARY_EVERY_MS = 1000

export function usePhoneAR({ frameTiming = false }: PhoneAROptions = {}): PhoneARControls {
  const frameTimerRef = useRef<PhoneARFrameTimer | null>(null)
  if (frameTiming && !frameTimerRef.current) frameTimerRef.current = createPhoneARFrameTimer()
  if (!frameTiming) frameTimerRef.current = null
  const frameSummaryAtRef = useRef(0)
  const [frameSummary, setFrameSummary] = useState<PhoneARFrameSummary | null>(null)
  const [supported, setSupported] = useState<boolean | null>(null)
  const [phase, setPhaseState] = useState<PhoneARPhase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [placementMode, setPlacementMode] = useState<PhoneARPlacementMode>('floating')
  const [hasPlacementHit, setHasPlacementHit] = useState(false)
  const [placed, setPlaced] = useState(false)
  const [placementNotice, setPlacementNotice] = useState<string | null>(null)
  const [handInput, setHandInput] = useState<PhoneARHandInput>('unavailable')
  const [depthOcclusion, setDepthOcclusionState] = useState<PhoneARDepthOcclusion>('unavailable')
  const [storedPlacement] = useStoredValue<PhoneARSavedPlacement | null>(PHONE_AR_PLACEMENT_KEY, parseSavedPlacementText, null)
  const [placementSave, setPlacementSaveState] = useState<PhoneARPlacementSave>('unavailable')
  const placementSaveRef = useRef<PhoneARPlacementSave>('unavailable')
  /** The persistent handle of the anchor Otto is on now, once saved or restored. */
  const currentHandleRef = useRef<string | null>(null)
  const [restoringPlacement, setRestoringPlacement] = useState(false)
  const restoringRef = useRef(false)
  const depthOcclusionRef = useRef<PhoneARDepthOcclusion>('unavailable')
  const phaseRef = useRef<PhoneARPhase>('idle')
  const placementModeRef = useRef<PhoneARPlacementMode>('floating')
  const hasPlacementHitRef = useRef(false)
  const placedRef = useRef(false)
  const placeRequestedRef = useRef(false)
  const currentHitResultRef = useRef<XRHitTestResultLike | null>(null)
  const hitTestSourceRef = useRef<XRHitTestSourceLike | null>(null)
  const localSpaceRef = useRef<XRReferenceSpaceLike | null>(null)
  const anchorRef = useRef<XRAnchorLike | null>(null)
  const staticPlacementRef = useRef<Float32Array | null>(null)
  const placementVersionRef = useRef(0)
  const captureEnabledRef = useRef(false)
  const snapshotRef = useRef<HTMLCanvasElement | null>(null)
  const snapshotContextRef = useRef<CanvasRenderingContext2D | null>(null)
  const textureDirtyRef = useRef(false)
  const sessionRef = useRef<XRSessionLike | null>(null)
  const glRef = useRef<XRCompatibleContext | null>(null)
  const cleanupRef = useRef<((next: 'idle' | 'error', message?: string) => void) | null>(null)
  const generationRef = useRef(0)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRootRef = useRef<HTMLDivElement>(null)

  const updatePhase = useCallback((next: PhoneARPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  useEffect(() => {
    let live = true
    if (typeof navigator === 'undefined') {
      setSupported(false)
      return
    }
    const nav = navigator as XRNavigator
    void supportsPhoneAR(nav.xr, nav.userAgent).then(value => {
      if (live) setSupported(value)
    })
    return () => { live = false }
  }, [])

  const ensureSnapshot = useCallback(() => {
    let snapshot = snapshotRef.current
    if (!snapshot) {
      snapshot = document.createElement('canvas')
      snapshot.width = 1
      snapshot.height = 1
      snapshotRef.current = snapshot
      snapshotContextRef.current = snapshot.getContext('2d', { alpha: true })
    }
    return snapshot
  }, [])

  const captureRobotFrame = useCallback((source: HTMLCanvasElement) => {
    if (!captureEnabledRef.current || source.width <= 0 || source.height <= 0) return
    const snapshot = ensureSnapshot()
    const width = Math.min(1024, source.width)
    const height = Math.max(1, Math.round(source.height * width / source.width))
    if (snapshot.width !== width || snapshot.height !== height) {
      snapshot.width = width
      snapshot.height = height
    }
    const context = snapshotContextRef.current
    if (!context) return
    context.clearRect(0, 0, width, height)
    context.drawImage(source, 0, 0, width, height)
    textureDirtyRef.current = true
  }, [ensureSnapshot])

  // Called every frame; React state changes only when the state does, so the overlay is not re-rendered per frame.
  const setDepthOcclusion = useCallback((next: PhoneARDepthOcclusion) => {
    if (depthOcclusionRef.current === next) return
    depthOcclusionRef.current = next
    setDepthOcclusionState(next)
  }, [])

  const setPlacementSave = useCallback((next: PhoneARPlacementSave) => {
    placementSaveRef.current = next
    setPlacementSaveState(next)
  }, [])

  const setPlacementHit = useCallback((next: boolean) => {
    if (hasPlacementHitRef.current === next) return
    hasPlacementHitRef.current = next
    setHasPlacementHit(next)
    // The lost-hit notice says "aim again": once a hit is back it would contradict "Target found", so it goes.
    // This runs only on a miss-to-hit change, never per frame, so it adds no announcements while the phone moves.
    if (next) setPlacementNotice(current => current === LOST_HIT_NOTICE ? null : current)
  }, [])

  const clearPlacement = useCallback(() => {
    placementVersionRef.current += 1
    placeRequestedRef.current = false
    currentHitResultRef.current = null
    staticPlacementRef.current = null
    const anchor = anchorRef.current
    anchorRef.current = null
    try { anchor?.delete?.() } catch { /* an ended session owns final cleanup */ }
    currentHandleRef.current = null
    setPlacementSave('unavailable')
    placedRef.current = false
    setPlaced(false)
    setPlacementHit(false)
  }, [setPlacementHit, setPlacementSave])

  const confirmPlacement = useCallback(() => {
    if (placementModeRef.current !== 'floating' && hasPlacementHitRef.current && !placedRef.current) {
      placeRequestedRef.current = true
      setPlacementNotice('Placing Otto at the selected pose…')
    }
  }, [])

  const reposition = useCallback(() => {
    if (placementModeRef.current === 'floating') return
    clearPlacement()
    setPlacementNotice('Aim at the surface or target, then place Otto again.')
  }, [clearPlacement])

  const returnToFloating = useCallback(() => {
    clearPlacement()
    try { hitTestSourceRef.current?.cancel() } catch { /* the session may already have ended */ }
    hitTestSourceRef.current = null
    localSpaceRef.current = null
    placementModeRef.current = 'floating'
    setPlacementMode('floating')
    setDepthOcclusion('unavailable')
    setPlacementNotice('Otto is floating in front of you.')
  }, [clearPlacement, setDepthOcclusion])

  const savePlacement = useCallback(() => {
    const session = sessionRef.current
    const anchor = anchorRef.current
    const mode = placementModeRef.current
    if (!session || !anchor || mode === 'floating' || !placedRef.current) return
    if (placementSaveRef.current !== 'available' || !canSavePhoneARPlacement(anchor, session)) return
    const generation = generationRef.current
    const version = placementVersionRef.current
    const current = () => generationRef.current === generation && placementVersionRef.current === version &&
      sessionRef.current === session && anchorRef.current === anchor
    setPlacementSave('saving')
    void anchor.requestPersistentHandle!().then(async handle => {
      const record = phoneARSavedPlacement(handle, mode, Date.now())
      if (!current() || !record) {
        // The visitor moved on, or the runtime gave an id that is not a handle: keep nothing on either side.
        if (sessionRef.current === session) {
          await session.deletePersistentAnchor!(handle).catch(() => {})
        } else if (record && !readSavedPlacement()) {
          // The session ended first, so it can't delete the handle: mark it for the next session that can.
          writeSavedPlacement({ ...record, forget: true })
        }
        if (current()) {
          setPlacementSave('available')
          setPlacementNotice(phoneARSaveFailureNotice())
        }
        return
      }
      // One saved spot at a time. The new record is written first, so an exit mid-way never leaves the device pointing
      // at a handle the runtime has already dropped; the earlier handle is then deleted from the runtime too.
      const previous = readSavedPlacement()
      writeSavedPlacement(record)
      currentHandleRef.current = handle
      if (previous && previous.handle !== handle) void session.deletePersistentAnchor!(previous.handle).catch(() => {})
      setPlacementSave('saved')
      setPlacementNotice(`Spot saved. Next time you choose ${mode === 'surface'
        ? '"Place Otto on a surface"'
        : '"Attach Otto to a chosen target"'} on this device, Otto will try to come back here.`)
    }).catch(cause => {
      if (!current()) return
      setPlacementSave('available')
      setPlacementNotice(phoneARSaveFailureNotice(cause))
    })
  }, [setPlacementSave])

  const forgetSavedPlacement = useCallback(() => {
    const stored = readSavedPlacement()
    if (!isPhoneARPlacementSaved(stored)) {
      writeSavedPlacement(null)
      return
    }
    const session = sessionRef.current
    if (session && phaseRef.current === 'active' && supportsPhoneARPersistence(session)) {
      // deletePersistentAnchor also deletes the live anchor: Otto stays at the pose he has, for this session only.
      if (currentHandleRef.current === stored.handle) {
        anchorRef.current = null
        currentHandleRef.current = null
      }
      void session.deletePersistentAnchor!(stored.handle).catch(() => {})
      writeSavedPlacement(null)
    } else {
      // The runtime still holds the handle: mark it, so the next session that can deletes it and nothing restores it.
      writeSavedPlacement({ ...stored, forget: true })
    }
    if (placementSaveRef.current === 'saved') {
      setPlacementSave('unavailable')
      setPlacementNotice('The saved spot is forgotten. Otto stays here for this AR session only.')
    }
  }, [setPlacementSave])

  const exit = useCallback(() => {
    const session = sessionRef.current
    cleanupRef.current?.('idle')
    generationRef.current += 1
    if (session) void session.end().catch(() => {})
  }, [])

  useEffect(() => {
    const onPageHide = () => exit()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') exit()
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [exit])

  const start = useCallback(async (mode: PhoneARPlacementMode = 'floating') => {
    if (phaseRef.current === 'starting' || phaseRef.current === 'active') return
    if (supported !== true) return
    const nav = navigator as XRNavigator
    const xr = nav.xr
    const overlayRoot = overlayRootRef.current
    if (!xr || !overlayRoot) {
      updatePhase('error')
      setError('The AR interface is not available. Otto is still available in 2D.')
      return
    }
    placementModeRef.current = mode
    setPlacementMode(mode)
    placedRef.current = false
    placeRequestedRef.current = false
    staticPlacementRef.current = null
    currentHitResultRef.current = null
    currentHandleRef.current = null
    setPlacementSave('unavailable')
    setPlaced(false)
    setPlacementHit(false)
    frameTimerRef.current?.reset()
    frameSummaryAtRef.current = 0
    setFrameSummary(null)
    setPlacementNotice(mode === 'floating'
      ? null
      : mode === 'surface'
        ? 'Move your phone slowly to find a surface. The reticle appears when a hit is detected.'
        : 'Aim at the real-world target you choose. Otto will attach only to the pose you confirm.')

    const attempt = generationRef.current + 1
    generationRef.current = attempt
    let session: XRSessionLike | null = null
    let renderer: PhoneARRenderer | null = null
    let frameId: number | null = null
    let endedListener: ((event: Event) => void) | null = null
    let handListener: ((event: Event) => void) | null = null
    let inputListener: ((event: Event) => void) | null = null
    let localSpace: XRReferenceSpaceLike | null = null
    let restoreHandle: string | null = null
    let cleaned = false

    const cleanup = (next: 'idle' | 'error', message?: string) => {
      if (cleaned) return
      cleaned = true
      if (session && handListener) session.removeEventListener('select', handListener)
      if (session && inputListener) session.removeEventListener('inputsourceschange', inputListener)
      handListener = null
      inputListener = null
      disposePhoneARResources(session, frameId, endedListener, () => {
        renderer?.dispose()
        renderer = null
      }, hitTestSourceRef.current, anchorRef.current)
      hitTestSourceRef.current = null
      anchorRef.current = null
      currentHandleRef.current = null
      setPlacementSave('unavailable')
      restoringRef.current = false
      setRestoringPlacement(false)
      localSpaceRef.current = null
      staticPlacementRef.current = null
      currentHitResultRef.current = null
      placeRequestedRef.current = false
      placedRef.current = false
      placementModeRef.current = 'floating'
      setPlacementMode('floating')
      setPlaced(false)
      setPlacementHit(false)
      setPlacementNotice(null)
      setHandInput('unavailable')
      frameTimerRef.current?.reset()
      setFrameSummary(null)
      setDepthOcclusion('unavailable')
      if (snapshotRef.current && snapshotContextRef.current) {
        snapshotContextRef.current.clearRect(0, 0, snapshotRef.current.width, snapshotRef.current.height)
      }
      if (sessionRef.current === session) sessionRef.current = null
      if (cleanupRef.current === cleanup) cleanupRef.current = null
      captureEnabledRef.current = false
      setCapturing(false)
      textureDirtyRef.current = false
      if (generationRef.current === attempt) {
        setError(message ?? null)
        updatePhase(next)
      }
    }

    // The saved spot can't come back: open floating, say why. Same as the visitor's own Return to floating.
    const fallBackToFloating = (notice: string) => {
      returnToFloating()
      setPlacementNotice(notice)
    }

    cleanupRef.current = cleanup
    ensureSnapshot()
    captureEnabledRef.current = true
    setCapturing(true)
    setError(null)
    updatePhase('starting')

    try {
      // requestSession is deliberately called before the first await, while the visitor's tap is still active.
      const pendingSession = xr.requestSession('immersive-ar', {
        ...phoneARSessionInit(mode, { depthSensing: browserExposesDepthSensing() }),
        domOverlay: { root: overlayRoot },
      })
      session = await pendingSession
      if (generationRef.current !== attempt) {
        await session.end()
        cleanup('idle')
        return
      }
      sessionRef.current = session
      // Listen before the first asynchronous setup step. A browser can end the immersive session while
      // makeXRCompatible() is pending; invalidate the attempt so setup cannot continue and leak a renderer.
      endedListener = () => {
        cleanup('idle')
        generationRef.current += 1
      }
      session.addEventListener('end', endedListener)

      const canvas = canvasRef.current
      if (!canvas) throw new Error('AR canvas is unavailable.')
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false, stencil: false })
      if (!context) throw new Error('This browser could not create a WebGL2 AR context.')
      const gl = context as XRCompatibleContext
      glRef.current = gl
      if (!gl.makeXRCompatible) throw new Error('This browser does not expose WebXR-compatible WebGL.')
      await gl.makeXRCompatible()
      if (generationRef.current !== attempt) {
        await session.end()
        cleanup('idle')
        return
      }

      const Layer = (window as Window & { XRWebGLLayer?: XRWebGLLayerConstructor }).XRWebGLLayer
      if (!Layer) throw new Error('This browser does not expose the WebXR WebGL layer.')
      const layer = new Layer(session, gl, {
        alpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        framebufferScaleFactor: 0.8,
      })
      session.updateRenderState({ baseLayer: layer })
      const viewerSpace = await session.requestReferenceSpace('viewer')
      if (generationRef.current !== attempt) {
        await session.end()
        cleanup('idle')
        return
      }

      if (mode !== 'floating') {
        try {
          if (!supportsPhoneARHitTest(session)) throw new Error('This browser does not expose WebXR hit testing.')
          localSpace = await session.requestReferenceSpace('local')
          if (generationRef.current !== attempt) {
            await session.end().catch(() => {})
            cleanup('idle')
            return
          }
          const hitTestSource = await session.requestHitTestSource!({ space: viewerSpace })
          if (!hitTestSource || typeof hitTestSource.cancel !== 'function') {
            throw new Error('The browser did not provide a usable hit-test source.')
          }
          if (generationRef.current !== attempt) {
            hitTestSource.cancel()
            await session.end().catch(() => {})
            cleanup('idle')
            return
          }
          localSpaceRef.current = localSpace
          hitTestSourceRef.current = hitTestSource
        } catch {
          // The session may have ended while setup was pending: cleanup has already run, so do not
          // build a renderer or report 'active' for a dead session.
          if (cleaned || generationRef.current !== attempt) return
          placementModeRef.current = 'floating'
          setPlacementMode('floating')
          setPlacementNotice('Surface placement is unavailable in this browser. Otto has opened in floating mode instead.')
        }
      }

      if (placementModeRef.current !== 'floating') {
        // A saved spot (#220): restored only on a runtime with persistent anchors, and only for the mode it was saved in.
        const storedText = readStoredText(PHONE_AR_PLACEMENT_KEY)
        const stored = parsePhoneARSavedPlacement(storedText, Date.now())
        if (storedText !== null && stored === null) writeSavedPlacement(null) // expired or malformed: dropped
        if (stored?.forget && supportsPhoneARPersistence(session)) {
          await session.deletePersistentAnchor!(stored.handle).catch(() => {})
          writeSavedPlacement(null)
          if (generationRef.current !== attempt || cleaned) return
        }
        const plan = phoneARRestorePlan(stored, mode, session)
        if (plan === 'restore' && stored) {
          // Restored once the frame loop runs (below): a runtime may settle anchors only while frames are processed.
          restoreHandle = stored.handle
          restoringRef.current = true
          setRestoringPlacement(true)
          setPlacementNotice('Bringing Otto back to the spot you saved…')
        } else if (plan === 'unsupported' || plan === 'missing') {
          // The spot can't come back here: say so and open floating rather than guess a new place. A handle this runtime
          // can't reach is marked, not dropped, so a runtime that can still deletes it; a missing one is already gone.
          writeSavedPlacement(plan === 'unsupported' && stored ? { ...stored, forget: true } : null)
          fallBackToFloating(phoneARRestoreFailureNotice(plan))
        }
      }

      if (placementModeRef.current !== 'floating') {
        // Hand input is a capability-gated shortcut for the same confirm action the touch button performs.
        const active = session
        const refreshHandInput = () => { if (!cleaned) setHandInput(phoneARHandInput(active)) }
        inputListener = refreshHandInput
        handListener = event => { if (isHandSelectEvent(event)) confirmPlacement() }
        active.addEventListener('inputsourceschange', inputListener)
        active.addEventListener('select', handListener)
        refreshHandInput()
      }

      // Depth counts only in a placement mode that survived setup, and only in a format the renderer decodes.
      const depthFormat = placementModeRef.current !== 'floating' ? phoneARDepthFormat(session) : null

      renderer = createPhoneARRenderer(gl)
      updatePhase('active')

      const render: XRFrameCallback = (time, frame) => {
        if (generationRef.current !== attempt || cleaned || !session || !renderer) return
        const timer = frameTimerRef.current
        if (timer) {
          timer.add(time)
          if (time - frameSummaryAtRef.current >= FRAME_SUMMARY_EVERY_MS) {
            frameSummaryAtRef.current = time
            setFrameSummary(timer.summary())
          }
        }
        try {
          let modelMatrix: Float32Array | null = null
          if (placementModeRef.current !== 'floating' && localSpace && hitTestSourceRef.current && !placedRef.current &&
            !restoringRef.current) {
            const hit = frame.getHitTestResults?.(hitTestSourceRef.current)[0] ?? null
            const hitPose = hit?.getPose(localSpace) ?? null
            const poseMatrix = hitPose?.transform.matrix
            if (hit && poseMatrix && isValidPhoneARPose(poseMatrix)) {
              currentHitResultRef.current = hit
              setPlacementHit(true)
              if (placeRequestedRef.current) {
                placeRequestedRef.current = false
                const placementVersion = ++placementVersionRef.current
                staticPlacementRef.current = phoneARPlacementMatrix(poseMatrix)
                modelMatrix = staticPlacementRef.current
                placedRef.current = true
                setPlaced(true)
                setPlacementHit(false)
                setPlacementNotice('Otto is at the pose you selected.')
                if (supportsPhoneARAnchors(hit)) {
                  try {
                    const pendingAnchor = hit.createAnchor!()
                    void pendingAnchor.then(nextAnchor => {
                      if (generationRef.current !== attempt || cleaned || !placedRef.current ||
                        placementVersionRef.current !== placementVersion) {
                        try { nextAnchor.delete?.() } catch { /* the session is already gone */ }
                        return
                      }
                      try { anchorRef.current?.delete?.() } catch { /* the previous anchor is already gone */ }
                      anchorRef.current = nextAnchor
                      currentHandleRef.current = null
                      setPlacementSave(canSavePhoneARPlacement(nextAnchor, session) ? 'available' : 'unavailable')
                      setPlacementNotice(mode === 'surface'
                        ? 'Otto is anchored to the surface you selected.'
                        : 'Otto is attached to the target pose you selected.')
                    }).catch(() => {
                      if (generationRef.current === attempt && placedRef.current) {
                        setPlacementNotice('Anchor creation was unavailable; Otto stays at the selected pose for this AR session.')
                      }
                    })
                  } catch {
                    setPlacementNotice('Anchor creation was unavailable; Otto stays at the selected pose for this AR session.')
                  }
                } else {
                  setPlacementNotice('Anchors are unavailable; Otto stays at the selected pose for this AR session.')
                }
              }
            } else {
              currentHitResultRef.current = null
              setPlacementHit(false)
              if (placeRequestedRef.current) {
                placeRequestedRef.current = false
                setPlacementNotice(LOST_HIT_NOTICE)
              }
            }
          } else if (placedRef.current && localSpace) {
            const anchor = anchorRef.current
            if (anchor) {
              const anchorPose = frame.getPose?.(anchor.anchorSpace, localSpace) ?? null
              if (anchorPose && isValidPhoneARPose(anchorPose.transform.matrix)) {
                modelMatrix = phoneARPlacementMatrix(anchorPose.transform.matrix)
                // A restored spot has no hit-test pose behind it: keep its first tracked pose for frames without tracking.
                staticPlacementRef.current ??= modelMatrix
              }
            }
            modelMatrix = modelMatrix ?? staticPlacementRef.current
          }

          const snapshot = ensureSnapshot()
          // Hit-test poses and anchors are expressed in localSpace. Use the same base space for the viewer pose
          // when drawing a placed Otto; floating mode remains viewer-relative.
          const renderSpace = modelMatrix && localSpace ? localSpace : viewerSpace
          // Depth keeps being read while aiming so it is ready, but only a placed Otto is hidden by the room: the
          // floating plane is viewer-relative and must stay visible.
          const depth = depthFormat && placementModeRef.current !== 'floating'
            ? { format: depthFormat, occlude: modelMatrix !== null }
            : null
          const occlusion = renderer.draw(frame, renderSpace, layer, snapshot, textureDirtyRef.current, modelMatrix, depth)
          textureDirtyRef.current = false
          setDepthOcclusion(occlusion)
          frameId = session.requestAnimationFrame(render)
        } catch (cause) {
          const message = phoneARErrorMessage(cause)
          cleanup('error', message)
          if (session) void session.end().catch(() => {})
        }
      }
      frameId = session.requestAnimationFrame(render)

      if (restoreHandle) {
        const handle = restoreHandle
        const live = () => generationRef.current === attempt && !cleaned && sessionRef.current === session
        let timer: ReturnType<typeof setTimeout> | undefined
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('The saved spot did not come back in time.')), PHONE_AR_RESTORE_TIMEOUT_MS)
        })
        const restoring = session.restorePersistentAnchor!(handle)
        try {
          const anchor = await Promise.race([restoring, timeout])
          if (!live()) {
            try { anchor?.delete?.() } catch { /* the session is already gone */ }
            return
          }
          if (!anchor || typeof anchor !== 'object' || !anchor.anchorSpace) throw new Error('The runtime returned no anchor.')
          anchorRef.current = anchor
          currentHandleRef.current = handle
          placementVersionRef.current += 1
          placedRef.current = true
          setPlaced(true)
          setPlacementHit(false)
          setPlacementSave('saved')
          setPlacementNotice('Otto is back at the spot you saved.')
        } catch (cause) {
          // A restore that settles after the timeout must not track an anchor nobody uses.
          void restoring.then(anchor => { try { anchor?.delete?.() } catch { /* already gone */ } }, () => {})
          if (!live()) return
          writeSavedPlacement(null)
          // Best effort: the runtime may still list a handle it could not restore.
          void session.deletePersistentAnchor!(handle).catch(() => {})
          fallBackToFloating(phoneARRestoreFailureNotice('restore', cause))
        } finally {
          clearTimeout(timer)
          if (generationRef.current === attempt) {
            restoringRef.current = false
            setRestoringPlacement(false)
          }
        }
      }
    } catch (cause) {
      const message = phoneARErrorMessage(cause)
      cleanup('error', message)
      if (session) void session.end().catch(() => {})
    }
  }, [confirmPlacement, ensureSnapshot, returnToFloating, setDepthOcclusion, setPlacementHit, setPlacementSave, supported, updatePhase])

  useEffect(() => () => {
    const session = sessionRef.current
    cleanupRef.current?.('idle')
    generationRef.current += 1
    if (session) void session.end().catch(() => {})
    try { hitTestSourceRef.current?.cancel() } catch { /* session teardown may already have cancelled the source */ }
    try { anchorRef.current?.delete?.() } catch { /* session teardown may already have deleted the anchor */ }
    hitTestSourceRef.current = null
    anchorRef.current = null
    // Keep the compatible context reusable between AR sessions, but explicitly release it when Otto unmounts.
    const context = glRef.current
    glRef.current = null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  }, [])

  return {
    supported, phase, error, capturing, placementMode, hasPlacementHit, placed, placementNotice, handInput,
    depthOcclusion, canvasRef, overlayRootRef, captureRobotFrame, start, confirmPlacement, reposition, returnToFloating, exit,
    savedPlacement: isPhoneARPlacementSaved(storedPlacement) ? storedPlacement.mode : null,
    restoringPlacement, placementSave, savePlacement, forgetSavedPlacement, frameSummary, frameTiming,
  }
}
