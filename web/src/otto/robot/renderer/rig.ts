// Otto's rig: turns the scene's controls (ClayControl) into a pose, one matrix per joint. Pure math, no WebGL, so tests
// and the render checks can pose him too.
//
// Signs follow the gesture channels (gestures.ts): +yaw turns the face toward the viewer's right, +pitch looks up,
// +roll tilts the crown toward the viewer's right (rz in gestures tilts it left; ClayScene passes roll = -rz), +turn
// turns the whole body toward the viewer's right, lift raises the whole robot (scene units).
//
// Motion keeps the little state that gives the moves their timing: the walk cycle, the tap's hop with its squash and
// stretch, and the antenna's spring. It settles to rest, so the renderer can stop drawing when nothing moves.
import { chain, mat4, multiply, rotX, rotY, rotZ, scaling, transformPoint, translation, type Mat4, type Vec3 } from './mesh'
import { ARM, FIGURE, LEG_LENGTH, NODES, PIVOT, type NodeName } from './model'

export interface ArmInput { raise: number; swing: number; ext: number }
export interface PoseInput {
  yaw: number
  pitch: number
  roll: number
  /** Whole robot up, scene units. */
  lift: number
  /** + flattens (wider and shorter), - stretches. */
  squash: number
  turn: number
  lean: number
  sit: number
  armL: ArmInput
  armR: ArmInput
  /** Walk cycle, radians, and how much of a walk (0..1). */
  walkPhase: number
  walk: number
  /** Seconds since a tap's hop started; negative for none. */
  hop: number
  /** The hop's height, figure units. */
  hopHeight: number
  /** The antenna's spring: tip back/forward (about x) and side to side (about z), radians. */
  antenna: [number, number]
  /** 0 tucks the antenna away (under a hat), 1 shows it. */
  antennaShow: number
}

export const REST: PoseInput = {
  yaw: 0, pitch: 0, roll: 0, lift: 0, squash: 0, turn: 0, lean: 0, sit: 0,
  armL: { raise: 0, swing: 0, ext: 0 }, armR: { raise: 0, swing: 0, ext: 0 },
  walkPhase: 0, walk: 0, hop: -1, hopHeight: 0.064, antenna: [0, 0], antennaShow: 1,
}

/** How long a tap's hop lasts, seconds: a crouch, the jump, and a squashy landing. */
export const HOP_S = 0.56

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }

/** The hop at time t: height (figure units), squash, and how far into the air (0..1). */
export function hopCurve(t: number, height: number): { y: number; squash: number; air: number } {
  if (!(t >= 0) || t >= HOP_S) return { y: 0, squash: 0, air: 0 }
  const crouch = 0.09, land = 0.4
  if (t < crouch) return { y: 0, squash: 0.1 * Math.sin((Math.PI / 2) * (t / crouch)), air: 0 }
  if (t < land) {
    const f = (t - crouch) / (land - crouch)
    const squash = 0.1 * (1 - smooth(0, 0.18, f)) - 0.08 * Math.sin(Math.PI * Math.min(f / 0.6, 1))
    return { y: height * Math.sin(Math.PI * f), squash, air: Math.sin(Math.PI * f) }
  }
  const f = (t - land) / (HOP_S - land)
  return { y: 0, squash: 0.09 * Math.sin(Math.PI * f) * Math.exp(-1.5 * f), air: 0 }
}

/** One foot's place in the walk cycle: forward (z), up (y) and toe pitch, at cycle fraction u. */
export function footStep(u: number, amount: number): { z: number; y: number; pitch: number } {
  const A = 0.052 * amount, lift = 0.036 * amount
  u = u - Math.floor(u)
  if (u < 0.5) return { z: A * (1 - 4 * u), y: 0, pitch: 0.18 * amount * smooth(0.3, 0.5, u) }
  const s = (u - 0.5) * 2
  return { z: -A + 2 * A * smooth(0, 1, s), y: lift * Math.sin(Math.PI * s), pitch: -0.32 * amount * Math.sin(Math.PI * s) }
}

