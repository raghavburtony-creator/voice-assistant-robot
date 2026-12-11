// "What Otto can do": ten cards in four clusters (Talk, Act, Guide, Extend), each claim checked against README.md. Privacy
// promises live in the Privacy chapter, so these cards name capabilities only. Tags appear only where they say something:
// "Opt-in", "Early", "Android only". The li carries data-reveal (scroll.ts animates its transform) and the article carries
// the hover lift, so the two never fight. Each cluster is its own .f-grid, which the walking robot avoids.

import type { ReactNode } from 'react'
import Chapter from './Chapter'
import './features.css'

type Card = { id: string; kind: string; title: string; copy: string; tags?: readonly string[]; art: ReactNode }
type Cluster = { id: string; name: string; summary: string; cards: readonly Card[] }

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const bars = [10, 22, 34, 18, 40, 26, 14, 30, 20, 8]
const swatches = [['#b5a1ff', 0], ['#4a5ad8', 1], ['#34e0c4', 2], ['#e9e9f2', 3]] as const

const CLUSTERS: readonly Cluster[] = [
  { id: 'talk', name: 'Talk', summary: 'A conversation, out loud or in text.', cards: [
    { id: 'voice', kind: 'Voice', title: 'Talk, or just type.',
      copy: 'Otto answers out loud with Gemini Live. Hold to talk, leave the mic open, or type. A "Hey Otto" wake phrase is there if you switch it on.',
      art: <svg viewBox="0 0 220 48">{bars.map((h, i) => <rect key={i} className="f-bar" x={8 + i * 22} y={24 - h / 2} width="8" height={h} rx="4" style={{ animationDelay: `${i * 0.12}s` }} />)}</svg> },
    { id: 'awareness', kind: 'Awareness', title: 'Notices what happens.',
      copy: 'Your app reports an event and Otto decides whether a look, a gesture or a few words fit. He reads the page’s headings and errors, and puts what reads better than it sounds on a card.',
      art: <svg viewBox="0 0 120 48"><circle cx="30" cy="24" r="6" fill="currentColor" /><circle className="f-ping" cx="30" cy="24" r="6" {...S} /><path {...S} d="M54 24h30M76 16l8 8-8 8" /><rect {...S} x="94" y="14" width="18" height="20" rx="6" /></svg> },
  ] },
  { id: 'act', name: 'Act', summary: 'He does the work; your app stays in charge.', cards: [
    { id: 'acting', kind: 'Acting on the page', title: 'Does things, not just talks.',
      copy: 'Otto opens pages, runs your app’s commands, reads what is on screen and highlights a target. Every action is checked twice, and most can be undone from the panel.',
      art: <svg viewBox="0 0 220 48"><rect {...S} x="8" y="6" width="120" height="36" rx="8" /><path {...S} d="M20 18h50M20 28h80" opacity=".5" /><rect className="f-hl" {...S} x="96" y="12" width="26" height="14" rx="5" /><path fill="currentColor" d="M150 12l22 12-9 2-5 9z" /><path {...S} d="M186 24a14 14 0 1 1 6 12M186 36v-8h8" /></svg> },
    { id: 'tasks', kind: 'Tasks and research', title: 'Works in the background.',
      copy: 'Long jobs run beside the conversation: cancel one, finished work is verified, and approvals wait for you. Ask about the kit itself and he searches its reviewed docs and names the one he used.',
      art: <svg viewBox="0 0 120 48"><rect {...S} x="8" y="10" width="104" height="8" rx="4" /><rect className="f-fill" fill="currentColor" x="8" y="10" width="64" height="8" rx="4" /><rect {...S} x="8" y="30" width="104" height="8" rx="4" opacity=".5" /><rect fill="currentColor" opacity=".5" x="8" y="30" width="30" height="8" rx="4" /></svg> },
  ] },
  { id: 'guide', name: 'Guide', summary: 'Shows the way instead of describing it.', cards: [
    { id: 'guidance', kind: 'Interactive guidance', title: 'Shows you the way.',
      copy: 'Guided tasks walk through a flow step by step. Otto points, walks over or spotlights the target, and can offer help when you look stuck. He asks first when it is only a suggestion.',
      art: <svg viewBox="0 0 220 48"><circle {...S} cx="24" cy="24" r="8" /><circle {...S} cx="110" cy="24" r="8" opacity=".5" /><circle className="f-spot" cx="196" cy="24" r="14" fill="currentColor" opacity=".18" /><circle {...S} cx="196" cy="24" r="8" /><path {...S} strokeDasharray="2 7" d="M36 24h62M122 24h62" /></svg> },
    { id: 'movement', kind: 'Movement and sleep', title: 'Walks, gestures, dozes.',
      copy: 'He walks along the page, waves, nods and points. Leave him alone and he looks about, then falls asleep.',
      art: <svg viewBox="0 0 120 48"><path {...S} d="M10 40h100" opacity=".4" /><rect className="f-walk" {...S} x="20" y="14" width="22" height="22" rx="9" /><text x="78" y="22" fill="currentColor" fontSize="12" fontWeight="600">z</text><text x="90" y="14" fill="currentColor" fontSize="9" opacity=".7">z</text></svg> },
    { id: 'hand', kind: 'Hand gestures', title: 'Swipe to navigate.', tags: ['Opt-in'],
      copy: 'Start hand control, point at the webcam and swipe to step between views. Tracking runs in your browser.',
      art: <svg viewBox="0 0 120 48"><path {...S} d="M24 24h72M84 14l12 10-12 10" className="f-swipe" /><circle cx="24" cy="24" r="5" fill="currentColor" /></svg> },
  ] },
  { id: 'extend', name: 'Extend', summary: 'Drop him in, dress him up, give him tools.', cards: [
    { id: 'mascot', kind: 'Drop-in', title: 'One element, any page.',
      copy: 'The <otto-mascot> element puts the robot, his movement, gestures, sound and awareness on any site, no React needed; a React wrapper and a useOtto hook are included. Four themes (default, midnight, cyber, minimal) change his look and personality live, per instance. The Gemini voice panel stays with this repo’s server.',
      art: <svg viewBox="0 0 220 48"><path {...S} d="M30 12L10 24l20 12M190 12l20 12-20 12" /><rect {...S} x="46" y="8" width="48" height="32" rx="12" /><circle cx="62" cy="24" r="4" fill="currentColor" /><circle cx="78" cy="24" r="4" fill="currentColor" />{swatches.map(([c, i]) => <circle key={c} cx={114 + i * 18} cy="24" r="7" fill={c} opacity=".9" />)}</svg> },
    { id: 'extensions', kind: 'Extensions', title: 'Add skills and tools.',
      copy: 'Skills, plugins and MCP tools load only if the deployment allow-lists them, and only read-only tools can run.',
      art: <svg viewBox="0 0 120 48"><rect {...S} x="12" y="12" width="26" height="24" rx="6" /><rect {...S} x="47" y="12" width="26" height="24" rx="6" opacity=".6" /><rect {...S} strokeDasharray="3 5" x="82" y="12" width="26" height="24" rx="6" opacity=".6" /><path {...S} d="M95 19v10M90 24h10" /></svg> },
    { id: 'ar', kind: 'Phone AR', title: 'Otto in your room.', tags: ['Early', 'Android only'],
      copy: 'A first slice: on a compatible Android phone, place Otto on a surface or in front of you with WebXR. iPhones keep the 2D Otto.',
      art: <svg viewBox="0 0 120 48"><path {...S} d="M14 34l46-10 46 10-46 10z" opacity=".55" /><circle className="f-ping" {...S} cx="60" cy="28" r="8" /><rect {...S} x="50" y="6" width="20" height="16" rx="7" /></svg> },
  ] },
]

