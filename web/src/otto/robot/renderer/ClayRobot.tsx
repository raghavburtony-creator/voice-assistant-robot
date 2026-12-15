import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { VERTEX_SHADER, shaderVariant, fragSource } from './shaders'

export interface ClayRobotBackground {
  top?: string
  bottom?: string
  shadow?: string
  shadowDepth?: number
}
export interface ClayRobotColors {
  clay?: string
  eyes?: string
  visor?: string
}
export interface ClayRobotPlacement {
  x?: number
  y?: number
  tilt?: number
  angle?: number
}
export interface ClayRobotResponse {
  track?: 'page' | 'cursor' | 'none'
  hop?: number
  headTurn?: number
  eyeTravel?: number
  followSpeed?: number
}
export interface ClayRobotAdvanced {
  cameraDistance?: number
  sunAngle?: number
  sunElevation?: number
  sunStrength?: number
  skyStrength?: number
  shadowSoftness?: number
  occlusion?: number
  eyeGlow?: number
  gradientCurve?: number
}
export interface ClayArm {
  raise: number
  swing: number
  ext: number
}
export interface ClayControl {
  update(dt: number): boolean
  look: number
  yaw: number
  pitch: number
  roll: number
  lift: number
  squash: number
  armL: ClayArm
  armR: ClayArm
  baseL: number
  baseR: number
  eyeOpen: number
  joy: number
  eyeX: number
  eyeY: number
  eyeTilt: number
  eyeScaleL: number
  eyeScaleR: number
  blinkInterval: number
  glyphL: number
  glyphR: number
  glyphFade: number
  blush: number
  sweat: number
  tear: number
  /** 0..1, tints the screen a warm brown (sad). */
  warm?: number
  /** 0..1, sits him down: the body drops and the legs lie forward on the floor. */
  sit?: number
  mouthShape: number
  mouthFade?: number
  fxTime?: number
  propEyes: number
  propHead: number
  propNeck: number
  propPop?: { eyes: number; head: number; neck: number }
  glow: number | null
  eyeColor: [number, number, number] | null
  mouth: Float32Array
  mouthOn: number
  travel: number
  turn: number
  lean: number
  aim: { x: number; y: number } | null
}
export interface ClayRobotProps {
  background?: ClayRobotBackground
  colors?: ClayRobotColors
  scale?: number
  placement?: ClayRobotPlacement
  animate?: boolean
  delay?: number
  response?: ClayRobotResponse
  glance?: number
  walk?: boolean
  walkSpeed?: number
  wave?: boolean
  blink?: boolean
  /** Keep low-rate frames while the scene's slow sleep-breathing controller is active. */
  sleeping?: boolean
  advanced?: ClayRobotAdvanced
  style?: CSSProperties
  control?: ClayControl
  transparent?: boolean
  onFrame?: (canvas: HTMLCanvasElement) => void
}

/** How long a tap's hop lasts, in seconds. */
const HOP_S = 0.36

type Pack = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }
type LiveProps = ClayRobotProps

const DEFAULTS = {
  background: { top: '#909EA9', bottom: '#CCD0D3', shadow: '#2E4D6A', shadowDepth: 24 },
  colors: { clay: '#2E3034', eyes: '#F8EC6A', visor: '#0A0A0C' },
  response: { track: 'page' as const, hop: 4, headTurn: 7, eyeTravel: 6, followSpeed: 6 },
}

