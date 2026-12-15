// Small math and shape builders for Otto's mesh renderer. No WebGL here, so it runs (and is tested) in Node.
// Matrices are column-major Float32Array(16), as WebGL reads them. Shapes are indexed triangle meshes whose winding is
// counter-clockwise seen from outside (the renderer culls back faces), with smooth per-vertex normals.

export type Mat4 = Float32Array
export type Vec3 = [number, number, number]

export interface Mesh {
  positions: Float32Array
  normals: Float32Array
  indices: Uint16Array | Uint32Array
}

// ---------------------------------------------------------------- matrices
export const mat4 = (): Mat4 => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m }
export function identity(out: Mat4): Mat4 { out.fill(0); out[0] = out[5] = out[10] = out[15] = 1; return out }
export function multiply(out: Mat4, a: Mat4, b: Mat4): Mat4 {
  const r = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) {
    let s = 0
    for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k]
    r[c * 4 + row] = s
  }
  out.set(r)
  return out
}
export const translation = (x: number, y: number, z: number): Mat4 => { const m = mat4(); m[12] = x; m[13] = y; m[14] = z; return m }
export const scaling = (x: number, y: number, z: number): Mat4 => { const m = mat4(); m[0] = x; m[5] = y; m[10] = z; return m }
export function rotX(a: number): Mat4 { const m = mat4(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m }
export function rotY(a: number): Mat4 { const m = mat4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m }
export function rotZ(a: number): Mat4 { const m = mat4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m }
/** a · b · c · ... (the rightmost is applied to a point first). */
export function chain(...ms: Mat4[]): Mat4 {
  const out = mat4()
  for (const m of ms) multiply(out, out, m)
  return out
}
export function transformPoint(m: Mat4, p: Vec3): Vec3 {
  const [x, y, z] = p
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]
}
/** The 3x3 inverse transpose of a matrix's upper left, for normals (column-major Float32Array(9)). */
export function normalMatrix(m: Mat4, out = new Float32Array(9)): Float32Array {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10]
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g)
  const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d
  const det = a * A + b * B + c * C || 1
  // inverse = adj / det; its transpose has columns (A, B, C), (D, E, F), (G, H, I)
  out[0] = A / det; out[1] = B / det; out[2] = C / det
  out[3] = D / det; out[4] = E / det; out[5] = F / det
  out[6] = G / det; out[7] = H / det; out[8] = I / det
  return out
}
/** The inverse of a 4x4 matrix (column-major); the identity if it has none. */
export function invert(m: Mat4, out: Mat4 = new Float32Array(16)): Mat4 {
  const a = m, inv = new Float32Array(16)
  inv[0] = a[5]*a[10]*a[15] - a[5]*a[11]*a[14] - a[9]*a[6]*a[15] + a[9]*a[7]*a[14] + a[13]*a[6]*a[11] - a[13]*a[7]*a[10]
  inv[4] = -a[4]*a[10]*a[15] + a[4]*a[11]*a[14] + a[8]*a[6]*a[15] - a[8]*a[7]*a[14] - a[12]*a[6]*a[11] + a[12]*a[7]*a[10]
  inv[8] = a[4]*a[9]*a[15] - a[4]*a[11]*a[13] - a[8]*a[5]*a[15] + a[8]*a[7]*a[13] + a[12]*a[5]*a[11] - a[12]*a[7]*a[9]
  inv[12] = -a[4]*a[9]*a[14] + a[4]*a[10]*a[13] + a[8]*a[5]*a[14] - a[8]*a[6]*a[13] - a[12]*a[5]*a[10] + a[12]*a[6]*a[9]
  inv[1] = -a[1]*a[10]*a[15] + a[1]*a[11]*a[14] + a[9]*a[2]*a[15] - a[9]*a[3]*a[14] - a[13]*a[2]*a[11] + a[13]*a[3]*a[10]
  inv[5] = a[0]*a[10]*a[15] - a[0]*a[11]*a[14] - a[8]*a[2]*a[15] + a[8]*a[3]*a[14] + a[12]*a[2]*a[11] - a[12]*a[3]*a[10]
  inv[9] = -a[0]*a[9]*a[15] + a[0]*a[11]*a[13] + a[8]*a[1]*a[15] - a[8]*a[3]*a[13] - a[12]*a[1]*a[11] + a[12]*a[3]*a[9]
  inv[13] = a[0]*a[9]*a[14] - a[0]*a[10]*a[13] - a[8]*a[1]*a[14] + a[8]*a[2]*a[13] + a[12]*a[1]*a[10] - a[12]*a[2]*a[9]
  inv[2] = a[1]*a[6]*a[15] - a[1]*a[7]*a[14] - a[5]*a[2]*a[15] + a[5]*a[3]*a[14] + a[13]*a[2]*a[7] - a[13]*a[3]*a[6]
  inv[6] = -a[0]*a[6]*a[15] + a[0]*a[7]*a[14] + a[4]*a[2]*a[15] - a[4]*a[3]*a[14] - a[12]*a[2]*a[7] + a[12]*a[3]*a[6]
  inv[10] = a[0]*a[5]*a[15] - a[0]*a[7]*a[13] - a[4]*a[1]*a[15] + a[4]*a[3]*a[13] + a[12]*a[1]*a[7] - a[12]*a[3]*a[5]
  inv[14] = -a[0]*a[5]*a[14] + a[0]*a[6]*a[13] + a[4]*a[1]*a[14] - a[4]*a[2]*a[13] - a[12]*a[1]*a[6] + a[12]*a[2]*a[5]
  inv[3] = -a[1]*a[6]*a[11] + a[1]*a[7]*a[10] + a[5]*a[2]*a[11] - a[5]*a[3]*a[10] - a[9]*a[2]*a[7] + a[9]*a[3]*a[6]
  inv[7] = a[0]*a[6]*a[11] - a[0]*a[7]*a[10] - a[4]*a[2]*a[11] + a[4]*a[3]*a[10] + a[8]*a[2]*a[7] - a[8]*a[3]*a[6]
  inv[11] = -a[0]*a[5]*a[11] + a[0]*a[7]*a[9] + a[4]*a[1]*a[11] - a[4]*a[3]*a[9] - a[8]*a[1]*a[7] + a[8]*a[3]*a[5]
  inv[15] = a[0]*a[5]*a[10] - a[0]*a[6]*a[9] - a[4]*a[1]*a[10] + a[4]*a[2]*a[9] + a[8]*a[1]*a[6] - a[8]*a[2]*a[5]
  const det = a[0]*inv[0] + a[1]*inv[4] + a[2]*inv[8] + a[3]*inv[12]
  if (!det) return identity(out)
  for (let i = 0; i < 16; i++) out[i] = inv[i] / det
  return out
}
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2), m = new Float32Array(16)
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = (2 * far * near) / (near - far)
  return m
}