export default function Features() {
  return (
    <Chapter id="features" className="site-chapter--features" eyebrow="What Otto can do" heading={['More than', 'a talking head.']} label="the features" spot="right">
      <p>Everything below ships in the kit today. Some parts are opt-in, and phone AR is an early first slice.</p>
      <div className="f-clusters">
        {CLUSTERS.map(cl => (
          <div key={cl.id} role="group" aria-labelledby={`f-group-${cl.id}`} className={`f-cluster f-cluster--${cl.id}`}>
            <div className="f-cluster__head">
              <h3 id={`f-group-${cl.id}`} className="f-cluster__name">{cl.name}</h3>
              <p className="f-cluster__summary">{cl.summary}</p>
            </div>
            {/* The first card leads; f-grid--n2 / --n3 pick a layout with no empty cell. */}
            <ul className={`f-grid f-grid--n${cl.cards.length}`} role="list">
              {cl.cards.map((card, i) => (
                <li key={card.id} className={i === 0 ? 'f-item f-item--lead' : 'f-item'} data-reveal>
                  <article className="f-card-box">
                    <div className="f-art" aria-hidden="true">{card.art}</div>
                    <p className="f-kind">
                      <span>{card.kind}</span>
                      {card.tags?.length ? <span className="f-tags">{card.tags.map(t => <span key={t} className="f-tag">{t}</span>)}</span> : null}
                    </p>
                    <h4 className="f-title">{card.title}</h4>
                    <p className="f-copy">{card.copy}</p>
                  </article>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Chapter>
  )
}
