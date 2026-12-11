// The faces chapter: one big Otto with the caption for his face under him, then a tablist: the mood map and status
// chips (Faces, the default), poses and gestures. Only the active panel is rendered.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createGestureChannel, GESTURE_NAMES } from '../otto'
import { ROBOT_EXPRESSIONS, STATUS_FACES, type PropName, type PropSet, type RobotExpression, type RobotPose } from '../otto/robot/robot'
import MoodMap from './MoodMap'
import Wardrobe from './Wardrobe'
import { REACTION_MS, reactionFor } from './outfit'
import Chapter from './Chapter'
import Showcase from './Showcase'
import { reducedMotion } from './scroll'
import { playSite } from './siteSound'
import './faces.css'
import './wardrobe.css'

// Triggers: OttoDock expressionFor/poseFor (voice status), OttoStage (asleep), awareness/reactions.ts, guidance/guide.ts.
const ASK = 'Otto shows this when your app asks for it (an express event or the face attribute).'
const WHEN: Record<RobotExpression, string> = {
  happy: 'Otto looks happy when he is ready and waiting for you.',
  searching: 'Otto looks like he is searching while he connects, and at the start of a task.',
  excited: 'Otto looks excited while he is speaking an answer out loud.',
  alert: 'Otto looks alert when he needs your answer, or when something goes wrong in passing.',
  resting: 'Otto shows resting eyes when he dozes off after a long quiet, or when the conversation ends in the Gemini adapter.',
  sad: 'Otto looks sad when something small breaks.',
  curious: 'Otto looks curious when something new appears on the page, when he offers to help, or while he waits on you.',
  glitch: 'Otto glitches when something really breaks, or when the voice connection errors.',
  crying: 'Otto cries when three things break within a minute.',
  bored: 'Otto looks bored after a long quiet, just before he dozes off.',
  lowBattery: 'Otto shows a low battery when your device is below 15% and not charging, where the browser reports it.',
  musical: 'Otto looks musical when audio or video plays on the page.',
  focused: 'Otto looks focused while a long task runs.',
  starry: ASK, love: ASK, wink: ASK, sideEye: ASK, skeptical: ASK, frown: ASK, angry: ASK, thrilled: ASK, dazed: ASK,
  stunned: ASK, scared: ASK, dizzy: ASK, smug: ASK, deadpan: ASK, shy: ASK, playful: ASK, nervous: ASK, confused: ASK,
  proud: ASK, giggle: ASK, loading: ASK,
}
const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
const count = ROBOT_EXPRESSIONS.length
const EYEBROW = `${NUMBER_WORDS[count] ?? count} faces`
const POSES: readonly RobotPose[] = ['idle', 'listening', 'talking', 'thinking']
const GESTURE_LABEL: Record<(typeof GESTURE_NAMES)[number], string> = {
  welcomeWave: 'Wave hello', celebrate: 'Celebrate', nod: 'Nod', headShake: 'Shake head', thinkingHand: 'Think it over',
  goodbyeWave: 'Wave goodbye', lookAround: 'Look around', stretch: 'Stretch', pointLeft: 'Point left', pointRight: 'Point right',
  wobble: 'Get dizzy', wiggle: 'Wiggle', dangle: 'Dangle', leanInto: 'Lean in',
}
const TABS = [{ id: 'faces', label: 'Faces' }, { id: 'poses', label: 'Poses' }, { id: 'gestures', label: 'Gestures' }, { id: 'wardrobe', label: 'Wardrobe' }] as const
type Tab = (typeof TABS)[number]['id']

