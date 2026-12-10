import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  PHONE_AR_FLOATING_MODEL, disposePhoneARResources, isHandSelectEvent, isValidPhoneARPose, multiply4,
  phoneARErrorMessage, phoneARHandInput, phoneARPlacementMatrix, phoneARSessionInit, supportsPhoneAR,
  supportsPhoneARAnchors, supportsPhoneARHitTest,
  type PhoneARHandInput, type PhoneARPhase, type PhoneARPlacementMode, type XRAnchorLike,
  type XRFrameCallback, type XRFrameLike, type XRHitTestResultLike, type XRHitTestSourceLike,
  type XRReferenceSpaceLike, type XRSessionCoreLike, type XRSessionInitLike, type XRSupportProbeLike, type XRWebGLLayerConstructor, type XRWebGLLayerLike,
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
  canvasRef: RefObject<HTMLCanvasElement | null>
  overlayRootRef: RefObject<HTMLDivElement | null>
  captureRobotFrame: (source: HTMLCanvasElement) => void
  start: (mode?: PhoneARPlacementMode) => Promise<void>
  confirmPlacement: () => void
  reposition: () => void
  returnToFloating: () => void
  exit: () => void
}

type PhoneARRenderer = {
  draw: (
    frame: XRFrameLike,
    referenceSpace: XRReferenceSpaceLike,
    layer: XRWebGLLayerLike,
    snapshot: HTMLCanvasElement,
    textureDirty: boolean,
    modelMatrix: Float32Array | null,
  ) => void
  dispose: () => void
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
    'uniform mat4 uMvp;',
    'out vec2 vUv;',
    'void main() { vUv = aUv; gl_Position = uMvp * vec4(aPosition, 1.0); }',
  ].join('\n'))
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D uOtto;',
    'in vec2 vUv;',
    'out vec4 outColor;',
    'void main() { outColor = texture(uOtto, vUv); }',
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
  if (!buffer || !texture) {
    if (buffer) gl.deleteBuffer(buffer)
    if (texture) gl.deleteTexture(texture)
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

  const mvpLocation = gl.getUniformLocation(program, 'uMvp')
  const textureLocation = gl.getUniformLocation(program, 'uOtto')
  gl.useProgram(program)
  gl.uniform1i(textureLocation, 0)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)

  return {
    draw(frame, referenceSpace, layer, snapshot, textureDirty, modelMatrix) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer)
      gl.clearColor(0, 0, 0, 0)
      if (textureDirty && snapshot.width > 0 && snapshot.height > 0) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot)
      }
      const pose = frame.getViewerPose(referenceSpace)
      if (!pose) {
        gl.clear(gl.COLOR_BUFFER_BIT)
        return
      }
      gl.useProgram(program)
      for (const view of pose.views) {
        const viewport = layer.getViewport(view)
        if (!viewport) continue
        gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height)
        gl.enable(gl.SCISSOR_TEST)
        gl.scissor(viewport.x, viewport.y, viewport.width, viewport.height)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.disable(gl.SCISSOR_TEST)
        const viewModel = multiply4(view.transform.inverse.matrix, modelMatrix ?? PHONE_AR_FLOATING_MODEL)
        const mvp = multiply4(view.projectionMatrix, viewModel)
        gl.uniformMatrix4fv(mvpLocation, false, mvp)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    },
    dispose() {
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
export function usePhoneAR(): PhoneARControls {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [phase, setPhaseState] = useState<PhoneARPhase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [placementMode, setPlacementMode] = useState<PhoneARPlacementMode>('floating')
  const [hasPlacementHit, setHasPlacementHit] = useState(false)
  const [placed, setPlaced] = useState(false)
  const [placementNotice, setPlacementNotice] = useState<string | null>(null)
  const [handInput, setHandInput] = useState<PhoneARHandInput>('unavailable')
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

  const setPlacementHit = useCallback((next: boolean) => {
    if (hasPlacementHitRef.current === next) return
    hasPlacementHitRef.current = next
    setHasPlacementHit(next)
  }, [])

  const clearPlacement = useCallback(() => {
    placementVersionRef.current += 1
    placeRequestedRef.current = false
    currentHitResultRef.current = null
    staticPlacementRef.current = null
    const anchor = anchorRef.current
    anchorRef.current = null
    try { anchor?.delete?.() } catch { /* an ended session owns final cleanup */ }
    placedRef.current = false
    setPlaced(false)
    setPlacementHit(false)
  }, [setPlacementHit])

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
    setPlacementNotice('Otto is floating in front of you.')
  }, [clearPlacement])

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
    setPlaced(false)
    setPlacementHit(false)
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

    cleanupRef.current = cleanup
    ensureSnapshot()
    captureEnabledRef.current = true
    setCapturing(true)
    setError(null)
    updatePhase('starting')

    try {
      // requestSession is deliberately called before the first await, while the visitor's tap is still active.
      const pendingSession = xr.requestSession('immersive-ar', {
        ...phoneARSessionInit(mode),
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
        // Hand input is a capability-gated shortcut for the same confirm action the touch button performs.
        const active = session
        const refreshHandInput = () => { if (!cleaned) setHandInput(phoneARHandInput(active)) }
        inputListener = refreshHandInput
        handListener = event => { if (isHandSelectEvent(event)) confirmPlacement() }
        active.addEventListener('inputsourceschange', inputListener)
        active.addEventListener('select', handListener)
        refreshHandInput()
      }

      renderer = createPhoneARRenderer(gl)
      updatePhase('active')

      const render: XRFrameCallback = (_time, frame) => {
        if (generationRef.current !== attempt || cleaned || !session || !renderer) return
        try {
          let modelMatrix: Float32Array | null = null
          if (placementModeRef.current !== 'floating' && localSpace && hitTestSourceRef.current && !placedRef.current) {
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
                setPlacementNotice('No valid surface or target pose was detected. Aim again and retry.')
              }
            }
          } else if (placedRef.current && localSpace) {
            const anchor = anchorRef.current
            if (anchor) {
              const anchorPose = frame.getPose?.(anchor.anchorSpace, localSpace) ?? null
              if (anchorPose && isValidPhoneARPose(anchorPose.transform.matrix)) {
                modelMatrix = phoneARPlacementMatrix(anchorPose.transform.matrix)
              }
            }
            modelMatrix = modelMatrix ?? staticPlacementRef.current
          }

          const snapshot = ensureSnapshot()
          // Hit-test poses and anchors are expressed in localSpace. Use the same base space for the viewer pose
          // when drawing a placed Otto; floating mode remains viewer-relative.
          const renderSpace = modelMatrix && localSpace ? localSpace : viewerSpace
          renderer.draw(frame, renderSpace, layer, snapshot, textureDirtyRef.current, modelMatrix)
          textureDirtyRef.current = false
          frameId = session.requestAnimationFrame(render)
        } catch (cause) {
          const message = phoneARErrorMessage(cause)
          cleanup('error', message)
          if (session) void session.end().catch(() => {})
        }
      }
      frameId = session.requestAnimationFrame(render)
    } catch (cause) {
      const message = phoneARErrorMessage(cause)
      cleanup('error', message)
      if (session) void session.end().catch(() => {})
    }
  }, [confirmPlacement, ensureSnapshot, setPlacementHit, supported, updatePhase])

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
    canvasRef, overlayRootRef, captureRobotFrame, start, confirmPlacement, reposition, returnToFloating, exit,
  }
}