// ---------------------------------------------------------------- shapes
/** A point on a superellipse ("squircle") of half extents a, b and exponent m, at angle theta. */
export function squircle(theta: number, a: number, b: number, m: number): [number, number] {
  const c = Math.cos(theta), s = Math.sin(theta)
  return [a * Math.sign(c) * Math.abs(c) ** (2 / m), b * Math.sign(s) * Math.abs(s) ** (2 / m)]
}

/** Catmull-Rom through 2D points, `samples` points per span, ending on the last point. */
export function catmull(points: [number, number][], samples: number): [number, number][] {
  const out: [number, number][] = []
  const pts = [points[0], ...points, points[points.length - 1]]
  for (let i = 1; i < pts.length - 2; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]]
    for (let s = 0; s < samples; s++) {
      const t = s / samples, t2 = t * t, t3 = t2 * t
      const at = (k: 0 | 1) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
      out.push([at(0), at(1)])
    }
  }
  out.push(points[points.length - 1])
  return out
}

/**
 * Rings stacked along +Y: ring(k) gives the ring's points (each [x, y, z]); a ring of one point is a pole. Rings must
 * run from bottom to top, each counter-clockwise seen from +Y, so the faces point outward. Normals are the average of
 * the faces round each point, so the surface is smooth across the seam (rings share their points all the way round).
 */
