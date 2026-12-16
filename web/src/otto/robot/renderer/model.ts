// Otto's body, built from a few smooth shapes when the renderer starts (no model file to download).
// Proportions are measured off Raghav's reference sheet (its front, back and near-side views, in figure units): a big soft pillow of a head with a light grey frame that rolls round into
// it, a dark screen, ear discs and a V antenna; a pear of a body; short tapered arms with toy ball hands (a round palm,
// a thumb peg and two finger pegs);
// stubby legs and rounded boots.
//
// He is built like a small robot, not one piece of clay: every part is its own piece on its own joint, and the joints
// show. Dark graphite ball joints sit at the shoulders, elbows and hips, a dark collar at the neck, and the body is a
// chest and a pelvis turning on a thin waist ring; a seam runs round the head.
// The arms are vinyl-toy soft: short rounded pills between fat ball joints, one deep-gold ring round each arm joint
// like a socket, one more at each wrist, and the ankles hidden in soft cuffs.
//
// Figure units: the ground is y 0 and the top of the head is y 1. +x is the viewer's right (Otto's own left), +z points
// at the viewer. The renderer scales the figure by FIGURE.scale and puts the ground at FIGURE.ground.
import {
  capsule, finish, catmull, merge, place, ringSurface, signedVolume, squircle, superquadric, transformMesh, tubeLoop,
  translation, type Mesh, type Vec3,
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
/** Arms taper from the elbow to the wrist, which ends in a ball hand (HAND). */
export const ARM = { upper: 0.1, lower: 0.075, r0: 0.05, r1: 0.054, r2: 0.042, rest: 0.4 } as const
/**
 * The hand, in the hand's frame (the wrist at the origin, hanging along -y), built like a vinyl toy's: a round ball of a
 * palm a little wider than the forearm, a ring at the wrist where it meets the arm, and three stubby grey pegs: a thumb
 * set apart on the inner side pointing forward, and two fingers close together at the lower front that curl forward.
 * Each ends in a small round cap in the rings' colour, a little narrower than the peg.
 */
export const HAND = {
  /** The palm ball: its radius and how far below the wrist its centre sits. */
  palm: { r: 0.064, at: -0.062 },
  /** The wrist's ring: how far below the wrist, and its radius (it sits where the ball meets the forearm). */
  cuff: { at: -0.004, r: 0.036 },
  /** The pegs: where each leaves the ball (a direction from its centre, x toward the body), its radius, how far its
   *  first segment stands out past the ball, then the direction and length of the segment it curls into. The thumb
   *  stands apart on the inner side pointing forward; the two fingers leave the lower front close together, pointing
   *  down, and curl forward. */
  thumb: { dir: [0.8, -0.12, 0.59] as Vec3, r: 0.019, out: 0.014, curl: [0.4, -0.1, 0.91] as Vec3, len: 0.03 },
  fingers: [[0.22, -0.84, 0.49], [-0.12, -0.86, 0.5]] as Vec3[],
  peg: { r: 0.019, out: 0.016, curl: [0, -0.35, 0.94] as Vec3, len: 0.034 },
  /** Each peg's round cap: its half length, as a fraction of the peg's radius (it is a little narrower than the peg). */
  tip: 0.45,
} as const
export const LEG = { r: 0.04 } as const
/**
 * A boot (foot frame: the ankle at the origin, the ground at y -0.075): one soft rounded shoe whose toe runs forward of
 * the ankle, whose back rises into a rounded collar that hides the ankle, on a slightly wider dark sole.
 */
export const FOOT = {
  shoe: { r: [0.066, 0.036, 0.098] as Vec3, e: [2.5, 2.6, 2.5] as Vec3, at: [0, -0.033, 0.024] as Vec3 },
  collar: { h: 0.034, w: 0.04, z: -0.004 },
  sole: { r: [0.0685, 0.008, 0.1005] as Vec3, e: [2.5, 2.4, 2.5] as Vec3, at: [0, -0.067, 0.024] as Vec3 },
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
  /** Fat ball joints, about 85% of the limb's width, like a vinyl toy's: only the shoulders, elbows and hips show. */
  shoulder: 0.046, elbow: 0.043, hip: 0.046,
  /** The leg's core between hip and boot: thick, and mostly hidden by the hip ball and the boot's cuff. */
  legCore: 0.04,
  /** The arm's soft segments, as rounded pills (centre down the limb, and radii across, along, across). */
  upperPill: { at: -0.06, r: [0.056, 0.054, 0.056] as Vec3, taper: 0.08 },
  forePill: { at: -0.046, r: [0.052, 0.047, 0.052] as Vec3, taper: 0.12 },
  /** One ring per joint, round the ball like a socket: half height, and how far it stands off the ball. */
  ring: { h: 0.009, out: 0.005 },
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
const ring = (y: number, r: number) => shellTube(y + JOINT.ring.h, y - JOINT.ring.h, r + JOINT.ring.out, r + JOINT.ring.out, JOINT.ring.h * 0.98, 32)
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

/**
 * One arm, in its shoulder's frame (hanging along -y): two short, soft pills (no flat faces anywhere) between fat ball
 * joints, and the ball hand with a ring at the wrist. The pills ride the rig's stretching frames, so a reaching
 * arm lengthens its pills a little instead of opening a gap.
 */
/** A mesh with every point moved by `f`, and smooth normals worked out again from its faces. */
function warp(mesh: Mesh, f: (p: Vec3) => Vec3): Mesh {
  const pos: number[] = []
  for (let v = 0; v < mesh.positions.length; v += 3) pos.push(...f([mesh.positions[v], mesh.positions[v + 1], mesh.positions[v + 2]]))
  return finish(pos, Array.from(mesh.indices))
}
/** A soft arm segment: a rounded pill with straight-ish sides that narrows toward the hand, so the arm reads as one limb. */
const pill = (p: { at: number; r: Vec3; taper: number }) =>
  outward(warp(superquadric(p.r, [2.3, 3.0, 2.3], 28, 18), ([x, y, z]) => {
    const k = 1 + p.taper * (y / p.r[1])
    return [x * k, y + p.at, z * k]
  }))
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
/** Where each of the hand's pegs points (thumb first), mirrored so the thumb is always on the side toward the body. */
type Peg = { root: Vec3; knuckle: Vec3; d: Vec3; tip: Vec3; r: number }
const fromPalm = (d: Vec3, k: number): Vec3 => [d[0] * k, HAND.palm.at + d[1] * k, d[2] * k]
const pegs = (side: -1 | 1): Peg[] => {
  const flip = ([x, y, z]: Vec3) => unit([x * -side, y, z])
  const peg = (dir: Vec3, r: number, out: number, curl: Vec3, len: number): Peg => {
    const d0 = flip(dir), d = flip(curl)
    const knuckle = fromPalm(d0, HAND.palm.r + out - r * 0.4)
    return {
      root: fromPalm(d0, HAND.palm.r * 0.6), knuckle, d, r,
      tip: [knuckle[0] + d[0] * len, knuckle[1] + d[1] * len, knuckle[2] + d[2] * len],
    }
  }
  const { thumb, peg: f } = HAND
  return [
    peg(thumb.dir, thumb.r, thumb.out, thumb.curl, thumb.len),
    ...HAND.fingers.map(dir => peg(dir, f.r, f.out, f.curl, f.len)),
  ]
}
function mitten(side: -1 | 1): Mesh {
  const { palm } = HAND
  const ballMesh = outward(superquadric([palm.r, palm.r, palm.r], [2, 2, 2], 40, 26))
  // each peg is two round-ended segments: out of the ball, then curled at a soft knuckle toward its tip, where its
  // round end stops just under the cap
  const shafts = pegs(side).flatMap(({ root, knuckle, d, tip, r }) => [
    outward(capsule(root, knuckle, r, r, 18, 4)),
    outward(capsule(knuckle, [tip[0] - d[0] * r, tip[1] - d[1] * r, tip[2] - d[2] * r], r, r, 18, 4)),
  ])
  return merge(at(ballMesh, [0, palm.at, 0]), ...shafts)
}
function fingertips(side: -1 | 1): Mesh {
  const { tip: t } = HAND
  return merge(...pegs(side).map(({ d, tip, r }) => {
    // a small round cap, narrower than the peg, over the very end of its dome, so the grey peg reads first and the
    // yellow is only an accent at the tip
    const h = r * t
    const c: Vec3 = [tip[0] + d[0] * (r * 0.05 - h), tip[1] + d[1] * (r * 0.05 - h), tip[2] + d[2] * (r * 0.05 - h)]
    return outward(place(superquadric([r * 0.86, h, r * 0.86], [2, 2, 2], 18, 12), c, d))
  }))
}
function footMesh(): Mesh {
  const { shoe, collar } = FOOT
  // one soft shoe: the back of its top rises into a rounded collar round the ankle, so the leg sinks into it with no seam
  return warp(superquadric(shoe.r, shoe.e, 32, 20), ([x, y, z]) => {
    const up = smooth(-0.2, 0.9, y / shoe.r[1])
    const bump = collar.h * Math.exp(-(x * x + (z + shoe.at[2] - collar.z) ** 2) / (2 * collar.w * collar.w))
    return [x + shoe.at[0], y + shoe.at[1] + bump * up, z + shoe.at[2]]
  })
}
const soleMesh = () => at(outward(superquadric(FOOT.sole.r, FOOT.sole.e, 32, 10)), FOOT.sole.at)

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
    // the ball joints sit on the rig's unstretched frames, so they stay round
    local('shoulder_joint_' + s, n('upperArm'), 'joint', ball(JOINT.shoulder))
    local('elbow_joint_' + s, n('foreArm'), 'joint', ball(JOINT.elbow))
    add('hip_joint_' + s, 'torso', 'joint', ball(JOINT.hip, PIVOT[n('leg')]))
    // the soft segments ride the stretching frames; the leg's core is thick and mostly tucked away
    local('upper_arm_' + s, n('shoulder'), 'body', pill(JOINT.upperPill))
    local('fore_arm_' + s, n('elbow'), 'body', pill(JOINT.forePill))
    local('leg_' + s, n('leg'), 'joint', rod(JOINT.legCore, LEG_LENGTH))
    local('hand_' + s, n('hand'), 'accent', mitten(side))
    local('fingertips_' + s, n('hand'), 'trim', fingertips(side))
    local('ring_wrist_' + s, n('hand'), 'trim', ring(HAND.cuff.at, HAND.cuff.r))
    local('foot_' + s, n('foot'), 'accent', outward(footMesh()))
    local('sole_' + s, n('foot'), 'body', soleMesh())
    // one ring per arm joint, round the ball like a socket, in a deeper shade of the eyes' colour
    local('ring_shoulder_' + s, n('upperArm'), 'trim', ring(0, JOINT.shoulder))
    local('ring_elbow_' + s, n('foreArm'), 'trim', ring(0, JOINT.elbow))
  }
  return parts
}

/** Rest length of a leg, hip to ankle: the rig stretches the leg mesh between the two. */
export const LEG_LENGTH = PIVOT.legL[1] - PIVOT.footL[1]
