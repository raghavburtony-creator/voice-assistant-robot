// Otto's body, built from a few smooth shapes when the renderer starts (no model file to download).
// Proportions follow Raghav's reference sheet: a big soft pillow of a head with a light grey frame that rolls round into
// it, a dark screen, ear discs and a V antenna; a pear of a body; short tapered arms with mitten hands (a clear thumb);
// stubby legs and rounded boots.
//
// Figure units: the ground is y 0 and the top of the head is y 1. +x is the viewer's right (Otto's own left), +z points
// at the viewer. The renderer scales the figure by FIGURE.scale and puts the ground at FIGURE.ground.
import {
  capsule, finish, lathe, catmull, merge, ringSurface, signedVolume, squircle, superquadric, transformMesh, rotX, rotZ,
  translation, chain, type Mesh, type Vec3,
} from './mesh'

export const FIGURE = { scale: 3.19, ground: -2.03 } as const

export type NodeName =
  | 'root' | 'torso' | 'head' | 'antenna'
  | 'shoulderL' | 'elbowL' | 'handL' | 'shoulderR' | 'elbowR' | 'handR'
  | 'legL' | 'legR' | 'footL' | 'footR'
export const NODES: readonly NodeName[] = [
  'root', 'torso', 'head', 'antenna', 'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR', 'legL', 'legR', 'footL', 'footR',
]

/** Where each joint sits at rest, in figure units. L is the viewer's left (-x), as in ClayControl's armL. */
export const PIVOT: Readonly<Record<NodeName, Vec3>> = {
  root: [0, 0, 0],
  torso: [0, 0.115, 0],
  head: [0, 0.5, 0],
  antenna: [0, 0.998, 0.0],
  shoulderL: [-0.19, 0.43, 0.0], elbowL: [-0.226, 0.337, 0.0], handL: [-0.253, 0.267, 0.0],
  shoulderR: [0.19, 0.43, 0.0], elbowR: [0.226, 0.337, 0.0], handR: [0.253, 0.267, 0.0],
  legL: [-0.112, 0.14, 0.0], legR: [0.112, 0.14, 0.0],
  footL: [-0.12, 0.082, 0.0], footR: [0.12, 0.082, 0.0],
}

// ---------------------------------------------------------------- measurements (figure units)
/** The head: a squircle front of half size a x b, a pillow back, the frame rolling round into the screen. */
export const HEAD = {
  centre: [0, 0.74, 0] as Vec3,
  a: 0.335, b: 0.26, m: 3.5,
  back: -0.27, front: 0.26,
  backRound: 0.2, frontRoll: 0.046,
} as const
/** The screen, in the head's frame: centre, half size and corner exponent, depth at its middle and edge. */
export const SCREEN = { centre: [0, 0.725] as [number, number], a: 0.28, b: 0.18, m: 4.2, zMid: 0.242, zEdge: 0.232 } as const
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
export const EAR = { x: 0.343, y: 0.66, z: -0.04, r: 0.1, t: 0.034 } as const
export const ANTENNA = { stem: 0.058, tip: [0.078, 0.228] as [number, number], r: 0.02, base: 0.032 } as const
/** The pear: (height, half width), bottom pole to top pole; depth is a share of width. */
const TORSO_PROFILE: [number, number][] = [
  [0.085, 0], [0.088, 0.1], [0.098, 0.165], [0.118, 0.205], [0.15, 0.226], [0.2, 0.232], [0.26, 0.228],
  [0.33, 0.218], [0.4, 0.203], [0.45, 0.188], [0.5, 0.165], [0.535, 0.125], [0.555, 0.07], [0.565, 0],
]
const TORSO_DEPTH = 0.72
const TORSO_EXP = 2.45
export const ARM = { upper: 0.1, lower: 0.075, r0: 0.062, r1: 0.058, r2: 0.054, rest: 0.37 } as const
export const HAND = { r: [0.068, 0.072, 0.06] as Vec3, at: -0.044 } as const
export const LEG = { r: 0.04 } as const
export const FOOT = { r: [0.085, 0.056, 0.118] as Vec3, e: [2.7, 2.3, 2.6] as Vec3, at: [0, -0.026, 0.03] as Vec3 } as const

