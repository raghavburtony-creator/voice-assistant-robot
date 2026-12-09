// The first paint: Otto's visor, whose eyes power on while the robot's code and the fonts load, then it fades away.
// Skipped when everything is ready at once (a cached visit). Status text keeps it readable for screen readers.

import { useEffect, useState } from 'react'

const SKIP_MS = 300
const MAX_MS = 4000

export default function Preloader({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<'wait' | 'show' | 'leave' | 'gone'>('wait')
  const [progress, setProgress] = useState(0.1)
  useEffect(() => {
    let done = false
    const started = performance.now()
    const show = window.setTimeout(() => { if (!done) setPhase('show') }, SKIP_MS)
    const finish = () => {
      if (done) return
      done = true
      setProgress(1)
      const quick = performance.now() - started < SKIP_MS
      setPhase(quick ? 'gone' : 'leave')
      onDone()
      if (!quick) window.setTimeout(() => setPhase('gone'), 700)
    }
    // The robot's scene is the heavy chunk; the fonts are what the first screen reads in.
    const robot = import('../otto/robot/ClayScene').then(() => setProgress(p => Math.max(p, 0.7)))
    const fonts = document.fonts?.ready.then(() => setProgress(p => Math.max(p, 0.4))) ?? Promise.resolve()
    Promise.allSettled([robot, fonts]).then(finish)
    const cap = window.setTimeout(finish, MAX_MS)
    return () => { done = true; window.clearTimeout(show); window.clearTimeout(cap) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (phase === 'gone' || phase === 'wait') return null
  return (
    <div className="site-preloader" data-phase={phase} role="status" aria-live="polite">
      <div className="site-preloader__visor" aria-hidden="true">
        <span className="site-preloader__eye" /><span className="site-preloader__eye" />
      </div>
      <div className="site-preloader__bar" aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>
      <span className="site-sr">{phase === 'leave' ? 'Otto is ready' : 'Otto is waking up'}</span>
    </div>
  )
}
