// Otto's body, built from a few smooth shapes when the renderer starts (no model file to download).
// Proportions are measured off Raghav's reference sheet (its front, back and near-side views, in figure units): a big soft pillow of a head with a light grey frame that rolls round into
// it, a dark screen, ear discs and a V antenna; a pear of a body; short tapered arms with mitten hands (a clear thumb);
// stubby legs and rounded boots.
//
// He is built like a small robot, not one piece of clay: every part is a rigid shell on its own joint, and the joints
// show. Dark graphite ball joints sit in the gaps at the neck, waist, shoulders, elbows, wrists, hips and ankles; the
// shells have rolled (bevelled) ends that catch the light; the body is a chest and a pelvis turning on a waist ring.
// Thin trim rings in the eyes' colour sit where the arm shells and the boots meet their joints.
// Where the rig lengthens a limb (a reaching arm, a stepping leg), a dark rod slides out of the shells like a piston,
// so no shell is ever stretched.
//
// Figure units: the ground is y 0 and the top of the head is y 1. +x is the viewer's right (Otto's own left), +z points
// at the viewer. The renderer scales the figure by FIGURE.scale and puts the ground at FIGURE.ground.
import {
  capsule, finish, catmull, merge, ringSurface, signedVolume, squircle, superquadric, transformMesh, tubeLoop, rotX, rotZ,
  translation, chain, type Mesh, type Vec3,
} from './mesh'

export const FIGURE = { scale: 3.19, ground: -2.03 } as const

export type NodeName =
  | 'root' | 'torso' | 'head' | 'antenna'
  | 'shoulderL' | 'elbowL' | 'handL' | 'shoulderR' | 'elbowR' | 'handR'
  | 'legL' | 'legR' | 'footL' | 'footR'
  // the arm shells: the shoulder's and elbow's frames without the stretch, so a reaching arm slides out of them
  | 'upperArmL' | 'foreArmL' | 'upperArmR' | 'foreArmR'
export const NODES: readonly NodeName[] = [
  'root', 'torso', 'head', 'antenna', 'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR', 'legL', 'legR', 'footL', 'footR',
  'upperArmL', 'foreArmL', 'upperArmR', 'foreArmR',
]

/** Where each joint sits at rest, in figure units. L is the viewer's left (-x), as in ClayControl's armL. */
export const PIVOT: Readonly<Record<NodeName, Vec3>> = {
  root: [0, 0, 0],
  torso: [0, 0.115, 0],
  head: [0, 0.455, 0],
  antenna: [0, 0.998, 0.0],
  shoulderL: [-0.19, 0.405, 0.03], elbowL: [-0.233, 0.313, 0.03], handL: [-0.264, 0.244, 0.03],
  shoulderR: [0.19, 0.405, 0.03], elbowR: [0.233, 0.313, 0.03], handR: [0.264, 0.244, 0.03],
  legL: [-0.105, 0.13, 0.0], legR: [0.105, 0.13, 0.0],
  footL: [-0.105, 0.075, 0.0], footR: [0.105, 0.075, 0.0],
  upperArmL: [-0.19, 0.405, 0.03], foreArmL: [-0.233, 0.313, 0.03],
  upperArmR: [0.19, 0.405, 0.03], foreArmR: [0.233, 0.313, 0.03],
}

// ---------------------------------------------------------------- measurements (figure units)
/**
 * The head: a squircle front of half size a x b, a pillow back, the frame rolling round into the screen. Measured off
 * Raghav's sheet: it reaches down to 0.43, so it sits on the shoulders. The frame rolls further in at the top and bottom
 * (rollB) than at the sides (rollA), so from the side the front corners are as round as the back ones.
 */