/** The tab a key moves to from index `i` of `n` (Left/Right wrap, Home/End), or null when the key is not ours. */
export function nextTab(i: number, key: string, n: number): number | null {
  if (key === 'ArrowRight') return (i + 1) % n
  if (key === 'ArrowLeft') return (i - 1 + n) % n
  if (key === 'Home') return 0
  if (key === 'End') return n - 1
  return null
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replace(/([A-Z])/g, c => ' ' + c.toLowerCase())

type Props = { worn: PropSet; onWorn: (next: PropSet) => void }

export default function Faces({ worn, onWorn }: Props) {
  const [face, setFace] = useState<RobotExpression>('happy')
  const [reaction, setReaction] = useState<RobotExpression | null>(null)
  const reactionTimer = useRef(0)
  const [pose, setPose] = useState<RobotPose>('idle')
  const [touched, setTouched] = useState(false)
  // Focus inside the mood map stops the auto-cycle for good (WCAG 2.2.2). Not `touched`: that also turns on announcements.
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [tab, setTab] = useState<Tab>('faces')
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const channel = useMemo(createGestureChannel, [])
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || touched || paused || reducedMotion()) return
    const id = setInterval(() => setFace(f => ROBOT_EXPRESSIONS[(ROBOT_EXPRESSIONS.indexOf(f) + 1) % ROBOT_EXPRESSIONS.length]), 2400)
    return () => clearInterval(id)
  }, [visible, touched, paused])

  // A prop going on makes him pull a face for a moment; then the chapter's own face is back.
  const react = (name: PropName) => {
    window.clearTimeout(reactionTimer.current)
    setReaction(reactionFor(name))
    reactionTimer.current = window.setTimeout(() => setReaction(null), REACTION_MS)
  }
  useEffect(() => () => window.clearTimeout(reactionTimer.current), [])

  const shown = reaction ?? face // what he shows now: the readout, caption and live region describe this one

  const pickFace = (f: RobotExpression) => { setTouched(true); setFace(f); playSite('faceChange') }
  const pickPose = (p: RobotPose) => { setPose(p); playSite('tick') }
  const play = (g: (typeof GESTURE_NAMES)[number]) => { channel.play(g); playSite('tick') }
  const pickTab = (t: Tab) => { if (t !== tab) { setTab(t); playSite('tick') } }
  // Automatic activation: arrows move focus and selection together.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = nextTab(TABS.findIndex(t => t.id === tab), e.key, TABS.length)
    if (i === null) return
    e.preventDefault()
    pickTab(TABS[i].id)
    tabs.current[i]?.focus()
  }

  const visual = (
    <div className="faces" ref={box}>
      <Showcase className="faces__stage" expression={shown} pose={pose} gestures={channel} worn={worn} />
      <p className="faces__now">Face: <strong data-face-now>{cap(shown)}</strong></p>
      <p className="faces__caption">{WHEN[shown]}</p>
      {/* Announced only after the visitor picks, so the auto-cycle never talks over a screen reader every 2.4 s. */}
      <p className="moodmap__sr" aria-live="polite">{touched || reaction ? WHEN[shown] : ''}</p>
      <div className="faces__tabs" role="tablist" aria-label="Otto's controls" onKeyDown={onTabKey}>
        {TABS.map((t, i) => (
          <button key={t.id} ref={el => { tabs.current[i] = el }} type="button" role="tab" id={`faces-tab-${t.id}`} className="faces__tab"
            aria-selected={t.id === tab} aria-controls="faces-panel" tabIndex={t.id === tab ? 0 : -1} onClick={() => pickTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className="faces__panel" role="tabpanel" id="faces-panel" aria-labelledby={`faces-tab-${tab}`} tabIndex={0}>
        {tab === 'faces' && <>
          <MoodMap face={face} onPick={pickFace} onInteract={() => setPaused(true)} />
          <div className="faces__row faces__row--faces" role="group" aria-label="Otto's status faces">
            <span className="faces__label">States, not feelings</span>
            {STATUS_FACES.map(f => (
              <button key={f} type="button" className="site-chip" data-face={f} aria-pressed={f === face} onClick={() => pickFace(f)}>{cap(f)}</button>
            ))}
          </div>
        </>}
        {tab === 'poses' && (
          <div className="faces__row" role="group" aria-label="Otto's poses">
            {POSES.map(p => (
              <button key={p} type="button" className="site-chip" data-pose={p} aria-pressed={p === pose} onClick={() => pickPose(p)}>{cap(p)}</button>
            ))}
          </div>
        )}
        {tab === 'wardrobe' && <Wardrobe worn={worn} onChange={onWorn} onWear={react} reduced={reducedMotion()} />}
        {tab === 'gestures' && (
          <div className="faces__row" role="group" aria-label="Otto's gestures">
            {GESTURE_NAMES.map(g => (
              <button key={g} type="button" className="site-chip" data-gesture={g} onClick={() => play(g)}>{GESTURE_LABEL[g]}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  return <Chapter id="faces" eyebrow={EYEBROW} heading={['He shows', 'how he feels.']} label="Otto's faces" spot="right" visual={visual} />
}
