// The play chapter: four things to try on Otto, each ticked off when he feels it. The robot is the one walking Otto (this
// chapter mounts no robot of its own); the site hears his touches through <Otto onReaction> (Site.tsx) and hands the state down.
import { useEffect, useState } from 'react'
import Chapter from './Chapter'
import { PLAY_CARDS, isDone, type PlayState } from './play'
import './play.css'

type Props = { state: PlayState }

const Check = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>

export default function Play({ state }: Props) {
  // A face lasts a while; the readout says what comes next when it is over. Otto's own live region (.otto-sr) announces what he felt, so this one is plain text. The timer restarts with every touch (state.n).
  const [over, setOver] = useState(false)
  useEffect(() => {
    setOver(false)
    if (!state.ms) return
    const id = window.setTimeout(() => setOver(true), state.ms)
    return () => window.clearTimeout(id)
  }, [state.n, state.ms])
  const said = over ? state.then : state.said
  const left = PLAY_CARDS.filter(c => !isDone(state, c.topic)).length

  return (
    <Chapter id="play" eyebrow="Touch him" heading={['Go on,', 'touch him.']} label="Play with Otto" spot="left"
      visual={<div className="play__room" aria-hidden="true" />} className="play">
      <p>He feels it. Try all four, right on the robot. These need a pointer.</p>
      <ul className="play__cards">
        {PLAY_CARDS.map(({ topic, title, hint }) => {
          const done = isDone(state, topic)
          return (
            <li key={topic} className="play__card" data-topic={topic} data-done={done || undefined}>
              <span className="play__check" aria-hidden="true">{done && <Check />}</span>
              <span className="play__text">
                <strong className="play__title">{title}</strong>
                <span className="play__hint">{hint}</span>
              </span>
              <span className="play__sr">{done ? 'done' : 'not yet'}</span>
            </li>
          )
        })}
      </ul>
      <p className="play__said" data-play-said>{said}</p>
      <p className="play__left">{left === 0 ? 'All four done.' : `${left} to go.`}</p>
    </Chapter>
  )
}