function color3(input: string | undefined, fallback: string): Float32Array {
  let value = input || fallback
  const variable = /^var\((--[^,\s)]+)(?:,\s*([^)]+))?\)$/.exec(value.trim())
  if (variable && typeof getComputedStyle !== 'undefined') {
    value = getComputedStyle(document.documentElement).getPropertyValue(variable[1]).trim() || variable[2] || fallback
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (hex) {
    const raw = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1]
    return new Float32Array([parseInt(raw.slice(0,2),16)/255, parseInt(raw.slice(2,4),16)/255, parseInt(raw.slice(4,6),16)/255])
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(value)
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean).slice(0,3).map(Number)
    if (parts.length === 3) return new Float32Array(parts.map(v => Math.max(0,Math.min(255,v))/255))
  }
  return color3Fallback(fallback)
}
function color3Fallback(value: string): Float32Array {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (!hex) return new Float32Array([0.7,0.7,0.7])
  const raw = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1]
  return new Float32Array([parseInt(raw.slice(0,2),16)/255, parseInt(raw.slice(2,4),16)/255, parseInt(raw.slice(4,6),16)/255])
}
function compile(gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader | null {
  const shader = gl.createShader(kind)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}
function buildPack(gl: WebGL2RenderingContext, variant: 0 | 1 | 2): Pack | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragSource(variant > 0, variant > 1))
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex)
    if (fragment) gl.deleteShader(fragment)
    return null
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    return null
  }
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  const names = [
    'uRes','uTime','uClay','uVisor','uEyeCol','uBgTop','uBgBot','uShadowCol','uTransparent','uGlow',
    'uShadowDepth','uSquash','uHead','uBody','uLimbs','uEye','uGaze','uFace','uEffects','uGlyphL','uGlyphR',
    'uMouthShape','uMouth','uMouthOn','uWarm','uSit','uWalk','uHop','uProp','uPop',
  ]
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  for (const name of names) uniforms[name] = gl.getUniformLocation(program, name)
  return { program, uniforms }
}
function set1(gl: WebGL2RenderingContext, pack: Pack, name: string, value: number) {
  const at = pack.uniforms[name]
  if (at) gl.uniform1f(at, value)
}
function set3(gl: WebGL2RenderingContext, pack: Pack, name: string, value: Float32Array | number[]) {
  const at = pack.uniforms[name]
  if (at) gl.uniform3fv(at, value)
}
function set4(gl: WebGL2RenderingContext, pack: Pack, name: string, value: number[]) {
  const at = pack.uniforms[name]
  if (at) gl.uniform4fv(at, value)
}