export interface ArmAngles { out: number; forward: number; elbowUp: number; elbowForward: number; stretch: number }
/** A soft ceiling: x well below `cap` is unchanged, and near it eases into `cap` over about `k` instead of stopping dead. */
export const softCap = (x: number, cap: number, k: number): number => {
  const y = (cap - x) / k
  return cap - k * (y > 30 ? y : Math.log1p(Math.exp(y)))
}
/** A soft floor: the mirror of softCap. */
const softFloor = (x: number, floor: number, k: number) => -softCap(-x, -floor, k)
/** The shoulder's highest raise (rad of the gesture's raise); whatever a gesture asks beyond it bends the elbow. */
const SHOULDER_TOP = 1.75
/**
 * Shoulder and elbow angles for one arm. Every mapping here is smooth: a hand moving through any range eases into its
 * limits instead of stopping dead at one and jumping off it again (hard limits made the wave and the cheer stall at the
 * top of each swing and jerk).
 */
export function armAngles(arm: ArmInput, sit: number, walkSwing: number, air: number): ArmAngles {
  const r = arm.raise + 0.35 * air
  // Up to about level the arm rises straight; past that the elbow bends and the forearm comes up beside the head, as in
  // the reference sheet's wave, so a raised hand clears the big head instead of hiding behind it. Past the shoulder's
  // top the rest of the raise bends the elbow further, so a wave wags the forearm, not the whole arm.
  const shoulder = softCap(r, SHOULDER_TOP, 0.12)
  const up = smooth(1.2, 2.1, r)
  let out = ARM.rest + (r < 0 ? r * 0.9 : shoulder * 0.62) + 0.22 * up
  let forward = softCap(softFloor(arm.swing, -1.2, 0.15), 2.6, 0.15) * 0.62 + 0.12 * arm.ext * (1 - up) + walkSwing
  const elbowUp = 0.7 * up + 0.6 * Math.max(0, r - shoulder)
  const elbowForward = 0.12 + softCap(softFloor(arm.swing - 1.0, 0, 0.1), 1.6, 0.15) * 0.32
  const rest = 1 - smooth(0, 1, r)
  forward += 0.55 * sit * rest
  out -= 0.07 * sit * rest
  // ext lengthens the arm: a reaching arm is longer than a hanging one (its rods slide out of the shells)
  return { out, forward, elbowUp, elbowForward, stretch: 1 + 0.45 * clamp(arm.ext, 0, 1) }
}

export interface Pose {
  /** Each joint's matrix, scene (world) units. */
  world: Record<NodeName, Mat4>
  /** Spheres that cast soft shadows and occlusion on the other parts: [x, y, z, radius], world units. 0 head, 1-2 body. */
  occluders: [number, number, number, number][]
  /** Each foot's middle on the ground (x, z) and its height above it, world units. */
  feet: [number, number, number][]
  /** How high the robot is off the ground (hop and lift), world units: the ground shadow fades with it. */
  air: number
}

/** A rotation that turns -y toward `down` (unit), with x kept across. */
function alignDown(down: Vec3): Mat4 {
  const y: Vec3 = [-down[0], -down[1], -down[2]]
  let z: Vec3 = [0 * y[2] - 0 * y[1], 0 * y[0] - 1 * y[2], 1 * y[1] - 0 * y[0]] // (1,0,0) x y
  const zl = Math.hypot(...z) || 1
  z = [z[0] / zl, z[1] / zl, z[2] / zl]
  const x: Vec3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]
  const m = mat4()
  m.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1])
  return m
}
const rel = (a: NodeName, b: NodeName): Vec3 => [PIVOT[a][0] - PIVOT[b][0], PIVOT[a][1] - PIVOT[b][1], PIVOT[a][2] - PIVOT[b][2]]
const T = (v: Vec3) => translation(v[0], v[1], v[2])