export function ringSurface(rings: Vec3[][]): Mesh {
  const pos: number[] = []
  const idx: number[] = []
  const starts: number[] = []
  for (const ring of rings) { starts.push(pos.length / 3); for (const p of ring) pos.push(p[0], p[1], p[2]) }
  for (let r = 0; r + 1 < rings.length; r++) {
    const a = starts[r], b = starts[r + 1], na = rings[r].length, nb = rings[r + 1].length
    if (na === 1) { for (let j = 0; j < nb; j++) idx.push(a, b + (j + 1) % nb, b + j) }
    else if (nb === 1) { for (let j = 0; j < na; j++) idx.push(a + j, a + (j + 1) % na, b) }
    else for (let j = 0; j < na; j++) {
      const j1 = (j + 1) % na
      idx.push(a + j, a + j1, b + j1, a + j, b + j1, b + j)
    }
  }
  return finish(pos, idx)
}

/** Smooth normals from the faces, and compact typed arrays. */
export function finish(pos: number[], idx: number[], normals?: number[]): Mesh {
  const n = normals ?? new Array<number>(pos.length).fill(0)
  if (!normals) {
    for (let t = 0; t < idx.length; t += 3) {
      const [i, j, k] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]
      const ux = pos[j] - pos[i], uy = pos[j + 1] - pos[i + 1], uz = pos[j + 2] - pos[i + 2]
      const vx = pos[k] - pos[i], vy = pos[k + 1] - pos[i + 1], vz = pos[k + 2] - pos[i + 2]
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
      for (const v of [i, j, k]) { n[v] += cx; n[v + 1] += cy; n[v + 2] += cz }
    }
    for (let v = 0; v < n.length; v += 3) {
      const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1
      n[v] /= l; n[v + 1] /= l; n[v + 2] /= l
    }
  }
  const count = pos.length / 3
  return { positions: new Float32Array(pos), normals: new Float32Array(n), indices: count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) }
}

/**
 * A lathe round the Y axis: a profile of (y, r) points from the bottom pole to the top pole, each ring a superellipse
 * with half extents r (x) and r·depth(y) (z) and exponent `exp`.
 */
export function lathe(profile: [number, number][], segments: number, exp = 2, depth: (y: number) => number = () => 1): Mesh {
  const rings: Vec3[][] = profile.map(([y, r]) => {
    if (r < 1e-6) return [[0, y, 0]]
    const ring: Vec3[] = []
    for (let j = 0; j < segments; j++) {
      // counter-clockwise seen from +Y: x = cos, z = -sin
      const [x, z] = squircle((2 * Math.PI * j) / segments, r, r * depth(y), exp)
      ring.push([x, y, -z])
    }
    return ring
  })
  return ringSurface(rings)
}

/**
 * A superquadric |x/rx|^ex + |y/ry|^ey + |z/rz|^ez = 1, built from latitude rings so it has two poles and no seams, with
 * normals from the surface's own gradient.
 */