export const HEAD = {
  centre: [0, 0.715, 0] as Vec3,
  a: 0.335, b: 0.285, m: 3.8,
  back: -0.245, front: 0.26,
  backRound: 0.25, rollA: 0.04, rollB: 0.085, bulge: 0.02,
} as const
/** The screen, in the head's frame: centre, half size and corner exponent, depth at its middle and edge. */
export const SCREEN = { centre: [0, 0.715] as [number, number], a: 0.28, b: 0.18, m: 4.2, zMid: 0.242, zEdge: 0.232 } as const
/**
 * The face is drawn in the old visor's units (q): q.xy = VISOR_AT + (screen point - screen centre) / k, so every glyph,
 * prop and mouth keeps its numbers. FACE_Z (0.86) is the screen's depth in q.
 */
export const FACE_K = 0.235
export const FACE_MAP = {
  cx: SCREEN.centre[0], cy: SCREEN.centre[1] - PIVOT.head[1], k: FACE_K,
  /** head-frame z that maps to q.z 0, so the screen (zMid) sits at q.z 0.86 */
  zc: SCREEN.zMid - 0.86 * FACE_K,
} as const
/** Where the neck props (bow tie, scarf) sit: the top of the body, just under the head. */
export const NECK_Y = 0.39
export const EAR = { x: 0.35, y: 0.69, z: -0.005, r: 0.098, t: 0.04 } as const
export const ANTENNA = { stem: 0.058, tip: [0.078, 0.228] as [number, number], r: 0.02, base: 0.032 } as const
/**
 * The pear: (height, half width), bottom pole to top pole, off the sheet's front and back views: short, widest low down,
 * narrowing under the head. Its depth is a share of its width, deeper low down, and the belly sits a little forward.
 */
const TORSO_PROFILE: [number, number][] = [
  [0.09, 0], [0.093, 0.12], [0.102, 0.175], [0.12, 0.203], [0.15, 0.215], [0.2, 0.216], [0.26, 0.208],
  [0.32, 0.195], [0.38, 0.178], [0.42, 0.163], [0.45, 0.146], [0.48, 0.11], [0.5, 0.055], [0.505, 0],
]
const TORSO_DEPTH = 0.78
const TORSO_EXP = 2.45
/** Arms taper from the elbow to the wrist; the mitten is a flat paddle with a thumb on the inside, toward the front. */
export const ARM = { upper: 0.1, lower: 0.075, r0: 0.05, r1: 0.054, r2: 0.042, rest: 0.4 } as const
export const HAND = { r: [0.05, 0.065, 0.06] as Vec3, at: -0.06 } as const
export const LEG = { r: 0.04 } as const
/** A boot: a short round shaft up into the body on a sole that runs forward (foot frame: the ankle at the origin). */
export const FOOT = {
  shaft: { r: [0.066, 0.055, 0.066] as Vec3, e: [2.6, 3.2, 2.6] as Vec3, at: [0, 0.0, 0.0] as Vec3 },
  sole: { r: [0.074, 0.037, 0.11] as Vec3, e: [2.8, 2.6, 2.7] as Vec3, at: [0, -0.037, 0.03] as Vec3 },
} as const

/**
 * The joints: ball joints (radius) in the gaps between the shells, and the rods a stretching limb slides out on. The
 * shells stop short of each joint by a little more than the gap, so a dark ring shows round every joint at any angle.
 */
export const JOINT = {
  neck: { y: 0.418, r: 0.165, h: 0.026 },
  /** Where the pelvis ends underneath: high enough that the hip joints and legs show from the front. */
  pelvisBottom: 0.158,
  /** The head's seam: a dark line round the shell where its back meets its sides (depth from the head's centre). */
  headSeam: { z: 0.005, r: 0.0055 },
  waist: { lo: 0.203, hi: 0.215, scale: 0.965 },
  shoulder: 0.036, elbow: 0.031, wrist: 0.025, hip: 0.037, ankle: 0.029,
  upperRod: 0.022, lowerRod: 0.019, legRod: 0.03,
  /** Where the shells end along the arm (shoulder frame, then elbow frame), and their rolled ends. */
  upper: [-0.02, -0.093] as [number, number], fore: [-0.017, -0.068] as [number, number], bevel: 0.014,
  /** How much fuller the arm shells are than the bare arm, so they read as covers over the mechanism. */
  shellScale: 1.14,
  /** The thin trim rings in the eyes' colour where each shell meets its joint: half height, and how far they stand out. */
  ring: { h: 0.0045, out: 0.003 },
} as const