export type MaterialName = 'body' | 'shell' | 'frame' | 'accent' | 'screen'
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
  const { a, b, m, back, front, backRound, frontRoll } = HEAD
  const C = HEAD.centre
  type Ring = { a: number; b: number; cy: number; m: number; z: number }
  const R: Ring[] = []
  // back pole, then the pillow rounding of the back
  R.push({ a: 0, b: 0, cy: 0, m, z: back })
  const P = 2.3
  for (let i = 1; i <= 12; i++) {
    const f = i / 12
    const s = Math.pow(1 - Math.pow(1 - f, P), 1 / P)
    R.push({ a: a * s, b: b * s, cy: 0, m, z: back + backRound * f })
  }
  // the sides, a whisper fuller in the middle
  const z0 = back + backRound, z1 = front - frontRoll
  for (let i = 1; i <= 8; i++) {
    const f = i / 8
    const s = 1 + 0.012 * Math.sin(Math.PI * f)
    R.push({ a: a * s, b: b * s, cy: 0, m, z: z0 + (z1 - z0) * f })
  }
  const frameStart = R.length - 1
  // the frame rolls round the front edge
  for (let i = 1; i <= 8; i++) {
    const th = (Math.PI / 2) * (i / 8)
    const d = frontRoll * (1 - Math.cos(th))
    R.push({ a: a - d, b: b - d, cy: 0, m, z: z1 + frontRoll * Math.sin(th) })
  }
  // across the front of the frame to the screen's edge, easing the shape from the head's squircle to the screen's
  const sy = SCREEN.centre[1] - C[1]
  const lip = 0.014
  for (let i = 1; i <= 6; i++) {
    const f = i / 6
    const e = f * f * (3 - 2 * f)
    R.push({
      a: (a - frontRoll) + (SCREEN.a + lip - (a - frontRoll)) * e,
      b: (b - frontRoll) + (SCREEN.b + lip - (b - frontRoll)) * e,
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

function torsoMesh(): Mesh {
  const prof = catmull(TORSO_PROFILE, 5)
  // a little deeper toward the bottom, like a sitting pear
  return outward(lathe(prof, 56, TORSO_EXP, y => TORSO_DEPTH + 0.05 * Math.max(0, Math.min(1, (0.36 - y) / 0.26))))
}

function earMesh(side: -1 | 1): Mesh {
  const e = superquadric([EAR.t, EAR.r, EAR.r], [2.6, 2.0, 2.0], 28, 16)
  return at(e, [side * EAR.x, EAR.y, EAR.z])
}

function antennaMesh(): Mesh {
  const base = superquadric([ANTENNA.base, 0.012, ANTENNA.base], [2, 2.4, 2], 20, 8)
  const stem = capsule([0, 0, 0], [0, ANTENNA.stem, 0], ANTENNA.r, ANTENNA.r, 12, 4)
  const arms = ([-1, 1] as const).map(s =>
    capsule([0, ANTENNA.stem - 0.004, 0], [s * ANTENNA.tip[0], ANTENNA.tip[1], 0], ANTENNA.r, ANTENNA.r * 1.12, 12, 4))
  return merge(outward(base), outward(stem), ...arms.map(outward))
}

/** One arm, in its shoulder's frame (hanging along -y): upper arm, and separately the forearm and the mitten. */
function upperArm(): Mesh { return outward(capsule([0, 0.012, 0], [0, -ARM.upper, 0], ARM.r0, ARM.r1, 18, 6)) }
function foreArm(): Mesh { return outward(capsule([0, 0.004, 0], [0, -ARM.lower, 0], ARM.r1 * 0.98, ARM.r2, 18, 6)) }
function mitten(side: -1 | 1): Mesh {
  // the palm, and a thumb on the inside toward the front, angled up and out so it reads from the front and the side
  const palm = outward(superquadric(HAND.r, [2.3, 2.2, 2.3], 24, 14))
  const thumb = outward(superquadric([0.019, 0.03, 0.021], [2, 2, 2], 14, 10))
  const inner = -side
  const t = chain(translation(inner * 0.037, 0.004, 0.018), rotZ(-inner * 0.5), rotX(-0.35))
  return merge(at(palm, [0, HAND.at, 0]), transformMesh(thumb, t))
}
function legMesh(): Mesh { return outward(capsule([0, 0, 0], [0, -(PIVOT.legL[1] - PIVOT.footL[1]), 0], LEG.r, LEG.r * 1.04, 14, 5)) }
function footMesh(): Mesh { return at(outward(superquadric(FOOT.r, FOOT.e, 28, 16)), FOOT.at) }

/** Every part of Otto, each in its joint's frame. */
export function buildOtto(): Part[] {
  const parts: Part[] = []
  const add = (name: string, node: NodeName, material: MaterialName, worldMesh: Mesh) =>
    parts.push({ name, node, material, mesh: at(worldMesh, sub([0, 0, 0], PIVOT[node])) })
  const local = (name: string, node: NodeName, material: MaterialName, mesh: Mesh) => parts.push({ name, node, material, mesh })

  add('torso', 'torso', 'body', torsoMesh())
  const head = headMeshes()
  add('head_shell', 'head', 'shell', head.shell)
  add('head_frame', 'head', 'frame', head.frame)
  add('screen', 'head', 'screen', head.screen)
  add('ear_L', 'head', 'accent', earMesh(-1))
  add('ear_R', 'head', 'accent', earMesh(1))
  local('antenna', 'antenna', 'accent', antennaMesh())
  for (const [s, side] of [['L', -1], ['R', 1]] as const) {
    local('upper_arm_' + s, ('shoulder' + s) as NodeName, 'body', upperArm())
    local('fore_arm_' + s, ('elbow' + s) as NodeName, 'body', foreArm())
    local('hand_' + s, ('hand' + s) as NodeName, 'accent', mitten(side))
    local('leg_' + s, ('leg' + s) as NodeName, 'body', legMesh())
    local('foot_' + s, ('foot' + s) as NodeName, 'accent', footMesh())
  }
  return parts
}

/** Rest length of a leg, hip to ankle: the rig stretches the leg mesh between the two. */
export const LEG_LENGTH = PIVOT.legL[1] - PIVOT.footL[1]
