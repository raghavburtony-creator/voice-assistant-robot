// A mood map of Otto's faces: x = feeling (gloomy..happy), y = energy (calm..wired). One dot per face, a reticle that
// follows the pointer and snaps to the nearest face. Decorative for the eye, but fully a listbox for keyboard and
// screen readers (D-06): every face is a real option with its name as text. No robot is rendered per face.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { FACE_MOOD, type RobotExpression } from '../otto/robot/robot'

type Pt = { face: RobotExpression; x: number; y: number; m: { valence: number; energy: number } }

// Map valence/energy (-1..1) into the plane with a margin so labels stay inside. y grows downwards on screen.
const PAD = 8
const toPct = (v: number) => PAD + ((v + 1) / 2) * (100 - 2 * PAD)
const POINTS_RAW: readonly Pt[] = (Object.entries(FACE_MOOD) as [RobotExpression, { valence: number; energy: number }][]).map(
  ([face, m]) => ({ face, x: toPct(m.valence), y: toPct(-m.energy), m }),
)
// Listed in order of feeling, so Up and Down walk a sensible reading order for screen readers.
const POINTS: readonly Pt[] = [...POINTS_RAW].sort((a, b) => a.x - b.x || a.y - b.y)
const ORDER = POINTS
const label = (f: string) => { const w = f.replace(/([A-Z])/g, ' $1').toLowerCase(); return w[0].toUpperCase() + w.slice(1) }

function nearest(x: number, y: number, pool: readonly Pt[] = POINTS): Pt {
  let best = pool[0], bd = Infinity
  for (const p of pool) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2
    if (d < bd) { bd = d; best = p }
  }
  return best
}

/** The nearest face in a direction: inside a 45-degree cone first, scored by distance with a penalty off-axis. */
function step(from: Pt, dir: 'left' | 'right' | 'up' | 'down'): Pt | null {
  const ux = dir === 'right' ? 1 : dir === 'left' ? -1 : 0
  const uy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0
  let best: Pt | null = null, bs = Infinity
  for (const p of POINTS) {
    if (p === from) continue
    const dx = p.x - from.x, dy = p.y - from.y
    const along = dx * ux + dy * uy
    if (along <= 0.01) continue
    const across = Math.abs(dx * uy - dy * ux)
    const score = along + across * 2
    if (score < bs) { bs = score; best = p }
  }
  return best
}

const place = (m: { valence: number; energy: number }) =>
  `${m.energy > 0.33 ? 'wired' : m.energy < -0.33 ? 'calm' : 'even energy'} and ${m.valence > 0.33 ? 'happy' : m.valence < -0.33 ? 'gloomy' : 'neutral'}`

export const MOOD_FACE_COUNT = POINTS.length

