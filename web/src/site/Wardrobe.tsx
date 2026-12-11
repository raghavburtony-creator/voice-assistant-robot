// The wardrobe: slot tabs, a shelf of icons per slot, and one Otto to dress. Put a prop on by dragging its icon onto
// Otto or by pressing Enter; take it off by dragging it away or pressing Delete. Pointer events, not HTML5 drag and drop,
// so it works on touch and under test. Icons are inline SVG: no second WebGL context.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { PROPS, PROP_SLOTS, type PropName, type PropSet, type PropSlot } from '../otto/robot/robot'
import { PROP_LABEL, SLOT_LABEL, describe, newlyWorn, randomOutfit, takeOff, wear } from './outfit'
import { playSite } from './siteSound'

const INK = 'currentColor'
const CLAY = 'var(--site-clay)'
const svg = (children: ReactNode) => (
  <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
)
const lens = (cx: number, r = 7) => <circle cx={cx} cy="26" r={r} fill="none" stroke={INK} strokeWidth="3" />

/** One flat icon per prop. */
const ICONS: Record<PropName, ReactNode> = {
  roundGlasses: svg(<>{lens(14, 8)}{lens(34, 8)}<path d="M22 25h4M6 24l-3-3M42 24l3-3" stroke={INK} strokeWidth="3" fill="none" /></>),
  sunglasses: svg(<><path d="M5 20h38l-2 8c-1 4-4 6-8 6-5 0-7-3-8-7h-4c-1 4-3 7-8 7-4 0-7-2-8-6z" fill={INK} /></>),
  glasses3d: svg(<><rect x="5" y="18" width="16" height="14" rx="3" fill="#ff5a4f" stroke={INK} strokeWidth="2.5" /><rect x="27" y="18" width="16" height="14" rx="3" fill="#4fa3ff" stroke={INK} strokeWidth="2.5" /><path d="M21 24h6" stroke={INK} strokeWidth="2.5" /></>),
  monocle: svg(<><circle cx="21" cy="19" r="10" fill="none" stroke={INK} strokeWidth="2" /><circle cx="21" cy="19" r="6" fill={INK} opacity="0.18" /><path d="M31 24c4 3 2 8 5 10s2 5 0 8" fill="none" stroke="#ffc83d" strokeWidth="1.8" strokeDasharray="1 3.2" /><path d="M31 24c4 3 2 8 5 10s2 5 0 8" fill="none" stroke="#ffc83d" strokeWidth="1.8" strokeDasharray="0.1 3.4" /></>),
  heartGlasses: svg(<><path d="M14 36C5 29 4 22 8 19c3-2 6 0 6 3 0-3 3-5 6-3 4 3 3 10-6 17z" fill="#ff5a4f" transform="translate(0 -3)" /><path d="M34 36c-9-7-10-14-6-17 3-2 6 0 6 3 0-3 3-5 6-3 4 3 3 10-6 17z" fill="#ff5a4f" transform="translate(0 -3)" /></>),
  skiGoggles: svg(<><path d="M2 22h4M42 22h4" stroke={INK} strokeWidth="5" /><path d="M6 22c0-6 4-8 8-8h20c4 0 8 2 8 8v4c0 6-4 9-9 9h-5c-2 0-3-2-4-3-1 1-2 3-4 3h-5c-5 0-9-3-9-9z" fill="#4fa3ff" stroke={INK} strokeWidth="3" /><path d="M12 20h8" stroke="#fff" strokeWidth="2" /></>),
  headsetMic: svg(<><path d="M10 28V24c0-8 6-13 14-13s14 5 14 13v4" fill="none" stroke={INK} strokeWidth="3" /><rect x="6" y="26" width="8" height="12" rx="3" fill={INK} /><rect x="34" y="26" width="8" height="12" rx="3" fill={INK} /><path d="M38 38c0 4-4 5-10 5" fill="none" stroke={INK} strokeWidth="2.5" /><circle cx="27" cy="43" r="2.5" fill={CLAY} /></>),
  gradCap: svg(<><path d="M24 10 4 19l20 9 20-9z" fill={INK} /><path d="M13 25v8c3 3 7 4 11 4s8-1 11-4v-8l-11 5z" fill={INK} opacity="0.75" /><path d="M42 20v12" stroke={CLAY} strokeWidth="2.5" /><circle cx="42" cy="34" r="2.5" fill={CLAY} /></>),
  spaceHelmet: svg(<><path d="M7 38C5 18 13 7 24 7s19 11 17 31z" fill={INK} opacity="0.2" stroke={INK} strokeWidth="3" /><path d="M12 22c0-6 5-9 12-9s12 3 12 9v6c0 3-3 5-6 5H18c-3 0-6-2-6-5z" fill={INK} /><path d="M16 21c1-3 4-4 7-4" stroke="#fff" strokeWidth="2.5" fill="none" /><rect x="5" y="37" width="38" height="6" rx="3" fill={CLAY} /></>),
  partyHat: svg(<><path d="M24 5 36 40H12z" fill={CLAY} /><path d="M18 24l14 5M15 33l19 5" stroke="#fff" strokeWidth="3" /><circle cx="24" cy="6" r="3.5" fill={INK} /></>),
  crown: svg(<><path d="M6 36 4 14l10 9 10-15 10 15 10-9-2 22z" fill="#ffc83d" stroke={INK} strokeWidth="2.5" /><circle cx="24" cy="30" r="2.5" fill="#ff5a4f" /></>),
  topHat: svg(<><rect x="13" y="6" width="22" height="26" rx="2" fill={INK} /><rect x="13" y="24" width="22" height="5" fill={CLAY} /><rect x="4" y="32" width="40" height="6" rx="3" fill={INK} /></>),
  beanie: svg(<><path d="M8 36c0-14 7-22 16-22s16 8 16 22z" fill="#4fa3ff" /><rect x="6" y="33" width="36" height="8" rx="3" fill={INK} /><circle cx="24" cy="11" r="4.5" fill={INK} /></>),
  chefHat: svg(<><path d="M12 36V25a8 8 0 0 1 2-15 9 9 0 0 1 20 0 8 8 0 0 1 2 15v11z" fill="#fff" stroke={INK} strokeWidth="2.5" /><path d="M12 31h24" stroke={INK} strokeWidth="2.5" /><rect x="12" y="36" width="24" height="5" fill={INK} /></>),
  cowboyHat: svg(<><path d="M13 30c-2-8 0-16 5-17 2 0 4 3 6 3s4-3 6-3c5 1 7 9 5 17z" fill="#b8772f" stroke={INK} strokeWidth="2" /><path d="M2 20c2 12 10 18 22 18s20-6 22-18c-4 6-8 9-12 9H14c-4 0-8-3-12-9z" fill="#b8772f" stroke={INK} strokeWidth="2" /><path d="M14 27h20" stroke={INK} strokeWidth="2.5" /></>),
  halo: svg(<><ellipse cx="24" cy="24" rx="16" ry="6" fill="none" stroke="#ffc83d" strokeWidth="5" /><ellipse cx="24" cy="24" rx="16" ry="6" fill="none" stroke={INK} strokeWidth="1" opacity="0.5" /></>),
  antennaBobble: svg(<><path d="M24 42c-6-2-6-5 0-7s6-5 0-7-6-5 0-7" fill="none" stroke={INK} strokeWidth="2.5" /><circle cx="24" cy="10" r="6" fill={CLAY} /><rect x="14" y="41" width="20" height="5" rx="2.5" fill={INK} /></>),
  flower: svg(<><g fill="#ff8fb0">{[0, 72, 144, 216, 288].map(a => <circle key={a} cx="24" cy="12" r="7" transform={`rotate(${a} 24 22)`} />)}</g><circle cx="24" cy="22" r="6" fill="#ffc83d" /><path d="M24 30v14" stroke="#4aa86a" strokeWidth="3" /></>),
  bowTie: svg(<><path d="M24 24 5 13v22zM24 24l19-11v22z" fill={CLAY} /><rect x="20" y="19" width="8" height="10" rx="3" fill={INK} /></>),
  scarf: svg(<><path d="M6 15c10 7 26 7 36 0v10c-10 7-26 7-36 0z" fill={CLAY} /><path d="M30 28l3 15h9l-3-15z" fill={CLAY} /><path d="M33 34h8M34 39h7" stroke="#fff" strokeWidth="2" /></>),
}

