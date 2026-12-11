// A mood map of Otto's faces: x = feeling (gloomy..happy), y = energy (calm..wired). One dot per face, a reticle that
// follows the pointer and snaps to the nearest face. Decorative for the eye, but fully a listbox for keyboard and
// screen readers (D-06): every face is a real option with its name as text. No robot is rendered per face.
// Keys: the arrows move on screen (the nearest face in a cone that way; at the edge they stay put); Home and End jump to
// the ends of the feeling order. Names show only for the selected, hovered, focused, matched and a few anchor faces, so
// the plane stays readable at 12 px; the accessible name is always there.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { FACE_MOOD, type RobotExpression } from '../otto/robot/robot'

type Pt = { face: RobotExpression; x: number; y: number; m: { valence: number; energy: number } }

// Map valence/energy (-1..1) into the plane with a margin so labels stay inside. y grows downwards on screen.
const PAD = 8
const toPct = (v: number) => PAD + ((v + 1) / 2) * (100 - 2 * PAD)
const POINTS_RAW: readonly Pt[] = (Object.entries(FACE_MOOD) as [RobotExpression, { valence: number; energy: number }][]).map(
  ([face, m]) => ({ face, x: toPct(m.valence), y: toPct(-m.energy), m }),
)
// Listed in order of feeling (DOM and Home/End), a sensible reading order for screen readers.
const POINTS: readonly Pt[] = [...POINTS_RAW].sort((a, b) => a.x - b.x || a.y - b.y)
const ORDER = POINTS
// Always-named faces, one near each corner of the plane plus the two plainest feelings, so the map reads at a glance.
const ANCHORS: ReadonlySet<RobotExpression> = new Set(['happy', 'sad', 'thrilled', 'angry', 'bored', 'shy'])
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
function step(from: Pt, dir: Dir): Pt | null {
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

type Dir = 'left' | 'right' | 'up' | 'down'
const KEY_DIR: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

/** The face a key moves to; null when the key is not ours. The base is the `focused` option when one has focus (what the
 *  visitor is on), else the selected `current`, else `tabbable`. The first arrow with nothing focused or selected only
 *  selects the tabbable face. */
export function nextFace(current: RobotExpression | null, tabbable: RobotExpression, key: string, focused: RobotExpression | null = null): RobotExpression | null {
  const from = focused ?? current
  const cur = from ? POINTS.find(p => p.face === from) ?? null : null
  const base = cur ?? POINTS.find(p => p.face === tabbable) ?? ORDER[0]
  const dir = KEY_DIR[key]
  if (dir) return cur ? (step(base, dir) ?? base).face : base.face
  if (key === 'Home') return ORDER[0].face
  if (key === 'End') return ORDER[ORDER.length - 1].face
  if (key === 'Enter' || key === ' ') return base.face
  return null
}
export const MOOD_ORDER: readonly RobotExpression[] = ORDER.map(p => p.face)
export const moodPoint = (f: RobotExpression) => { const p = POINTS.find(q => q.face === f); return p ? { x: p.x, y: p.y } : null }

const place = (m: { valence: number; energy: number }) =>
  `${m.energy > 0.33 ? 'wired' : m.energy < -0.33 ? 'calm' : 'even energy'} and ${m.valence > 0.33 ? 'happy' : m.valence < -0.33 ? 'gloomy' : 'neutral'}`

export const MOOD_FACE_COUNT = POINTS.length

/** `onInteract` fires when focus enters an option, so the host can stop any auto-cycle (WCAG 2.2.2). */
export default function MoodMap({ face, onPick, onInteract }: { face: RobotExpression; onPick: (f: RobotExpression) => void; onInteract?: () => void }) {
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
    // Act from the option that has focus, not the selected face, which a host may move on its own.
    const name = (e.target as HTMLElement).closest<HTMLElement>('[data-mood-face]')?.dataset.moodFace
    const focused = POINTS.find(p => p.face === name)?.face ?? null
    const next = nextFace(current?.face ?? null, tabbable, e.key, focused)
    if (!next) return
    e.preventDefault()
    leave()
    choose(POINTS.find(p => p.face === next)!, true)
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
                data-anchor={ANCHORS.has(p.face) ? true : undefined}
                className="moodmap__dot" style={{ left: `${p.x}%`, top: `${p.y}%` }}
                onClick={e => { e.stopPropagation(); choose(p, true) }} onFocus={() => { setFocusFace(p.face); onInteract?.() }}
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
