import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { PROPS } from '../robot'
import { invert, multiply, normalMatrix, perspective, transformPoint, mat4 } from './mesh'
import { ANTENNA, FACE_MAP, FIGURE, NECK_Y, PIVOT, buildOtto, type MaterialName, type Part } from './model'
import { Motion, REST, solvePose, type PoseInput } from './rig'
import { BACKDROP_FRAGMENT, FULLSCREEN_VERTEX, MESH_VERTEX, PROPS_FRAGMENT, meshFragSource, shaderVariant } from './shaders'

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

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
type LiveProps = ClayRobotProps
type GpuPart = { part: Part; vao: WebGLVertexArrayObject; count: number; buffers: WebGLBuffer[] }

const DEFAULTS = {
  background: { top: '#909EA9', bottom: '#CCD0D3', shadow: '#2E4D6A', shadowDepth: 24 },
  colors: { clay: '#2E3034', eyes: '#F8EC6A', visor: '#0A0A0C' },
  response: { track: 'page' as const, hop: 4, headTurn: 7, eyeTravel: 6, followSpeed: 6 },
}

/**
 * Otto's tones, all from the one clay colour, so a theme only sets that: how far each part lifts toward white.
 * The body is the clay itself (charcoal by default), the head shell a touch lighter, and the screen frame, ears,
 * antenna, mittens and boots a soft grey. The joints between the parts go the other way (a negative tone darkens
 * toward black), so the gaps always read darker than the shells. Change a number here to recolour a part for every theme.
 */
export const TONES: Readonly<Record<Exclude<MaterialName, 'screen' | 'trim'>, number>> = { body: 0, shell: 0.1, frame: 0.42, accent: 0.42, joint: -0.5 }

/** Hats that sit over the antenna fold it away while they are on; the halo, the bobble and the flower keep it. */
const KEEPS_ANTENNA = new Set(['halo', 'antennaBobble', 'flower'].map(name => (PROPS.head as readonly string[]).indexOf(name) + 1))

/** The camera, as the backdrop's and props' rays: at (0, 0.05, 7.4) looking down -z, 6.5 scene units tall. */
const CAMERA: [number, number, number] = [0, 0.05, 7.4]
const HALF_HEIGHT = 3.25