const DRAG_START_PX = 6
type Drag = { slot: PropSlot; name: PropName; x: number; y: number }

type Props = {
  worn: PropSet
  onChange: (next: PropSet) => void
  /** A prop went on: Otto reacts. */
  onWear?: (name: PropName) => void
  reduced?: boolean
}

export default function Wardrobe({ worn, onChange, onWear, reduced = false }: Props) {
  const [slot, setSlot] = useState<PropSlot>('eyes')
  const [cursor, setCursor] = useState<Record<PropSlot, number>>({ eyes: 0, head: 0, neck: 0 })
  const [touched, setTouched] = useState(false)
  const [status, setStatus] = useState('')
  const [drag, setDrag] = useState<Drag | null>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const items = useRef<(HTMLDivElement | null)[]>([])
  const pending = useRef<{ slot: PropSlot; name: PropName; id: number; x: number; y: number; moved: boolean } | null>(null)
  const ignoreClick = useRef(false)
  const live = useRef({ worn, onChange, onWear })
  live.current = { worn, onChange, onWear }
  const list = PROPS[slot] as readonly PropName[]

  const announce = (next: PropSet, name: PropName | null, verb: string) => {
    setTouched(true)
    setStatus(`${verb} ${name ? PROP_LABEL[name] : 'everything'}. Wearing: ${describe(next)}.`)
  }
  const put = (s: PropSlot, name: PropName) => {
    const { worn: w, onChange: change, onWear: react } = live.current
    const next = wear(w, s, name)
    change(next)
    announce(next, name, 'Put on')
    playSite('faceChange')
    react?.(name)
  }
  const remove = (s: PropSlot) => {
    const { worn: w, onChange: change } = live.current
    const name = w[s]
    if (!name) return
    const next = takeOff(w, s)
    change(next)
    announce(next, name, 'Took off')
    playSite('tick')
  }
  const toggle = (s: PropSlot, name: PropName) => (live.current.worn[s] === name ? remove(s) : put(s, name))
  const surprise = () => {
    const next = randomOutfit(worn)
    onChange(next)
    setTouched(true)
    setStatus(`Surprise. Wearing: ${describe(next)}.`)
    playSite('faceChange')
    const name = newlyWorn(worn, next)
    if (name) onWear?.(name)
  }
  const clear = () => {
    if (describe(worn) === 'nothing') return
    onChange({ eyes: null, head: null, neck: null })
    setTouched(true)
    setStatus('Took everything off. Wearing: nothing.')
    playSite('tick')
  }

  // Tabs: arrows move focus and selection together.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = PROP_SLOTS.indexOf(slot)
    const n = PROP_SLOTS.length
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (j === null) return
    e.preventDefault()
    setSlot(PROP_SLOTS[j])
    playSite('tick')
    tabs.current[j]?.focus()
  }

  const focusItem = (i: number) => {
    setCursor(c => ({ ...c, [slot]: i }))
    items.current[i]?.focus()
  }
  const onItemKey = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const n = list.length
    if (e.key === 'ArrowRight') focusItem((i + 1) % n)
    else if (e.key === 'ArrowLeft') focusItem((i - 1 + n) % n)
    else if (e.key === 'Home') focusItem(0)
    else if (e.key === 'End') focusItem(n - 1)
    else if (e.key === 'Enter' || e.key === ' ') toggle(slot, list[i])
    else if (e.key === 'Delete' || e.key === 'Backspace') remove(slot)
    else return
    e.preventDefault()
  }

  // Pointer drag with a ghost. A press that never moves is a click.
  const onItemDown = (e: ReactPointerEvent<HTMLDivElement>, name: PropName) => {
    if (e.button !== 0) return
    pending.current = { slot, name, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  }
  useEffect(() => {
    const overOtto = (x: number, y: number) =>
      document.elementsFromPoint(x, y).some(el => el.matches('.faces__stage, .otto-stage, .otto-stage__robot'))
    const onMove = (e: PointerEvent) => {
      const p = pending.current
      if (!p || e.pointerId !== p.id) return
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_START_PX) return
      p.moved = true
      setDrag({ slot: p.slot, name: p.name, x: e.clientX, y: e.clientY })
    }
    const onUp = (e: PointerEvent) => {
      const p = pending.current
      if (!p || e.pointerId !== p.id) return
      pending.current = null
      if (!p.moved) return
      setDrag(null)
      ignoreClick.current = true
      setTimeout(() => { ignoreClick.current = false }, 0)
      const { worn: w } = live.current
      if (overOtto(e.clientX, e.clientY)) { if (w[p.slot] !== p.name) put(p.slot, p.name) }
      else if (w[p.slot] === p.name && !document.elementsFromPoint(e.clientX, e.clientY).some(el => el.matches('.wardrobe__shelf'))) remove(p.slot)
    }
    const onCancel = (e: PointerEvent) => {
      if (pending.current && e.pointerId === pending.current.id) { pending.current = null; setDrag(null) }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- reads the latest props through `live`

  return (
    <div className="wardrobe">
      <div className="wardrobe__tabs" role="tablist" aria-label="Where Otto wears it" onKeyDown={onTabKey}>
        {PROP_SLOTS.map((s, i) => (
          <button key={s} ref={el => { tabs.current[i] = el }} type="button" role="tab" id={`wardrobe-tab-${s}`} className="faces__tab" data-slot={s}
            aria-selected={s === slot} aria-controls="wardrobe-shelf" tabIndex={s === slot ? 0 : -1}
            onClick={() => { if (s !== slot) { setSlot(s); playSite('tick') } }}>{SLOT_LABEL[s]}</button>
        ))}
      </div>
      <div id="wardrobe-shelf" className="wardrobe__shelf" role="listbox" aria-label={`${SLOT_LABEL[slot]} props`}>
        {list.map((name, i) => (
          <div key={`${slot}-${name}`} ref={el => { items.current[i] = el }} role="option" className="wardrobe__item" data-prop={name}
            aria-selected={worn[slot] === name} aria-label={PROP_LABEL[name]} title={PROP_LABEL[name]}
            data-dragging={drag?.name === name || undefined} tabIndex={cursor[slot] === i ? 0 : -1}
            onFocus={() => setCursor(c => (c[slot] === i ? c : { ...c, [slot]: i }))}
            onKeyDown={e => onItemKey(e, i)} onPointerDown={e => onItemDown(e, name)}
            onClick={() => { if (!ignoreClick.current) { setCursor(c => ({ ...c, [slot]: i })); toggle(slot, name) } }}>
            {ICONS[name]}
          </div>
        ))}
      </div>
      <p className="wardrobe__name" data-prop-name>{PROP_LABEL[list[cursor[slot]]]}{worn[slot] === list[cursor[slot]] ? ' (on)' : ''}</p>
      <div className="wardrobe__bar">
        <p className="wardrobe__now">Wearing: <strong data-wearing>{describe(worn)}</strong></p>
        <button type="button" className="site-chip wardrobe__btn" data-surprise onClick={surprise}>Surprise me</button>
        <button type="button" className="site-chip wardrobe__btn" onClick={clear} aria-disabled={describe(worn) === 'nothing' || undefined}>Take it all off</button>
      </div>
      <p className="wardrobe__hint">Drag a prop onto Otto, or press Enter on it. Drag it away or press Delete to take it off.</p>
      {/* Announced only after the visitor acts. */}
      <p className="moodmap__sr" aria-live="polite">{touched ? status : ''}</p>
      {drag && <div className="wardrobe__ghost" data-reduced={reduced || undefined} aria-hidden="true" style={{ left: drag.x, top: drag.y }}>{ICONS[drag.name]}</div>}
    </div>
  )
}
