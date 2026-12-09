// One chapter of the site: an eyebrow, a display heading (its lines rise in, scroll.ts), short copy and a visual. The
// section is a runtime destination (sections.ts) and a show_target target, and holds the spot Otto walks to.

import type { ReactNode } from 'react'
import type { Spot } from './sections'

type Props = {
  id: string
  eyebrow: string
  /** Each string is one line of the heading. */
  heading: readonly string[]
  /** What show_target and the page snapshot call this section. */
  label: string
  spot: Spot
  children?: ReactNode
  visual?: ReactNode
  className?: string
}

export default function Chapter({ id, eyebrow, heading, label, spot, children, visual, className }: Props) {
  return (
    <section id={id} tabIndex={-1} className={['site-chapter', className].filter(Boolean).join(' ')} data-spot={spot}
      data-otto-target={id} data-otto-label={label} aria-labelledby={`${id}-title`}>
      <div className="site-chapter__text">
        <p className="site-eyebrow" data-reveal>{eyebrow}</p>
        <h2 id={`${id}-title`} className="site-display" data-split>
          {heading.map(line => <span key={line} className="site-display__line">{line}</span>)}
        </h2>
        <div className="site-chapter__body" data-reveal>{children}</div>
      </div>
      {visual && <div className="site-chapter__visual" data-reveal>{visual}</div>}
      <span className="site-spot" data-spot={spot} aria-hidden="true" />
    </section>
  )
}
