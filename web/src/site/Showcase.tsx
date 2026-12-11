// A standalone Otto for a section (the hero, the faces, the customiser). It mounts only while its section is near the
// screen, so with the walking Otto there are never more than two WebGL contexts, and unmounting releases this one.
// Without WebGL 2 a still picture stands in.

import { useEffect, useRef, useState } from 'react'
import { OttoConfigProvider, OttoRobot, defineOttoConfig, type GestureChannel, type ThemeName } from '../otto'
import type { PropSet, RobotExpression, RobotPose } from '../otto/robot/robot'

/** How many showcase Ottos are in view now. */
let showcases = 0

type Props = {
  expression: RobotExpression
  pose?: RobotPose
  gestures?: GestureChannel
  theme?: ThemeName
  say?: string
  /** What he wears (the wardrobe in the faces chapter). */
  worn?: PropSet
  onActivate?: () => void
  className?: string
}

export default function Showcase({ expression, pose = 'idle', gestures, theme = 'default', say, worn, onActivate, className }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [noWebGL, setNoWebGL] = useState(false)
  const config = useState(() => new Map<ThemeName, ReturnType<typeof defineOttoConfig>>())[0]
  if (!config.has(theme)) config.set(theme, defineOttoConfig({ theme }))
  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '200px 0px' })
    // While this Otto is well in view, the walking one steps out (site.css), so there is only ever one Otto on screen.
    let inView = false
    const showing = new IntersectionObserver(([entry]) => {
      const next = entry.isIntersecting
      if (next !== inView) { inView = next; showcases += next ? 1 : -1; document.documentElement.toggleAttribute('data-showcase', showcases > 0) }
    }, { rootMargin: '-30% 0px -30% 0px' }) // any part of it in the middle of the screen
    observer.observe(el)
    showing.observe(el)
    return () => {
      observer.disconnect()
      showing.disconnect()
      if (inView) { showcases -= 1; document.documentElement.toggleAttribute('data-showcase', showcases > 0) }
    }
  }, [])
  return (
    <div ref={box} className={['site-showcase', className].filter(Boolean).join(' ')} data-ready={near || undefined}>
      <div className="site-skeleton site-showcase__skeleton" aria-hidden="true" />
      {noWebGL
        ? <img className="site-showcase__still" src="/otto-still.png" alt="" />
        : near && <OttoConfigProvider config={config.get(theme)!}>
          <OttoRobot pose={pose} expression={expression} gestures={gestures} say={say} worn={worn} onActivate={onActivate}
            onError={() => setNoWebGL(true)} />
        </OttoConfigProvider>}
    </div>
  )
}
