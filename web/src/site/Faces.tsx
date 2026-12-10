// The faces chapter: one big Otto, a chip per face, a caption with the real trigger for it, plus poses and gestures.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createGestureChannel, GESTURE_NAMES } from '../otto'
import { ROBOT_EXPRESSIONS, type RobotExpression, type RobotPose } from '../otto/robot/robot'
import Chapter from './Chapter'
import Showcase from './Showcase'
import { reducedMotion } from './scroll'
import { playSite } from './siteSound'
import './faces.css'

// Triggers: OttoDock expressionFor/poseFor (voice status), OttoStage (asleep), awareness/reactions.ts, guidance/guide.ts.
// CONTRACT STUB: Partial until unit E writes a line for every new face.
const WHEN: Partial<Record<RobotExpression, string>> = {
  happy: 'Otto looks happy when he is ready and waiting for you.',
  searching: 'Otto looks like he is searching while he connects and gets ready to listen.',
  excited: 'Otto looks excited while he is speaking an answer out loud.',
  alert: 'Otto looks alert when something goes wrong or a big change catches his eye.',
  resting: 'Otto shows resting eyes when he falls asleep or the conversation ends.',
  sad: 'Otto looks sad when he cannot do what you asked or a small thing breaks.',
  curious: 'Otto looks curious when something new appears on the page, or he offers to help.',
}
const POSES: readonly RobotPose[] = ['idle', 'listening', 'talking', 'thinking']
const GESTURE_LABEL: Record<(typeof GESTURE_NAMES)[number], string> = {
  welcomeWave: 'Wave hello', celebrate: 'Celebrate', nod: 'Nod', headShake: 'Shake head', thinkingHand: 'Think it over',
  goodbyeWave: 'Wave goodbye', lookAround: 'Look around', stretch: 'Stretch', pointLeft: 'Point left', pointRight: 'Point right',
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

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

  const pickFace = (f: RobotExpression) => { setTouched(true); setFace(f); playSite('tick'); playSite('faceChange') }
  const pickPose = (p: RobotPose) => { setPose(p); playSite('tick') }
  const play = (g: (typeof GESTURE_NAMES)[number]) => { channel.play(g); playSite('tick') }

  const visual = (
    <div className="faces" ref={box}>
      <Showcase className="faces__stage" expression={face} pose={pose} gestures={channel} />
      <div className="faces__row faces__row--faces" role="group" aria-label="Otto's faces">
        {ROBOT_EXPRESSIONS.map(f => (
          <button key={f} type="button" className="site-chip" data-face={f} aria-pressed={f === face} onClick={() => pickFace(f)}>{cap(f)}</button>
        ))}
      </div>
      <p className="faces__caption" aria-live={touched ? 'polite' : 'off'}>{WHEN[face]}</p>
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

  return <Chapter id="faces" eyebrow="Seven faces" heading={['He shows', 'how he feels.']} label="Otto's faces" spot="right" visual={visual} />
}