export type MaterialName = 'body' | 'shell' | 'frame' | 'accent' | 'screen' | 'joint' | 'trim'
export interface Part {
  name: string
  node: NodeName
  material: MaterialName
  /** In the node's own frame: figure units with the joint at the origin. */
  mesh: Mesh
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const at = (mesh: Mesh, offset: Vec3) => transformMesh(mesh, translation(offset[0], offset[1], offset[2]))
/** Flips a closed mesh inside out if it was built facing in. */
function outward(mesh: Mesh): Mesh {
  if (signedVolume(mesh) >= 0) return mesh
  const idx = mesh.indices.slice()
  for (let t = 0; t < idx.length; t += 3) { const j = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = j }
  const nrm = mesh.normals.map(v => -v)
  return { positions: mesh.positions, normals: nrm, indices: idx }
}

/** Splits one smooth ring surface into pieces by ring index, keeping the shared normals so no seam shows. */
function splitRings(rings: Vec3[][], cuts: number[]): Mesh[] {
  const whole = ringSurface(rings)
  const starts: number[] = []
  let n = 0
  for (const r of rings) { starts.push(n); n += r.length }
  const ringOf = (v: number) => { let r = 0; while (r + 1 < starts.length && starts[r + 1] <= v) r++; return r }
  const bounds = [0, ...cuts, rings.length - 1]
  const out: Mesh[] = []
  for (let s = 0; s + 1 < bounds.length; s++) {
    const lo = bounds[s], hi = bounds[s + 1]
    const map = new Map<number, number>()
    const pos: number[] = [], nrm: number[] = [], idx: number[] = []
    for (let t = 0; t < whole.indices.length; t += 3) {
      const tri = [whole.indices[t], whole.indices[t + 1], whole.indices[t + 2]]
      // a triangle belongs to the band of its lowest ring
      const r = Math.min(...tri.map(ringOf))
      if (r < lo || r >= hi) continue
      for (const v of tri) {
        let m = map.get(v)
        if (m === undefined) {
          m = pos.length / 3
          map.set(v, m)
          pos.push(whole.positions[v * 3], whole.positions[v * 3 + 1], whole.positions[v * 3 + 2])
          nrm.push(whole.normals[v * 3], whole.normals[v * 3 + 1], whole.normals[v * 3 + 2])
        }
        idx.push(m)
      }
    }
    out.push(finish(pos, idx, nrm))
  }
  return out
}

/**
 * The head as one closed surface, front to back along z, then cut into the shell, the frame and the screen. Each ring is a
 * squircle of half size (a, b) round (0, cy) with exponent m, at depth z.
 */
export function headMeshes(segments = 64): { shell: Mesh; frame: Mesh; screen: Mesh } {
  const { a, b, m, back, front, backRound, rollA, rollB, bulge } = HEAD
  const C = HEAD.centre
  type Ring = { a: number; b: number; cy: number; m: number; z: number }
  const R: Ring[] = []
  // back pole, then the pillow rounding of the back
  R.push({ a: 0, b: 0, cy: 0, m, z: back })
  const P = 2.1
  for (let i = 1; i <= 12; i++) {
    const f = i / 12
    const s = Math.pow(1 - Math.pow(1 - f, P), 1 / P)
    R.push({ a: a * s, b: b * s, cy: 0, m, z: back + backRound * f })
  }
  // the sides, a little fuller in the middle, like a pillow
  const z0 = back + backRound, z1 = front - rollB
  for (let i = 1; i <= 8; i++) {
    const f = i / 8
    const s = 1 + bulge * Math.sin(Math.PI * f)
    R.push({ a: a * s, b: b * s, cy: 0, m, z: z0 + (z1 - z0) * f })
  }
  const frameStart = R.length - 1
  // the frame rolls round the front edge, further at the top and bottom than at the sides
  for (let i = 1; i <= 10; i++) {
    const th = (Math.PI / 2) * (i / 10)
    const c = 1 - Math.cos(th)
    R.push({ a: a - rollA * c, b: b - rollB * c, cy: 0, m, z: z1 + rollB * Math.sin(th) })
  }
  // across the front of the frame to the screen's edge, easing the shape from the head's squircle to the screen's
  const sy = SCREEN.centre[1] - C[1]
  const lip = 0.014
  for (let i = 1; i <= 6; i++) {
    const f = i / 6
    const e = f * f * (3 - 2 * f)
    R.push({
      a: (a - rollA) + (SCREEN.a + lip - (a - rollA)) * e,
      b: (b - rollB) + (SCREEN.b + lip - (b - rollB)) * e,
      cy: sy * e, m: m + (SCREEN.m - m) * e, z: front - 0.004 * Math.sin(Math.PI * f),
    })
  }
  // a soft lip down into the screen
  for (let i = 1; i <= 4; i++) {
    const th = (Math.PI / 2) * (i / 4)
    R.push({ a: SCREEN.a + lip * Math.cos(th), b: SCREEN.b + lip * Math.cos(th), cy: sy, m: SCREEN.m, z: front - (front - SCREEN.zEdge) * Math.sin(th) })
  }
  const screenStart = R.length - 1
  // the screen: a gentle dome
  for (let i = 1; i <= 10; i++) {
    const f = 1 - i / 10
    R.push({ a: SCREEN.a * f, b: SCREEN.b * f, cy: sy, m: SCREEN.m, z: SCREEN.zMid + (SCREEN.zEdge - SCREEN.zMid) * f * f })
  }
  // rings to points: x = a*cos, y = cy + b*sin; going round counter-clockwise seen from +z
  const rings: Vec3[][] = R.map(r => {
    if (r.a < 1e-6) return [[C[0], C[1] + r.cy, C[2] + r.z]]
    const ring: Vec3[] = []
    for (let j = 0; j < segments; j++) {
      const [x, y] = squircle((2 * Math.PI * j) / segments, r.a, r.b, r.m)
      ring.push([C[0] + x, C[1] + r.cy + y, C[2] + r.z])
    }
    return ring
  })
  let [shell, frame, screen] = splitRings(rings, [frameStart, screenStart])
  // ringSurface assumes rings run up +y; ours run along +z, so check which way the faces point and flip if needed
  if (signedVolume(ringSurface(rings)) < 0) {
    const flip = (mm: Mesh): Mesh => {
      const idx = mm.indices.slice()
      for (let t = 0; t < idx.length; t += 3) { const j = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = j }
      return { positions: mm.positions, normals: mm.normals.map(v => -v), indices: idx }
    }
    shell = flip(shell); frame = flip(frame); screen = flip(screen)
  }
  return { shell, frame, screen }
}

/** The pear's half width at height y (the profile, interpolated). */
const PEAR = catmull(TORSO_PROFILE, 5)
function pearR(y: number): number {
  if (y <= PEAR[0][0]) return PEAR[0][1]
  for (let k = 1; k < PEAR.length; k++) {
    if (PEAR[k][0] >= y) { const [y0, r0] = PEAR[k - 1], [y1, r1] = PEAR[k]; return r0 + (r1 - r0) * (y - y0) / Math.max(1e-6, y1 - y0) }
  }
  return 0
}
/**
 * A piece of the pear between two heights, each open end closed by a rolled (bevelled) edge turning in to a flat cap.
 * scale shrinks it (the waist ring sits inside the shells).
 */
function pearPiece(y0: number, y1: number, roll0: number, roll1: number, scale = 1): Mesh {
  const low = (y: number) => Math.max(0, Math.min(1, (0.36 - y) / 0.26))
  // the profile as (y, r): the pear's own curve between the ends, then a quarter round at each rolled end
  const prof: [number, number][] = []
  const edge = (y: number, r: number, roll: number, dir: -1 | 1) => {
    // dir -1: the bottom end (curving down to a cap); +1: the top end
    const pts: [number, number][] = []
    for (let k = 0; k <= 5; k++) {
      const a = (Math.PI / 2) * (k / 5)
      pts.push([y - dir * roll + dir * roll * Math.sin(a), r - roll + roll * Math.cos(a)])
    }
    return pts
  }
  if (roll0 > 0) { prof.push([y0, 0]); prof.push(...edge(y0, pearR(y0 + roll0) * scale, roll0, -1).reverse()) }
  const a0 = roll0 > 0 ? y0 + roll0 : y0, a1 = roll1 > 0 ? y1 - roll1 : y1
  for (const [y, r] of PEAR) if (y > a0 + 1e-4 && y < a1 - 1e-4) prof.push([y, r * scale])
  if (roll1 > 0) { prof.push(...edge(y1, pearR(y1 - roll1) * scale, roll1, 1)); prof.push([y1, 0]) }
  else prof.push([y1, 0])
  if (roll0 === 0) prof.unshift([y0, 0])
  const rings: Vec3[][] = prof.map(([y, r]) => {
    const dz = 0.03 * low(y)
    if (r < 1e-6) return [[0, y, dz]]
    const ring: Vec3[] = []
    for (let j = 0; j < 56; j++) {
      const [x, z] = squircle((2 * Math.PI * j) / 56, r, r * (TORSO_DEPTH + 0.06 * low(y)), TORSO_EXP)
      ring.push([x, y, -z + dz])
    }
    return ring
  })
  return outward(ringSurface(rings))
}
/** The body: a pelvis and a chest, with the waist ring between them. */
function torsoMeshes(): { pelvis: Mesh; waist: Mesh; chest: Mesh } {
  const { lo, hi, scale } = JOINT.waist
  return {
    pelvis: pearPiece(JOINT.pelvisBottom, lo + 0.003, 0.016, 0.006),
    waist: pearPiece(lo - 0.004, hi + 0.004, 0.004, 0.004, scale),
    chest: pearPiece(hi - 0.003, TORSO_PROFILE[TORSO_PROFILE.length - 1][0], 0.006, 0),
  }
}
/** The head's seam: a thin dark line round the shell where its rounded back meets its sides, so the head reads as two halves fitted together. */
function headSeam(): Mesh {
  const { a, b, m, back, backRound } = HEAD
  const { z, r } = JOINT.headSeam
  const f = Math.min(1, Math.max(0, (z - back) / backRound))
  const sc = Math.pow(1 - Math.pow(1 - f, 2.1), 1 / 2.1)
  const path: [number, number][] = []
  for (let j = 0; j < 96; j++) path.push(squircle((2 * Math.PI * j) / 96, a * sc, b * sc, m))
  const C = HEAD.centre
  return outward(tubeLoop(path, (u, v, _out, up) => [C[0] + u, C[1] + v, C[2] + z + up], r, r, 10))
}
/** The neck: a dark collar between the chest and the head, so the head reads as a unit sitting on a joint. */
function neckMesh(): Mesh {
  const { y, r, h } = JOINT.neck
  return at(outward(superquadric([r, h / 2, r * 0.8], [2, 2.6, 2], 40, 10)), [0, y, 0.005])
}

/** A closed tube along -y from y0 down to y1, radius r0 to r1, each end rolled over (bevelled) to a flat cap. */
function shellTube(y0: number, y1: number, r0: number, r1: number, bevel: number, segments = 22): Mesh {
  const prof: [number, number][] = [[y1, 0]]
  for (let k = 0; k <= 4; k++) { const a = (Math.PI / 2) * (k / 4); prof.push([y1 + bevel - bevel * Math.cos(a), r1 - bevel + bevel * Math.sin(a)]) }
  for (let k = 4; k >= 0; k--) { const a = (Math.PI / 2) * (k / 4); prof.push([y0 - bevel + bevel * Math.cos(a), r0 - bevel + bevel * Math.sin(a)]) }
  prof.push([y0, 0])
  const rings: Vec3[][] = prof.map(([y, r]) => {
    if (r < 1e-6) return [[0, y, 0]]
    const ring: Vec3[] = []
    for (let j = 0; j < segments; j++) { const t = (2 * Math.PI * j) / segments; ring.push([r * Math.cos(t), y, -r * Math.sin(t)]) }
    return ring
  })
  return outward(ringSurface(rings))
}
const ball = (r: number, centre: Vec3 = [0, 0, 0]) => at(outward(superquadric([r, r, r], [2, 2, 2], 20, 12)), centre)
/** A thin trim ring round a limb at y (in its frame), radius r. */
const ring = (y: number, r: number) => shellTube(y + JOINT.ring.h, y - JOINT.ring.h, r + JOINT.ring.out, r + JOINT.ring.out, JOINT.ring.h * 0.9, 26)
/** A rod along -y from the joint, length len: it is the part the rig stretches. */
const rod = (r: number, len: number) => outward(capsule([0, 0, 0], [0, -len, 0], r, r, 14, 3))

function earMesh(side: -1 | 1): Mesh {
  // the cap stands a little off the head on a dark hub, like a rotary joint
  const e = superquadric([EAR.t * 0.85, EAR.r * 0.94, EAR.r * 0.94], [2.6, 2.0, 2.0], 28, 16)
  return at(e, [side * (EAR.x + 0.012), EAR.y, EAR.z])
}
function earHub(side: -1 | 1): Mesh {
  const e = superquadric([EAR.t * 0.7, EAR.r * 0.74, EAR.r * 0.74], [2.4, 2.0, 2.0], 24, 12)
  return at(outward(e), [side * (EAR.x - 0.006), EAR.y, EAR.z])
}

function antennaMesh(): Mesh {
  const base = superquadric([ANTENNA.base, 0.012, ANTENNA.base], [2, 2.4, 2], 20, 8)
  const stem = capsule([0, 0, 0], [0, ANTENNA.stem, 0], ANTENNA.r, ANTENNA.r, 12, 4)
  const arms = ([-1, 1] as const).map(s =>
    capsule([0, ANTENNA.stem - 0.004, 0], [s * ANTENNA.tip[0], ANTENNA.tip[1], 0], ANTENNA.r, ANTENNA.r * 1.12, 12, 4))
  return merge(outward(base), outward(stem), ...arms.map(outward))
}

/** One arm, in its shoulder's frame (hanging along -y): a shell over the upper arm, and separately the forearm and the mitten. */
const SH = JOINT.shellScale
function upperArm(): Mesh { const [a, b] = JOINT.upper; return shellTube(a, b, ARM.r0 * SH, ARM.r1 * SH, JOINT.bevel) }
function foreArm(): Mesh { const [a, b] = JOINT.fore; return shellTube(a, b, ARM.r1 * 0.96 * SH, ARM.r2 * SH, JOINT.bevel) }
function mitten(side: -1 | 1): Mesh {
  // the palm, and a thumb on the inside toward the front, angled up and out so it reads from the front and the side
  const palm = outward(superquadric(HAND.r, [2.3, 2.2, 2.3], 24, 14))
  const thumb = outward(superquadric([0.021, 0.033, 0.022], [2, 2, 2], 14, 10))
  const inner = -side
  const t = chain(translation(inner * 0.034, -0.012, 0.026), rotZ(-inner * 0.55), rotX(-0.4))
  return merge(at(palm, [0, HAND.at, 0]), transformMesh(thumb, t))
}
function footMesh(): Mesh {
  const { shaft, sole } = FOOT
  // the boot's cuff is a short shell with a rolled top; the ankle joint shows above it
  const cuff = shellTube(0.014, -0.02, shaft.r[0], shaft.r[0] * 1.02, 0.012, 28)
  return merge(at(cuff, shaft.at), at(outward(superquadric(sole.r, sole.e, 28, 16)), sole.at))
}

/** Every part of Otto, each in its joint's frame. */
export function buildOtto(): Part[] {
  const parts: Part[] = []
  const add = (name: string, node: NodeName, material: MaterialName, worldMesh: Mesh) =>
    parts.push({ name, node, material, mesh: at(worldMesh, sub([0, 0, 0], PIVOT[node])) })
  const local = (name: string, node: NodeName, material: MaterialName, mesh: Mesh) => parts.push({ name, node, material, mesh })

  const body = torsoMeshes()
  add('pelvis', 'torso', 'body', body.pelvis)
  add('waist', 'torso', 'joint', body.waist)
  add('torso', 'torso', 'body', body.chest)
  add('neck', 'torso', 'joint', neckMesh())
  const head = headMeshes()
  add('head_shell', 'head', 'shell', head.shell)
  add('head_frame', 'head', 'frame', head.frame)
  add('head_seam', 'head', 'joint', headSeam())
  add('screen', 'head', 'screen', head.screen)
  add('ear_hub_L', 'head', 'joint', earHub(-1))
  add('ear_hub_R', 'head', 'joint', earHub(1))
  add('ear_L', 'head', 'accent', earMesh(-1))
  add('ear_R', 'head', 'accent', earMesh(1))
  local('antenna', 'antenna', 'accent', antennaMesh())
  for (const [s, side] of [['L', -1], ['R', 1]] as const) {
    const n = (k: string) => (k + s) as NodeName
    // joints and rods (the rods stretch with the rig; the balls and shells never do)
    local('shoulder_joint_' + s, n('upperArm'), 'joint', ball(JOINT.shoulder))
    local('upper_rod_' + s, n('shoulder'), 'joint', rod(JOINT.upperRod, ARM.upper))
    local('elbow_joint_' + s, n('foreArm'), 'joint', ball(JOINT.elbow))
    local('lower_rod_' + s, n('elbow'), 'joint', rod(JOINT.lowerRod, ARM.lower))
    local('wrist_joint_' + s, n('hand'), 'joint', ball(JOINT.wrist))
    add('hip_joint_' + s, 'torso', 'joint', ball(JOINT.hip, PIVOT[n('leg')]))
    local('leg_' + s, n('leg'), 'joint', rod(JOINT.legRod, LEG_LENGTH))
    local('foot_ankle_' + s, n('foot'), 'joint', ball(JOINT.ankle, [0, 0.024, 0]))
    // the shells
    local('upper_arm_' + s, n('upperArm'), 'body', upperArm())
    local('fore_arm_' + s, n('foreArm'), 'body', foreArm())
    local('hand_' + s, n('hand'), 'accent', mitten(side))
    local('foot_' + s, n('foot'), 'accent', footMesh())
    // trim rings where the shells meet their joints, in the eyes' colour: they mark each joint at a glance
    local('ring_shoulder_' + s, n('upperArm'), 'trim', ring(JOINT.upper[0] - 0.007, ARM.r0 * SH))
    local('ring_elbow_' + s, n('foreArm'), 'trim', ring(JOINT.fore[0] - 0.007, ARM.r1 * 0.96 * SH))
    local('ring_ankle_' + s, n('foot'), 'trim', ring(FOOT.shaft.at[1] + 0.006, FOOT.shaft.r[0] * 1.01))
  }
  return parts
}

/** Rest length of a leg, hip to ankle: the rig stretches the leg mesh between the two. */
export const LEG_LENGTH = PIVOT.legL[1] - PIVOT.footL[1]
