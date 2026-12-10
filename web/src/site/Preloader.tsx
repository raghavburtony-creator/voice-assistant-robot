// The first paint: Otto's visor, whose eyes power on while the fonts load, then it fades away. The robot's code is only
// prefetched, never awaited: the showcase shows its own skeleton until his canvas exists. Skipped on a quick (cached)
// visit. Status text keeps it readable for screen readers.

import { useEffect, useState } from 'react'

const SKIP_MS = 300
const MAX_MS = 1200

export default function Preloader({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<'wait' | 'show' | 'leave' | 'gone'>('wait')
  const [progress, setProgress] = useState(0.1)
  useEffect(() => {
    let done = false
    let leave = 0
    const started = performance.now()
    const show = window.setTimeout(() => { if (!done) { setPhase('show'); setProgress(0.5) } }, SKIP_MS)
    const finish = () => {
      if (done) return
      done = true
      setProgress(1)
      const quick = performance.now() - started < SKIP_MS
      setPhase(quick ? 'gone' : 'leave')
      onDone()
      if (!quick) leave = window.setTimeout(() => setPhase('gone'), 700)
    }
    void import('../otto/robot/ClayScene').catch(() => {}) // prefetch only
    void (document.fonts?.ready ?? Promise.resolve()).then(finish, finish)
    const cap = window.setTimeout(finish, MAX_MS)
    return () => { done = true; window.clearTimeout(show); window.clearTimeout(cap); window.clearTimeout(leave) }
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