/** Poses Otto. */
export function solvePose(p: PoseInput): Pose {
  const hop = hopCurve(p.hop, p.hopHeight)
  const w = clamp(p.walk, 0, 1) * (1 - clamp(p.sit, 0, 1))
  const sit = clamp(p.sit, 0, 1)
  const u = p.walkPhase / (2 * Math.PI)
  const cyc = 2 * Math.PI * u
  // the body: down at each step's contact, up as the feet pass; rocks over the standing foot; shoulders twist against the hips
  const bob = 0.011 * w * (0.5 - 0.5 * Math.cos(2 * cyc)) - 0.004 * w
  const sway = 0.045 * w * Math.sin(cyc)
  const twist = 0.07 * w * Math.sin(cyc)
  const squash = p.squash + hop.squash
  const drop = 0.088 * sit

  // figure space (y up from the ground, figure units), then the whole of it into the scene
  const S = FIGURE.scale
  const root = chain(
    translation(0, FIGURE.ground + p.lift, 0), scaling(S, S, S), translation(0, hop.y, 0), rotY(p.turn),
    scaling(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5),
  )
  const fig: Partial<Record<NodeName, Mat4>> = { root: mat4() }
  const torso = chain(T(PIVOT.torso), translation(0, bob - drop, 0), rotZ(sway), rotY(-twist), rotX(Math.abs(p.lean) * 1.4 + 0.06 * w))
  fig.torso = torso
  // the head turns about its base; while walking it nods a touch after each step and leans against the sway
  const nod = 0.028 * w * Math.sin(2 * cyc + 0.7)
  fig.head = chain(torso, T(rel('head', 'torso')), rotY(p.yaw), rotX(-p.pitch + nod), rotZ(-p.roll - 0.6 * sway))
  const show = clamp(p.antennaShow, 0, 1)
  fig.antenna = chain(fig.head, T(rel('antenna', 'head')), rotX(p.antenna[0]), rotZ(p.antenna[1]), scaling(show, show, show))

  // arms: abduct outward in the side plane, swing forward, bend at the elbow; they swing against the legs when walking
  for (const [s, side, arm, swingSign] of [['L', -1, p.armL, 1], ['R', 1, p.armR, -1]] as const) {
    const walkSwing = 0.32 * w * swingSign * -Math.cos(cyc)
    const g = armAngles(arm, sit, walkSwing, hop.air)
    const shoulder = chain(torso, T(rel(('shoulder' + s) as NodeName, 'torso')), rotX(-g.forward), rotZ(side * g.out))
    const elbow = chain(shoulder, translation(0, -ARM.upper * g.stretch, 0), rotZ(side * g.elbowUp), rotX(-g.elbowForward))
    // the rods stretch along their length; the joints below are placed from the unstretched frames
    fig[('shoulder' + s) as NodeName] = g.stretch === 1 ? shoulder : chain(shoulder, scaling(1, g.stretch, 1))
    fig[('elbow' + s) as NodeName] = g.stretch === 1 ? elbow : chain(elbow, scaling(1, g.stretch, 1))
    fig[('hand' + s) as NodeName] = chain(elbow, translation(0, -ARM.lower * g.stretch, 0), rotZ(side * 0.08 * g.elbowUp))
    // the shells ride the unstretched frames: a reaching arm slides its rods out of them instead of stretching them
    fig[('upperArm' + s) as NodeName] = shoulder
    fig[('foreArm' + s) as NodeName] = elbow
  }

  // feet: step in the walk, lie forward with the soles out when sitting; legs stretch from hip to ankle
  const feet: [number, number, number][] = []
  for (const [s, side, offset] of [['L', -1, 0], ['R', 1, 0.5]] as const) {
    const step = footStep(u + offset, w)
    const rest = PIVOT[('foot' + s) as NodeName]
    const ankle: Vec3 = [
      rest[0] + side * 0.01 * sit,
      rest[1] + step.y + (0.075 - rest[1]) * sit + 0.05 * hop.air,
      rest[2] + step.z + 0.165 * sit,
    ]
    const foot = chain(T(ankle), rotX(step.pitch - 1.45 * sit + 0.25 * hop.air))
    fig[('foot' + s) as NodeName] = foot
    const hip = transformPoint(torso, rel(('leg' + s) as NodeName, 'torso'))
    // the leg ends a little inside the top of the boot, so it never pokes through the sole when he sits
    const end = transformPoint(foot, [0, 0.04, 0])
    const d: Vec3 = [end[0] - hip[0], end[1] - hip[1], end[2] - hip[2]]
    const len = Math.hypot(...d) || 1e-6
    fig[('leg' + s) as NodeName] = chain(T(hip), alignDown([d[0] / len, d[1] / len, d[2] / len]), scaling(1, len / LEG_LENGTH, 1))
    const c = transformPoint(chain(root, foot), [0, -0.03, 0.02])
    feet.push([c[0], c[2], c[1] - FIGURE.ground])
  }

  const world = {} as Record<NodeName, Mat4>
  for (const n of NODES) world[n] = multiply(mat4(), root, fig[n] ?? mat4())
  const sphere = (m: Mat4, local: Vec3, r: number): [number, number, number, number] => {
    const c = transformPoint(m, local)
    return [c[0], c[1], c[2], r * S]
  }
  const occluders = [
    sphere(world.head, [0, 0.26, -0.005], 0.3),
    sphere(world.torso, [0, 0.085, 0.01], 0.21),
    sphere(world.torso, [0, 0.25, 0.0], 0.165),
  ]
  return { world, occluders, feet, air: p.lift + hop.y * S }
}