export default function MoodMap({ face, onPick }: { face: RobotExpression; onPick: (f: RobotExpression) => void }) {
  const plane = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [reticle, setReticle] = useState<{ x: number; y: number } | null>(null)
  const [query, setQuery] = useState('')
  const [hover, setHover] = useState<RobotExpression | null>(null)
  const [status, setStatus] = useState('')
  const [focusFace, setFocusFace] = useState<RobotExpression | null>(null)
  const frame = useRef(0)

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const current = POINTS.find(p => p.face === face) ?? null
  // Roving tabindex: the selected face, else the last focused one, else the first by feeling.
  const tabbable = current?.face ?? (focusFace && POINTS.some(p => p.face === focusFace) ? focusFace : ORDER[0].face)

  const q = query.trim().toLowerCase()
  const matches = useMemo(() => new Set(q ? POINTS.filter(p => p.face.toLowerCase().includes(q) || label(p.face).toLowerCase().includes(q)).map(p => p.face) : []), [q])

  const focusOption = (f: RobotExpression) => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-mood-face="${f}"]`)?.focus())
  }
  const choose = (p: Pt, focus = false) => { onPick(p.face); if (focus) focusOption(p.face) }

  const at = (e: { clientX: number; clientY: number }) => {
    const r = plane.current!.getBoundingClientRect()
    if (!r.width || !r.height) return null
    const cx = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))
    const cy = Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100))
    return { cx, cy, near: nearest(cx, cy) }
  }
  // Hovering only moves the reticle and lights the nearest name; picking is a click or the keyboard.
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const h = at(e)
    if (!h) return
    setReticle({ x: h.cx, y: h.cy }); setHover(h.near.face)
  }
  const leave = () => { setReticle(null); setHover(null) }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const base = current ?? POINTS.find(p => p.face === tabbable)!
    const dir = ({ ArrowLeft: 'left', ArrowRight: 'right' } as const)[e.key as 'ArrowLeft']
    const i = ORDER.indexOf(base)
    let next: Pt | null = null
    if (dir) next = current ? step(base, dir) ?? base : base
    else if (e.key === 'ArrowUp') next = current ? ORDER[Math.max(0, i - 1)] : base
    else if (e.key === 'ArrowDown') next = current ? ORDER[Math.min(ORDER.length - 1, i + 1)] : base
    else if (e.key === 'Home') next = ORDER[0]
    else if (e.key === 'End') next = ORDER[ORDER.length - 1]
    else if (e.key === 'Enter' || e.key === ' ') next = base
    else return
    e.preventDefault()
    leave()
    choose(next, true)
  }

  return (
    <div className="moodmap">
      <label className="moodmap__find">
        <span className="moodmap__find-label">Find a face</span>
        <input
          type="search" value={query} placeholder="Type a name" autoComplete="off" spellCheck={false}
          onChange={e => { setQuery(e.target.value); setStatus('') }}
          onKeyDown={e => {
            if (e.key === 'Escape') setQuery('')
            if (e.key === 'Enter') {
              const first = ORDER.find(p => matches.has(p.face))
              if (first) { e.preventDefault(); choose(first); setStatus(`Showing ${label(first.face)}`) }
            }
          }}
        />
      </label>
      <p className="moodmap__sr" role="status" aria-live="polite">{status || (q ? `${matches.size} ${matches.size === 1 ? 'face matches' : 'faces match'}` : '')}</p>
      <div className="moodmap__frame">
        <span className="moodmap__axis moodmap__axis--top" aria-hidden="true">Wired</span>
        <span className="moodmap__axis moodmap__axis--bottom" aria-hidden="true">Calm</span>
        <span className="moodmap__axis moodmap__axis--left" aria-hidden="true">Gloomy</span>
        <span className="moodmap__axis moodmap__axis--right" aria-hidden="true">Happy</span>
        <div ref={plane} className="moodmap__plane" onPointerMove={onMove} onPointerLeave={leave}
          onClick={e => { const h = at(e); if (h) choose(h.near, true) }}>
          <span className="moodmap__cross moodmap__cross--h" aria-hidden="true" />
          <span className="moodmap__cross moodmap__cross--v" aria-hidden="true" />
          {current && <span className="moodmap__reticle" aria-hidden="true" style={{ left: `${(reticle ?? current).x}%`, top: `${(reticle ?? current).y}%` }} />}
          <div ref={list} role="listbox" tabIndex={-1} aria-label="Otto's faces by mood" className="moodmap__list" onKeyDown={onKey}>
            {POINTS.map(p => (
              <div
                key={p.face} role="option" tabIndex={p.face === tabbable ? 0 : -1} aria-selected={p.face === face}
                data-mood-face={p.face} data-hover={p.face === hover ? true : undefined} data-match={q ? matches.has(p.face) : undefined}
                className="moodmap__dot" style={{ left: `${p.x}%`, top: `${p.y}%` }}
                onClick={e => { e.stopPropagation(); choose(p, true) }} onFocus={() => setFocusFace(p.face)}
              >
                <span className="moodmap__pip" aria-hidden="true" />
                <span className="moodmap__name" aria-hidden="true">{label(p.face)}</span>
                <span className="moodmap__sr">{label(p.face)}, {place(p.m)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