let model: Part[] | null = null
const otto = () => (model ??= buildOtto())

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
function link(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): Program | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  const program = vertex && fragment ? gl.createProgram() : null
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.bindAttribLocation(program, 0, 'aPos')
    gl.bindAttribLocation(program, 1, 'aNormal')
    gl.linkProgram(program)
  }
  if (vertex) gl.deleteShader(vertex)
  if (fragment) gl.deleteShader(fragment)
  if (!program) return null
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  const cache = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name))
    return cache.get(name) ?? null
  }
  return { program, at }
}
function upload(gl: WebGL2RenderingContext, part: Part): GpuPart | null {
  const vao = gl.createVertexArray()
  const pos = gl.createBuffer(), nor = gl.createBuffer(), idx = gl.createBuffer()
  if (!vao || !pos || !nor || !idx) return null
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, pos)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.mesh.positions), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, nor)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.mesh.normals), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(part.mesh.indices), gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  return { part, vao, count: part.mesh.indices.length, buffers: [pos, nor, idx] }
}
/** Lift a colour toward white by t, or (t < 0) darken it toward black. */
const mix3 = (a: Float32Array, t: number) =>
  t >= 0 ? new Float32Array([a[0] + (1 - a[0]) * t, a[1] + (1 - a[1]) * t, a[2] + (1 - a[2]) * t]) : new Float32Array([a[0] * (1 + t), a[1] * (1 + t), a[2] * (1 + t)])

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
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: false, preserveDrawingBuffer: false })
    if (!gl) return

    let dead = false
    let raf = 0
    let blinkTimer = 0
    let sleepTimer = 0
    let last = 0
    let elapsed = 0
    let nextBlink = 2.6
    let blinkUntil = 0
    let cursorX = 0
    let cursorY = 0
    let gazeX = 0
    let gazeY = 0
    let glanceX = 0
    let glanceY = 0
    let nextGlance = 2.0
    let lost = false
    const motion = new Motion()
    // Context state, made again after the browser restores a lost context.
    let backdrop: Program | null = null
    let meshes: Array<Program | null | false> = [null, null]
    let props: Program | null | false = null
    let parts: GpuPart[] = []
    let empty: WebGLVertexArrayObject | null = null
    const setup = (): boolean => {
      backdrop = link(gl, FULLSCREEN_VERTEX, BACKDROP_FRAGMENT)
      empty = gl.createVertexArray()
      if (!backdrop || !empty) return false
      parts = []
      for (const part of otto()) {
        const up = upload(gl, part)
        if (!up) return false
        parts.push(up)
      }
      meshes = [null, null]
      props = null
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.clearColor(0, 0, 0, 0)
      gl.clearDepth(1)
      gl.depthFunc(gl.LEQUAL)
      return true
    }
    const release = () => {
      if (backdrop) gl.deleteProgram(backdrop.program)
      for (const m of meshes) if (m) gl.deleteProgram(m.program)
      if (props) gl.deleteProgram(props.program)
      for (const p of parts) { gl.deleteVertexArray(p.vao); for (const b of p.buffers) gl.deleteBuffer(b) }
      if (empty) gl.deleteVertexArray(empty)
      backdrop = null; meshes = [null, null]; props = null; parts = []; empty = null
    }
    if (!setup()) { release(); return }
    // Reduced motion (D-07): no hop, no walk cycle, no glancing about; the eyes still follow and blink.
    const motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    let reduceMotion = motionQuery?.matches ?? false
    const onMotionChange = (event: MediaQueryListEvent) => { reduceMotion = event.matches; if (reduceMotion) { glanceX = 0; glanceY = 0 } }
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
      if (reduceMotion || (liveRef.current.response?.hop ?? DEFAULTS.response.hop) <= 0) return
      if (motion.tap()) wake()
    }
    const onLost = (event: Event) => {
      event.preventDefault() // ask the browser to restore the context
      lost = true
      if (raf) { cancelAnimationFrame(raf); raf = 0 }
      if (sleepTimer) { window.clearTimeout(sleepTimer); sleepTimer = 0 }
      // every program, buffer and vertex array went with the context
      backdrop = null; meshes = [null, null]; props = null; parts = []; empty = null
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

    const pose: PoseInput = { ...REST, armL: { ...REST.armL }, armR: { ...REST.armR }, antenna: [0, 0] }
    const nm = new Float32Array(9)
    const draw = (stamp: number) => {
      raf = 0
      if (dead || lost || !backdrop || !empty) return
      size()
      const dt = last ? Math.min(0.05, Math.max(0, (stamp - last) / 1000)) : 1 / 60
      last = stamp
      elapsed += dt
      const live = liveRef.current
      const ctl = live.control
      const moving = ctl?.update(dt) ?? false
      const lookAround = live.glance ?? 0
      if (lookAround > 0 && !reduceMotion && elapsed >= nextGlance) {
        glanceX = (Math.random() - 0.5) * 0.34
        glanceY = (Math.random() - 0.5) * 0.18
        nextGlance = elapsed + Math.max(2.0, 7.0 / lookAround)
      }
      const variant = shaderVariant(ctl)
      const faces = variant > 0 ? 1 : 0
      if (meshes[faces] === null) meshes[faces] = link(gl, MESH_VERTEX, meshFragSource(faces === 1)) || false
      let mesh = meshes[faces]
      if (!mesh && faces) {
        if (meshes[0] === null) meshes[0] = link(gl, MESH_VERTEX, meshFragSource(false)) || false
        mesh = meshes[0]
      }
      if (!mesh) return
      if (variant > 1 && props === null) props = link(gl, FULLSCREEN_VERTEX, PROPS_FRAGMENT) || false

      const rect = host.getBoundingClientRect()
      const bg = { ...DEFAULTS.background, ...live.background }
      const col = { ...DEFAULTS.colors, ...live.colors }
      const resp = { ...DEFAULTS.response, ...live.response }
      const eye = ctl?.eyeColor ?? color3(col.eyes, DEFAULTS.colors.eyes)
      const aim = ctl?.aim
      const targetX = aim ? Math.max(-1, Math.min(1, ((aim.x - rect.left) / Math.max(1, rect.width) - 0.5) * 2)) : cursorX
      const targetY = aim ? Math.max(-1, Math.min(1, (0.5 - (aim.y - rect.top) / Math.max(1, rect.height)) * 2)) : cursorY
      const follow = 1 - Math.exp(-Math.max(0.01, resp.followSpeed ?? 6) * dt)
      gazeX += (targetX - gazeX) * follow
      gazeY += (targetY - gazeY) * follow
      const look = ctl?.look ?? 1
      const headTurn = (resp.headTurn ?? 7) * 0.018
      const blinkShut = live.blink && elapsed < blinkUntil
      const blinking = blinkShut ? 0.04 : 1
      // The eyes ease toward the cursor over several frames; keep drawing until they arrive.
      const gazeMoving = Math.abs(targetX - gazeX) > 1e-3 || Math.abs(targetY - gazeY) > 1e-3
      const gX = gazeX * (resp.eyeTravel ?? 6) * 0.012 * look + (ctl?.eyeX ?? 0) * 0.10 + glanceX
      const gY = gazeY * (resp.eyeTravel ?? 6) * 0.009 * look + (ctl?.eyeY ?? 0) * 0.08 + glanceY

      // ------------------------------------------------------------ the pose
      pose.yaw = (ctl?.yaw ?? 0) + gazeX * headTurn * look
      pose.pitch = ctl?.pitch ?? 0
      pose.roll = ctl?.roll ?? 0
      pose.lift = ctl?.lift ?? 0
      pose.squash = ctl?.squash ?? 0
      pose.turn = ctl?.turn ?? 0
      pose.lean = ctl?.lean ?? 0
      pose.sit = ctl?.sit ?? 0
      pose.armL = ctl?.armL ?? REST.armL
      pose.armR = ctl?.armR ?? REST.armR
      const stepping = motion.step(dt, { travel: ctl?.travel ?? 0, yaw: pose.yaw, pitch: pose.pitch, roll: pose.roll, still: reduceMotion })
      pose.walkPhase = motion.walkPhase
      pose.walk = motion.walk
      pose.hop = motion.hop
      pose.hopHeight = 0.016 * Math.max(0, resp.hop ?? 0)
      pose.antenna = motion.antenna
      const headProp = variant > 1 ? ctl?.propHead ?? 0 : 0
      pose.antennaShow = headProp > 0 && !KEEPS_ANTENNA.has(headProp) ? 1 - Math.min(1, Math.max(0, ctl?.propPop?.head ?? 1)) : 1
      const posed = solvePose(pose)

      // ------------------------------------------------------------ the frame
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      const aspect = canvas.width / Math.max(1, canvas.height)
      const viewProj = multiply(mat4(), perspective(2 * Math.atan(HALF_HEIGHT / CAMERA[2]), aspect, 0.5, 30),
        new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -CAMERA[0], -CAMERA[1], -CAMERA[2], 1]))
      const occ = new Float32Array(posed.occluders.flat())

      // the floor and his shadow
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.useProgram(backdrop.program)
      gl.bindVertexArray(empty)
      const b = backdrop.at
      gl.uniform2f(b('uRes'), canvas.width, canvas.height)
      gl.uniform3fv(b('uBgTop'), color3(bg.top, DEFAULTS.background.top))
      gl.uniform3fv(b('uBgBot'), color3(bg.bottom, DEFAULTS.background.bottom))
      gl.uniform3fv(b('uShadowCol'), color3(bg.shadow, DEFAULTS.background.shadow))
      gl.uniform1f(b('uTransparent'), live.transparent ? 1 : 0)
      gl.uniform1f(b('uShadowDepth'), bg.shadowDepth ?? 24)
      gl.uniform1f(b('uGround'), FIGURE.ground)
      gl.uniform2f(b('uShadowAt'), 0, 0)
      gl.uniform1f(b('uAir'), posed.air)
      gl.uniform3fv(b('uFeet'), new Float32Array(posed.feet.flat()))
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // Otto
      gl.enable(gl.DEPTH_TEST)
      gl.enable(gl.CULL_FACE)
      gl.cullFace(gl.BACK)
      gl.useProgram(mesh.program)
      const u = mesh.at
      const clay = color3(col.clay, DEFAULTS.colors.clay)
      const visor = color3(col.visor, DEFAULTS.colors.visor)
      const faceMap = [FACE_MAP.cx, FACE_MAP.cy + 0.04 * FACE_MAP.k, FACE_MAP.zc, FACE_MAP.k]
      gl.uniformMatrix4fv(u('uViewProj'), false, viewProj)
      gl.uniform3fv(u('uCam'), CAMERA)
      gl.uniform4fv(u('uOcc'), occ)
      gl.uniform1f(u('uGround'), FIGURE.ground)
      gl.uniform4fv(u('uFaceMap'), faceMap)
      gl.uniform3fv(u('uEyeCol'), eye)
      gl.uniform3fv(u('uVisor'), visor)
      gl.uniform1f(u('uGlow'), ctl?.glow ?? live.advanced?.eyeGlow ?? 0.6)
      gl.uniform1f(u('uWarm'), ctl?.warm ?? 0)
      gl.uniform4f(u('uEye'), (ctl?.eyeOpen ?? 1) * blinking, ctl?.joy ?? 0, ctl?.eyeTilt ?? 0, blinking)
      gl.uniform4f(u('uGaze'), gX, gY, ctl?.eyeScaleL ?? 1, ctl?.eyeScaleR ?? 1)
      gl.uniform4f(u('uFace'), ctl?.glyphFade ?? 1, ctl?.mouthFade ?? 1, ctl?.blush ?? 0, ctl?.sweat ?? 0)
      gl.uniform2f(u('uEffects'), ctl?.tear ?? 0, ctl?.fxTime ?? elapsed)
      gl.uniform1i(u('uGlyphL'), ctl?.glyphL ?? 0)
      gl.uniform1i(u('uGlyphR'), ctl?.glyphR ?? 0)
      gl.uniform1i(u('uMouthShape'), ctl?.mouthShape ?? 0)
      gl.uniform1fv(u('uMouth'), ctl?.mouth ?? new Float32Array(5))
      gl.uniform1f(u('uMouthOn'), ctl?.mouthOn ?? 0)
      const albedo: Record<MaterialName, Float32Array> = {
        body: mix3(clay, TONES.body), shell: mix3(clay, TONES.shell), frame: mix3(clay, TONES.frame),
        accent: mix3(clay, TONES.accent), joint: mix3(clay, TONES.joint), screen: visor,
        // the joint rings take a deep shade of the eyes' colour, part way back to the clay, so they follow every theme quietly
        trim: new Float32Array([0, 1, 2].map(i => clay[i] * 0.35 + eye[i] * 0.5)),
      }
      for (const p of parts) {
        const node = p.part.node
        const world = posed.world[node]
        if (node === 'antenna' && pose.antennaShow <= 1e-3) continue
        gl.uniformMatrix4fv(u('uModel'), false, world)
        gl.uniformMatrix3fv(u('uNormalMat'), false, normalMatrix(world, nm))
        gl.uniform3fv(u('uAlbedo'), albedo[p.part.material])
        gl.uniform1i(u('uKind'), p.part.material === 'screen' ? 1 : p.part.material === 'joint' ? 2 : 0)
        // a part never shades itself: the head (and antenna) skip the head's sphere, the body its own two. The boots skip
        // the body's spheres too: so close under them, a sphere's shadow cuts a hard diagonal line across each boot
        const onHead = node === 'head' || node === 'antenna'
        const offBody = node === 'torso' || node === 'footL' || node === 'footR'
        gl.uniform3f(u('uOccOn'), onHead ? 0 : 1, offBody ? 0 : 1, offBody ? 0 : 1)
        const det = world[0] * (world[5] * world[10] - world[6] * world[9]) - world[4] * (world[1] * world[10] - world[2] * world[9]) +
          world[8] * (world[1] * world[6] - world[2] * world[5])
        gl.frontFace(det >= 0 ? gl.CCW : gl.CW)
        gl.bindVertexArray(p.vao)
        gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, 0)
      }
      gl.frontFace(gl.CCW)
      gl.disable(gl.CULL_FACE)

      // glasses, hats and neckwear, raymarched in the head's and body's frames and depth-tested against him
      const propIds = [ctl?.propEyes ?? 0, ctl?.propHead ?? 0, ctl?.propNeck ?? 0]
      if (variant > 1 && props && propIds.some(id => id > 0)) {
        const head = posed.world.head
        const headInv = invert(head)
        const tips: number[] = []
        for (const side of [-1, 1]) {
          const local = transformPoint(headInv, transformPoint(posed.world.antenna, [side * ANTENNA.tip[0], ANTENNA.tip[1], 0]))
          tips.push((local[0] - faceMap[0]) / faceMap[3], (local[1] - faceMap[1]) / faceMap[3], (local[2] - faceMap[2]) / faceMap[3])
        }
        gl.useProgram(props.program)
        gl.bindVertexArray(empty)
        const v = props.at
        gl.uniform2f(v('uRes'), canvas.width, canvas.height)
        gl.uniform3fv(v('uCam'), CAMERA)
        gl.uniformMatrix4fv(v('uViewProj'), false, viewProj)
        gl.uniformMatrix4fv(v('uHeadInv'), false, headInv)
        gl.uniformMatrix4fv(v('uHeadMat'), false, head)
        gl.uniformMatrix4fv(v('uNeckInv'), false, invert(posed.world.torso))
        gl.uniform4fv(v('uFaceMap'), faceMap)
        gl.uniform3f(v('uNeckAt'), 0, NECK_Y - PIVOT.torso[1], 0)
        gl.uniform1f(v('uUnit'), FIGURE.scale)
        gl.uniform3fv(v('uProp'), propIds)
        gl.uniform3f(v('uPop'), ctl?.propPop?.eyes ?? 1, ctl?.propPop?.head ?? 1, ctl?.propPop?.neck ?? 1)
        gl.uniform3fv(v('uTips'), new Float32Array(tips))
        gl.uniform4fv(v('uOcc'), occ)
        gl.uniform1f(v('uGround'), FIGURE.ground)
        gl.uniform1i(v('uHelmet'), propIds[1] === (PROPS.head as readonly string[]).indexOf('spaceHelmet') + 1 ? 1 : 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.disable(gl.DEPTH_TEST)
      live.onFrame?.(canvas)

      // Keep drawing through a blink (so the eyes open again), a hop, the walk, the antenna's spring and the eyes'
      // easing, not only while the scene moves.
      if (moving || stepping || live.onFrame || blinkShut || gazeMoving) wake()
      else if (live.sleeping) {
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
      if (!lost) release()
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

export { meshFragSource, PROPS_FRAGMENT, shaderVariant } from './shaders'