export interface MotionInput {
  /** Stage speed, px/s (+ to the right). */
  travel: number
  yaw: number
  pitch: number
  roll: number
  /** Reduced motion (D-07): no walk cycle, no hop, no wobble. */
  still: boolean
}

/** The timing state behind the moves. step() returns true while anything still moves. */
export class Motion {
  walkPhase = 0
  walk = 0
  hop = -1
  antenna: [number, number] = [0, 0]
  private vel: [number, number] = [0, 0]
  private last: [number, number, number] | null = null

  /** Starts a hop unless one is already in the air. */
  tap(): boolean {
    if (this.hop >= 0 && this.hop < HOP_S) return false
    this.hop = 0
    return true
  }

  get hopping(): boolean { return this.hop >= 0 && this.hop < HOP_S }

  step(dt: number, input: MotionInput): boolean {
    if (input.still) {
      this.walk = 0; this.walkPhase = 0; this.hop = -1
      this.antenna = [0, 0]; this.vel = [0, 0]; this.last = null
      return false
    }
    // walking: eases in and out; the cycle runs faster the faster the stage moves
    const speed = Math.abs(input.travel)
    const want = clamp(speed / 60, 0, 1)
    this.walk += (want - this.walk) * (1 - Math.exp(-10 * dt))
    if (this.walk < 1e-3 && want === 0) { this.walk = 0; this.walkPhase = 0 }
    if (this.walk > 0) this.walkPhase = (this.walkPhase + dt * (6.5 + 5 * Math.min(1, speed / 260))) % (Math.PI * 4)
    // the hop
    if (this.hop >= 0) { this.hop += dt; if (this.hop >= HOP_S) this.hop = -1 }
    // the antenna lags behind the head and springs back: its target leans against the head's angular speed
    const now: [number, number, number] = [input.yaw, input.pitch, input.roll]
    const prev = this.last ?? now
    this.last = now
    const k = 1 / Math.max(dt, 1e-3)
    const yawV = (now[0] - prev[0]) * k, pitchV = (now[1] - prev[1]) * k, rollV = (now[2] - prev[2]) * k
    const hopV = this.hop >= 0 ? (hopCurve(this.hop, 1).y - hopCurve(this.hop - dt, 1).y) * k : 0
    const target: [number, number] = [
      clamp(0.06 * pitchV - 0.25 * hopV, -0.35, 0.35),
      clamp(-0.06 * rollV + 0.05 * yawV, -0.35, 0.35),
    ]
    if (this.walk > 0) target[1] += 0.05 * this.walk * Math.sin(this.walkPhase - 0.8)
    const n = Math.max(1, Math.ceil(dt / 0.008))
    const h = dt / n
    for (let i = 0; i < n; i++) for (const j of [0, 1] as const) {
      this.vel[j] += (-240 * (this.antenna[j] - target[j]) - 9 * this.vel[j]) * h
      this.antenna[j] += this.vel[j] * h
    }
    const springing = Math.abs(this.antenna[0]) + Math.abs(this.antenna[1]) > 2e-3 || Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 2e-2
    if (!springing && this.walk === 0) { this.antenna = [0, 0]; this.vel = [0, 0] }
    return this.walk > 0 || this.hop >= 0 || springing
  }
}