export function superquadric(r: Vec3, e: Vec3 = [2, 2, 2], segments = 24, rings = 14): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = []
  const solve = (d: Vec3) => {
    let lo = 0, hi = 4 * Math.max(...r)
    for (let i = 0; i < 40; i++) {
      const t = (lo + hi) / 2
      const s = Math.abs((t * d[0]) / r[0]) ** e[0] + Math.abs((t * d[1]) / r[1]) ** e[1] + Math.abs((t * d[2]) / r[2]) ** e[2]
      if (s > 1) hi = t; else lo = t
    }
    return (lo + hi) / 2
  }
  const grad = (p: Vec3): Vec3 => {
    const g = [0, 1, 2].map(i => e[i] * Math.sign(p[i]) * Math.abs(p[i] / r[i]) ** (e[i] - 1) / r[i]) as Vec3
    const l = Math.hypot(...g) || 1
    return [g[0] / l, g[1] / l, g[2] / l]
  }
  const ringsOut: Vec3[][] = []
  for (let k = 0; k <= rings; k++) {
    const phi = -Math.PI / 2 + (Math.PI * k) / rings
    if (k === 0 || k === rings) { ringsOut.push([[0, Math.sign(phi) * r[1], 0]]); continue }
    const ring: Vec3[] = []
    for (let j = 0; j < segments; j++) {
      const th = (2 * Math.PI * j) / segments
      const d: Vec3 = [Math.cos(phi) * Math.cos(th), Math.sin(phi), -Math.cos(phi) * Math.sin(th)]
      const t = solve(d)
      ring.push([d[0] * t, d[1] * t, d[2] * t])
    }
    ringsOut.push(ring)
  }
  const base = ringSurface(ringsOut)
  for (let v = 0; v < base.positions.length; v += 3) {
    const p: Vec3 = [base.positions[v], base.positions[v + 1], base.positions[v + 2]]
    const g = Math.abs(p[0]) + Math.abs(p[2]) < 1e-9 ? [0, Math.sign(p[1]), 0] : grad(p)
    nrm.push(...g)
    pos.push(...p)
  }
  idx.push(...base.indices)
  return finish(pos, idx, nrm)
}

/**
 * A tube of elliptical section (rAcross in the path's plane, rDepth along `up`) round a closed path of points in the
 * x-y plane of `frame` order: the path is given as 2D points (u, v), mapped to 3D by `place(u, v, offsetOut, offsetUp)`.
 */
export function tubeLoop(path: [number, number][], place: (u: number, v: number, out: number, up: number) => Vec3,
  rAcross: number, rDepth: number, around = 12): Mesh {
  const n = path.length
  // orientation: positive area means counter-clockwise
  let area = 0
  for (let i = 0; i < n; i++) { const p = path[i], q = path[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1] }
  const ccw = area > 0
  const rings: Vec3[][] = []
  for (let i = 0; i < n; i++) {
    const p0 = path[(i - 1 + n) % n], p1 = path[(i + 1) % n]
    const tx = p1[0] - p0[0], ty = p1[1] - p0[1], l = Math.hypot(tx, ty) || 1
    // outward normal of the loop, in the path's plane
    let ox = ty / l, oy = -tx / l
    if (!ccw) { ox = -ox; oy = -oy }
    const ring: Vec3[] = []
    for (let j = 0; j < around; j++) {
      const ph = (2 * Math.PI * j) / around
      const out = rAcross * Math.cos(ph), up = rDepth * Math.sin(ph)
      ring.push(place(path[i][0] + ox * out, path[i][1] + oy * out, out, up))
    }
    rings.push(ring)
  }
  // close the loop by repeating the first ring
  const pos: number[] = [], idx: number[] = []
  for (const ring of rings) for (const p of ring) pos.push(...p)
  for (let i = 0; i < n; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + (j + 1) % around
    const c = ((i + 1) % n) * around + (j + 1) % around, d = ((i + 1) % n) * around + j
    idx.push(a, d, c, a, c, b)
  }
  const mesh = finish(pos, idx)
  return orientOutward(mesh, (v) => {
    // each ring's centre on the path
    const i = Math.floor(v / around)
    return place(path[i][0], path[i][1], 0, 0)
  })
}

/** Flips any triangle whose normal points toward `inside(vertex)` (a point known to be inside near that vertex). */
export function orientOutward(mesh: Mesh, inside: (vertex: number) => Vec3): Mesh {
  const p = mesh.positions, ix = mesh.indices
  let flipped = 0
  for (let t = 0; t < ix.length; t += 3) {
    const [i, j, k] = [ix[t], ix[t + 1], ix[t + 2]]
    const ux = p[j * 3] - p[i * 3], uy = p[j * 3 + 1] - p[i * 3 + 1], uz = p[j * 3 + 2] - p[i * 3 + 2]
    const vx = p[k * 3] - p[i * 3], vy = p[k * 3 + 1] - p[i * 3 + 1], vz = p[k * 3 + 2] - p[i * 3 + 2]
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    const c = inside(i)
    const dx = p[i * 3] - c[0], dy = p[i * 3 + 1] - c[1], dz = p[i * 3 + 2] - c[2]
    if (cx * dx + cy * dy + cz * dz < 0) { ix[t + 1] = k; ix[t + 2] = j; flipped++ }
  }
  if (!flipped) return mesh
  const pos = Array.from(p), idx = Array.from(ix)
  return finish(pos, idx)
}