export default function ClayRobot({
  background,
  colors,
  scale = 100,
  placement,
  response,
  glance = 4,
  blink = true,
  sleeping = false,
  advanced,
  style,
  control,
  transparent = false,
  onFrame,
}: ClayRobotProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<LiveProps>({})
  liveRef.current = { background, colors, scale, placement, response, glance, blink, sleeping, advanced, style, control, transparent, onFrame }
  const wakeRef = useRef<() => void>(() => {})

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) return
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false })
    if (!gl) return

    let dead = false
    let raf = 0
    let blinkTimer = 0
    let sleepTimer = 0
    let last = 0
    let elapsed = 0
    let nextBlink = 2.6
    let blinkUntil = 0
    let hopAt = -10
    let cursorX = 0
    let cursorY = 0
    let gazeX = 0
    let gazeY = 0
    let glanceX = 0
    let glanceY = 0
    let nextGlance = 2.0
    let lost = false
    let packs: Array<Pack | null | false> = [null, null, null]
    let vao: WebGLVertexArrayObject | null = null
    // Context state, set up again after the browser restores a lost context.
    const setup = (): boolean => {
      vao = gl.createVertexArray()
      if (!vao) return false
      gl.bindVertexArray(vao)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.clearColor(0, 0, 0, 0)
      return true
    }
    if (!setup()) return
    // Reduced motion (D-07): no hop and no glancing about; the eyes still follow and blink.
    const motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    let reduceMotion = motionQuery?.matches ?? false
    const onMotionChange = (event: MediaQueryListEvent) => { reduceMotion = event.matches; if (reduceMotion) { hopAt = -10; glanceX = 0; glanceY = 0 } }
    motionQuery?.addEventListener?.('change', onMotionChange)

    const wake = () => {
      if (dead || lost || raf) return
      if (sleepTimer) { window.clearTimeout(sleepTimer); sleepTimer = 0 }
      raf = requestAnimationFrame(draw)
    }
    wakeRef.current = wake

    const size = () => {
      const rect = host.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(rect.width * dpr))
      const height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
        wake()
      }
    }
    const pointerMove = (event: PointerEvent) => {
      const track = liveRef.current.response?.track ?? DEFAULTS.response.track
      if (track === 'none') return
      const rect = host.getBoundingClientRect()
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
      if (track === 'cursor' && !inside) return
      cursorX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2))
      cursorY = Math.max(-1, Math.min(1, (0.5 - (event.clientY - rect.top) / Math.max(1, rect.height)) * 2))
      wake()
    }
    const pointerLeave = () => {
      if ((liveRef.current.response?.track ?? DEFAULTS.response.track) === 'cursor') { cursorX = 0; cursorY = 0; wake() }
    }
    const activate = () => {
      if (reduceMotion) return
      if (elapsed - hopAt >= HOP_S) hopAt = elapsed
      wake()
    }
    const onLost = (event: Event) => {
      event.preventDefault() // ask the browser to restore the context
      lost = true
      if (raf) { cancelAnimationFrame(raf); raf = 0 }
      if (sleepTimer) { window.clearTimeout(sleepTimer); sleepTimer = 0 }
      packs = [null, null, null] // every program and the vertex array went with the context
      vao = null
    }
    const onRestored = () => {
      if (dead) return
      lost = false
      last = 0
      if (setup()) wake()
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    window.addEventListener('pointermove', pointerMove)
    host.addEventListener('pointerleave', pointerLeave)
    host.addEventListener('click', activate)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null
    observer?.observe(host)
    window.addEventListener('resize', size)

    const scheduleBlink = () => {
      if (blinkTimer) window.clearTimeout(blinkTimer)
      if (!liveRef.current.blink) return
      const wait = Math.max(80, (nextBlink - elapsed) * 1000)
      blinkTimer = window.setTimeout(() => {
        blinkTimer = 0
        if (dead) return
        elapsed = Math.max(elapsed, nextBlink)
        blinkUntil = elapsed + 0.13
        nextBlink = elapsed + (2.3 + Math.random() * 2.0) * Math.max(0.25, liveRef.current.control?.blinkInterval ?? 1)
        wake()
        scheduleBlink()
      }, wait)
    }

    const draw = (stamp: number) => {
      raf = 0
      if (dead || lost) return
      size()
      const dt = last ? Math.min(0.05, Math.max(0, (stamp - last) / 1000)) : 1 / 60
      last = stamp
      elapsed += dt
      const props = liveRef.current
      const ctl = props.control
      const moving = ctl?.update(dt) ?? false
      const lookAround = props.glance ?? 0
      if (lookAround > 0 && !reduceMotion && elapsed >= nextGlance) {
        glanceX = (Math.random() - 0.5) * 0.34
        glanceY = (Math.random() - 0.5) * 0.18
        nextGlance = elapsed + Math.max(2.0, 7.0 / lookAround)
      }
      const requested = shaderVariant(ctl)
      if (packs[requested] === null) packs[requested] = buildPack(gl, requested as 0 | 1 | 2) || false
      let pack = packs[requested]
      if (!pack && requested > 0) {
        if (packs[0] === null) packs[0] = buildPack(gl, 0) || false
        pack = packs[0]
      }
      if (!pack) return

      const rect = host.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(rect.width * dpr))
      const height = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
      }
      gl.useProgram(pack.program)
      gl.bindVertexArray(vao)
      gl.clear(gl.COLOR_BUFFER_BIT)

      const bg = { ...DEFAULTS.background, ...props.background }
      const col = { ...DEFAULTS.colors, ...props.colors }
      const resp = { ...DEFAULTS.response, ...props.response }
      const eye = ctl?.eyeColor ?? color3(col.eyes, DEFAULTS.colors.eyes)
      const aim = ctl?.aim
      const targetX = aim ? Math.max(-1, Math.min(1, ((aim.x - rect.left) / Math.max(1, rect.width) - 0.5) * 2)) : cursorX
      const targetY = aim ? Math.max(-1, Math.min(1, (0.5 - (aim.y - rect.top) / Math.max(1, rect.height)) * 2)) : cursorY
      const follow = 1 - Math.exp(-Math.max(0.01, resp.followSpeed ?? 6) * dt)
      gazeX += (targetX - gazeX) * follow
      gazeY += (targetY - gazeY) * follow
      const ax = gazeX
      const ay = gazeY
      const look = ctl?.look ?? 1
      const headTurn = (resp.headTurn ?? 7) * 0.018
      const travel = ctl?.travel ?? 0
      const hopping = elapsed - hopAt < HOP_S
      const hop = hopping ? Math.sin(Math.PI * Math.max(0, elapsed-hopAt) / HOP_S) * Math.max(0, resp.hop ?? 0) * 0.012 : 0
      const blinkShut = props.blink && elapsed < blinkUntil
      const blinking = blinkShut ? 0.04 : 1
      // The eyes ease toward the cursor over several frames; keep drawing until they arrive.
      const gazeMoving = Math.abs(targetX - gazeX) > 1e-3 || Math.abs(targetY - gazeY) > 1e-3
      const gX = ax * (resp.eyeTravel ?? 6) * 0.012 * look + (ctl?.eyeX ?? 0) * 0.10 + glanceX
      const gY = ay * (resp.eyeTravel ?? 6) * 0.009 * look + (ctl?.eyeY ?? 0) * 0.08 + glanceY

      const uni = pack.uniforms
      if (uni.uRes) gl.uniform2f(uni.uRes, canvas.width, canvas.height)
      set1(gl, pack, 'uTime', elapsed)
      set3(gl, pack, 'uClay', color3(col.clay, DEFAULTS.colors.clay))
      set3(gl, pack, 'uVisor', color3(col.visor, DEFAULTS.colors.visor))
      set3(gl, pack, 'uEyeCol', eye)
      set3(gl, pack, 'uBgTop', color3(bg.top, DEFAULTS.background.top))
      set3(gl, pack, 'uBgBot', color3(bg.bottom, DEFAULTS.background.bottom))
      set3(gl, pack, 'uShadowCol', color3(bg.shadow, DEFAULTS.background.shadow))
      set1(gl, pack, 'uTransparent', props.transparent ? 1 : 0)
      set1(gl, pack, 'uGlow', ctl?.glow ?? props.advanced?.eyeGlow ?? 0.6)
      set1(gl, pack, 'uShadowDepth', bg.shadowDepth ?? 24)
      set1(gl, pack, 'uSquash', ctl?.squash ?? 0)
      set3(gl, pack, 'uHead', [
        (ctl?.yaw ?? 0) + ax * headTurn * look,
        ctl?.pitch ?? 0,
        ctl?.roll ?? 0,
      ])
      set3(gl, pack, 'uBody', [ctl?.turn ?? 0, ctl?.lean ?? 0, ctl?.lift ?? 0])
      // A gesture's raise is the whole lift: base only says how much of the resting hang is left, so scaling the
      // raise by it (as before) zeroed every wave and cheer while it played.
      set4(gl, pack, 'uLimbs', [
        ctl?.armL.raise ?? 0,
        (ctl?.armL.ext ?? 0) + (ctl?.armL.swing ?? 0),
        ctl?.armR.raise ?? 0,
        (ctl?.armR.ext ?? 0) + (ctl?.armR.swing ?? 0),
      ])
      set4(gl, pack, 'uEye', [
        (ctl?.eyeOpen ?? 1) * blinking,
        ctl?.joy ?? 0,
        ctl?.eyeTilt ?? 0,
        blinking,
      ])
      set4(gl, pack, 'uGaze', [gX, gY, ctl?.eyeScaleL ?? 1, ctl?.eyeScaleR ?? 1])
      set4(gl, pack, 'uFace', [ctl?.glyphFade ?? 1, ctl?.mouthFade ?? 1, ctl?.blush ?? 0, ctl?.sweat ?? 0])
      if (uni.uEffects) gl.uniform2f(uni.uEffects, ctl?.tear ?? 0, ctl?.fxTime ?? elapsed)
      if (uni.uGlyphL) gl.uniform1i(uni.uGlyphL, ctl?.glyphL ?? 0)
      if (uni.uGlyphR) gl.uniform1i(uni.uGlyphR, ctl?.glyphR ?? 0)
      if (uni.uMouthShape) gl.uniform1i(uni.uMouthShape, ctl?.mouthShape ?? 0)
      if (uni.uMouth) gl.uniform1fv(uni.uMouth, ctl?.mouth ?? new Float32Array(5))
      set1(gl, pack, 'uMouthOn', ctl?.mouthOn ?? 0)
      set1(gl, pack, 'uWarm', ctl?.warm ?? 0)
      set1(gl, pack, 'uSit', ctl?.sit ?? 0)
      set1(gl, pack, 'uWalk', travel)
      set1(gl, pack, 'uHop', hop)
      if (requested > 1) {
        set3(gl, pack, 'uProp', [ctl?.propEyes ?? 0, ctl?.propHead ?? 0, ctl?.propNeck ?? 0])
        set3(gl, pack, 'uPop', [ctl?.propPop?.eyes ?? 1, ctl?.propPop?.head ?? 1, ctl?.propPop?.neck ?? 1])
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3)
      props.onFrame?.(canvas)

      // Keep drawing through a blink (so the eyes open again), a hop and the eyes' easing, not only while the scene moves.
      if (moving || props.onFrame || blinkShut || hopping || gazeMoving) wake()
      else if (props.sleeping) {
        sleepTimer = window.setTimeout(() => { sleepTimer = 0; wake() }, 1000 / 18)
      } else scheduleBlink()
    }
    wake()

    return () => {
      dead = true
      if (raf) cancelAnimationFrame(raf)
      if (blinkTimer) window.clearTimeout(blinkTimer)
      if (sleepTimer) window.clearTimeout(sleepTimer)
      observer?.disconnect()
      window.removeEventListener('resize', size)
      window.removeEventListener('pointermove', pointerMove)
      host.removeEventListener('pointerleave', pointerLeave)
      host.removeEventListener('click', activate)
      wakeRef.current = () => {}
      motionQuery?.removeEventListener?.('change', onMotionChange)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      for (const pack of packs) if (pack) gl.deleteProgram(pack.program)
      if (vao) gl.deleteVertexArray(vao)
      const context = gl
      queueMicrotask(() => { if (!canvas.isConnected) context.getExtension('WEBGL_lose_context')?.loseContext() })
    }
  }, [])

  useEffect(() => { wakeRef.current() }, [control, background, colors, transparent, onFrame, scale, placement, response, glance, blink, sleeping, advanced, style])

  const bg = { ...DEFAULTS.background, ...background }
  const stops = 'linear-gradient(180deg, ' + bg.top + ', ' + bg.bottom + ')'
  const place = placement ?? {}
  const transform = [
    'translate(' + (place.x ?? 0) + 'px, ' + (place.y ?? 0) + 'px)',
    'rotate(' + (place.angle ?? 0) + 'deg)',
    'rotateX(' + (place.tilt ?? 0) + 'deg)',
    'scale(' + (scale / 100) + ')',
  ].join(' ')
  return (
    <div
      ref={hostRef}
      role="img"
      aria-label="A clay robot that turns to look at your cursor"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: transparent ? 'none' : stops,
        touchAction: 'pan-y',
        cursor: (response?.hop ?? DEFAULTS.response.hop) > 0 ? 'pointer' : 'default',
        userSelect: 'none',
        WebkitTapHighlightColor: 'transparent',
        transform,
        ...style,
      }}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}

export { PROPS_PATCHES, fragSource, shaderVariant } from './shaders'
