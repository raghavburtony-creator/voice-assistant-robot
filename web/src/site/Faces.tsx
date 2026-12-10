// The faces chapter: one big Otto, a chip per face, a caption with the real trigger for it, plus poses and gestures.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createGestureChannel, GESTURE_NAMES } from '../otto'
import { ROBOT_EXPRESSIONS, STATUS_FACES, type RobotExpression, type RobotPose } from '../otto/robot/robot'
import MoodMap from './MoodMap'
import Chapter from './Chapter'
import Showcase from './Showcase'
import { reducedMotion } from './scroll'
import { playSite } from './siteSound'
import './faces.css'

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
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replace(/([A-Z])/g, c => ' ' + c.toLowerCase())

export default function Faces() {
  const [face, setFace] = useState<RobotExpression>('happy')
  const [pose, setPose] = useState<RobotPose>('idle')
  const [touched, setTouched] = useState(false)
  const [visible, setVisible] = useState(false)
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
    if (!visible || touched || reducedMotion()) return
    const id = setInterval(() => setFace(f => ROBOT_EXPRESSIONS[(ROBOT_EXPRESSIONS.indexOf(f) + 1) % ROBOT_EXPRESSIONS.length]), 2400)
    return () => clearInterval(id)
  }, [visible, touched])

  const pickFace = (f: RobotExpression) => { setTouched(true); setFace(f); playSite('faceChange') }
  const pickPose = (p: RobotPose) => { setPose(p); playSite('tick') }
  const play = (g: (typeof GESTURE_NAMES)[number]) => { channel.play(g); playSite('tick') }

  const visual = (
    <div className="faces" ref={box}>
      <Showcase className="faces__stage" expression={face} pose={pose} gestures={channel} />
      <p className="faces__now">Face: <strong data-face-now>{cap(face)}</strong></p>
      <MoodMap face={face} onPick={pickFace} />
      <div className="faces__row faces__row--faces" role="group" aria-label="Otto's status faces">
        <span className="faces__label">States, not feelings</span>
        {STATUS_FACES.map(f => (
          <button key={f} type="button" className="site-chip" data-face={f} aria-pressed={f === face} onClick={() => pickFace(f)}>{cap(f)}</button>
        ))}
      </div>
      <p className="faces__caption">{WHEN[face]}</p>
      {/* Announced only after the visitor picks, so the auto-cycle never talks over a screen reader every 2.4 s. */}
      <p className="moodmap__sr" aria-live="polite">{touched ? WHEN[face] : ''}</p>
      <div className="faces__controls">
        <div className="faces__row" role="group" aria-label="Otto's poses">
          <span className="faces__label" aria-hidden="true">Pose</span>
          {POSES.map(p => (
            <button key={p} type="button" className="site-chip" data-pose={p} aria-pressed={p === pose} onClick={() => pickPose(p)}>{cap(p)}</button>
          ))}
        </div>
        <div className="faces__row" role="group" aria-label="Otto's gestures">
          <span className="faces__label" aria-hidden="true">Gesture</span>
          {GESTURE_NAMES.map(g => (
            <button key={g} type="button" className="site-chip" data-gesture={g} onClick={() => play(g)}>{GESTURE_LABEL[g]}</button>
          ))}
        </div>
      </div>
    </div>
  )

  return <Chapter id="faces" eyebrow={EYEBROW} heading={['He shows', 'how he feels.']} label="Otto's faces" spot="right" visual={visual} />
}