/**
 * A capsule from a to b, with radius r0 at a and r1 at b and round ends (a tapered limb when r0 != r1).
 */
export function capsule(a: Vec3, b: Vec3, r0: number, r1: number, segments = 16, capRings = 5): Mesh {
  const ax: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const len = Math.hypot(...ax) || 1e-6
  const profile: [number, number][] = [[-r0, 0]]
  for (let i = 1; i <= capRings; i++) { const t = (Math.PI / 2) * i / capRings; profile.push([-r0 * Math.cos(t), r0 * Math.sin(t)]) }
  for (let i = 0; i < capRings; i++) { const t = (Math.PI / 2) * i / capRings; profile.push([len + r1 * Math.sin(t), r1 * Math.cos(t)]) }
  profile.push([len + r1, 0])
  return place(lathe(profile, segments), a, ax)
}

/** Moves a mesh built along +Y from the origin so it starts at `at` and runs along `dir`. */
export function place(mesh: Mesh, at: Vec3, dir: Vec3): Mesh {
  const l = Math.hypot(...dir) || 1
  const y: Vec3 = [dir[0] / l, dir[1] / l, dir[2] / l]
  const helper: Vec3 = Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]
  // x = helper - (helper.y) y, normalised; z = x × y
  const d = helper[0] * y[0] + helper[1] * y[1] + helper[2] * y[2]
  let x: Vec3 = [helper[0] - d * y[0], helper[1] - d * y[1], helper[2] - d * y[2]]
  const xl = Math.hypot(...x); x = [x[0] / xl, x[1] / xl, x[2] / xl]
  const z: Vec3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
  const m = mat4()
  m.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, at[0], at[1], at[2], 1])
  return transformMesh(mesh, m)
}

/** A mesh with every point and normal moved by `m` (a rotation, scale and move; a mirror flips the winding back). */
export function transformMesh(mesh: Mesh, m: Mat4): Mesh {
  const n = normalMatrix(m)
  const pos = new Float32Array(mesh.positions.length), nrm = new Float32Array(mesh.normals.length)
  for (let v = 0; v < pos.length; v += 3) {
    const p = transformPoint(m, [mesh.positions[v], mesh.positions[v + 1], mesh.positions[v + 2]])
    pos.set(p, v)
    const x = mesh.normals[v], y = mesh.normals[v + 1], z = mesh.normals[v + 2]
    const nx = n[0] * x + n[3] * y + n[6] * z, ny = n[1] * x + n[4] * y + n[7] * z, nz = n[2] * x + n[5] * y + n[8] * z
    const l = Math.hypot(nx, ny, nz) || 1
    nrm.set([nx / l, ny / l, nz / l], v)
  }
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5])
  let idx = mesh.indices
  if (det < 0) {
    idx = idx.slice()
    for (let t = 0; t < idx.length; t += 3) { const j = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = j }
  }
  return { positions: pos, normals: nrm, indices: idx }
}

/** Several meshes as one. */
export function merge(...meshes: Mesh[]): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = []
  for (const m of meshes) {
    const base = pos.length / 3
    pos.push(...m.positions); nrm.push(...m.normals)
    for (const i of m.indices) idx.push(i + base)
  }
  return finish(pos, idx, nrm)
}

/** Signed volume of a closed mesh: positive when its faces point outward. */
export function signedVolume(mesh: Mesh): number {
  const p = mesh.positions, ix = mesh.indices
  let v = 0
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6
  }
  return v
}
