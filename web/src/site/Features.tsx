// "What Otto can do": one card per shipped feature, each checked against README.md. Cards are a bento grid; the li carries
// data-reveal (scroll.ts animates its transform) and the article carries the hover lift, so the two never fight.

import type { ReactNode } from 'react'
import Chapter from './Chapter'
import './features.css'

type Card = { id: string; kind: string; title: string; copy: string; big?: boolean; wide?: boolean; art: ReactNode }

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const bars = [10, 22, 34, 18, 40, 26, 14, 30, 20, 8]

const CARDS: readonly Card[] = [
  { id: 'voice', kind: 'Voice', big: true, title: 'Talk, or just type.',
    copy: 'Otto answers out loud with Gemini Live. Hold to talk, leave the mic open, or type. An opt-in "Hey Otto" wake phrase is there if you want it.',
    art: <svg viewBox="0 0 220 48">{bars.map((h, i) => <rect key={i} className="f-bar" x={8 + i * 22} y={24 - h / 2} width="8" height={h} rx="4" style={{ animationDelay: `${i * 0.12}s` }} />)}</svg> },
  { id: 'awareness', kind: 'Awareness', title: 'Notices what happens.',
    copy: 'Your app reports an event. Otto decides whether a look, a gesture or a few words fit.',
    art: <svg viewBox="0 0 120 48"><circle cx="30" cy="24" r="6" fill="currentColor" /><circle className="f-ping" cx="30" cy="24" r="6" {...S} /><path {...S} d="M54 24h30M76 16l8 8-8 8" /><rect {...S} x="94" y="14" width="18" height="20" rx="6" /></svg> },
  { id: 'acting', kind: 'Acting on the page', big: true, title: 'Does things, not just talks.',
    copy: 'Otto opens pages, runs your app’s commands, reads what is on screen and highlights a target. Every action is checked twice, and most can be undone from the panel.',
    art: <svg viewBox="0 0 220 48"><rect {...S} x="8" y="6" width="120" height="36" rx="8" /><path {...S} d="M20 18h50M20 28h80" opacity=".5" /><rect className="f-hl" {...S} x="96" y="12" width="26" height="14" rx="5" /><path fill="currentColor" d="M150 12l22 12-9 2-5 9z" /><path {...S} d="M186 24a14 14 0 1 1 6 12M186 36v-8h8" /></svg> },
  { id: 'embodied', kind: 'Embodied help', title: 'Reads the room.',
    copy: 'Otto sees the page’s headings and errors, never typed values or password fields. What reads better than it sounds goes on a card.',
    art: <svg viewBox="0 0 120 48"><rect {...S} x="8" y="8" width="64" height="32" rx="7" /><path {...S} d="M18 18h30M18 26h44M18 33h20" opacity=".55" /><rect {...S} className="f-card" x="80" y="14" width="32" height="26" rx="7" /></svg> },
  { id: 'guidance', kind: 'Interactive guidance', big: true, title: 'Shows you the way.',
    copy: 'Guided tasks walk through a flow step by step. Otto points, walks over or spotlights the target, and offers help when you look stuck. He asks first when it is only a suggestion.',
    art: <svg viewBox="0 0 220 48"><circle {...S} cx="24" cy="24" r="8" /><circle {...S} cx="110" cy="24" r="8" opacity=".5" /><circle className="f-spot" cx="196" cy="24" r="14" fill="currentColor" opacity=".18" /><circle {...S} cx="196" cy="24" r="8" /><path {...S} strokeDasharray="2 7" d="M36 24h62M122 24h62" /></svg> },
  { id: 'share', kind: 'Screen and camera', title: 'Looks only if you let him.',
    copy: 'Asked first, every time, and shown while it runs. Sharing this tab paints private regions over before anything is sent.',
    art: <svg viewBox="0 0 120 48"><rect {...S} x="12" y="6" width="96" height="30" rx="6" /><path {...S} d="M48 42h24" /><rect fill="currentColor" opacity=".55" x="22" y="14" width="40" height="8" rx="3" /><rect fill="currentColor" opacity=".25" x="22" y="26" width="30" height="5" rx="2" /></svg> },
  { id: 'hand', kind: 'Hand gestures', title: 'Swipe to navigate.',
    copy: 'Point at the webcam and swipe to step between views. Tracking runs in your browser (MediaPipe) and nothing is stored.',
    art: <svg viewBox="0 0 120 48"><path {...S} d="M24 24h72M84 14l12 10-12 10" className="f-swipe" /><circle cx="24" cy="24" r="5" fill="currentColor" /></svg> },
  { id: 'memory', kind: 'Memory', big: true, title: 'Remembers only if you say yes.',
    copy: 'Memory is off until you switch it on, and Otto saves something only after you confirm the exact note. Forget one item, or everything, whenever you like.',
    art: <svg viewBox="0 0 220 48"><rect {...S} x="8" y="6" width="60" height="36" rx="8" /><path {...S} d="M20 19h36M20 29h22" opacity=".6" /><path {...S} d="M80 24h22M94 18l8 6-8 6" /><rect {...S} x="112" y="12" width="44" height="24" rx="7" /><path {...S} d="M122 24l6 6 12-12" /><path {...S} d="M176 14l24 20M200 14l-24 20" opacity=".45" /></svg> },
  { id: 'tasks', kind: 'Task engine', title: 'Works in the background.',
    copy: 'Long jobs run beside the conversation. You can cancel one, finished work is verified, and anything that needs your approval waits for it.',
    art: <svg viewBox="0 0 120 48"><rect {...S} x="8" y="10" width="104" height="8" rx="4" /><rect className="f-fill" fill="currentColor" x="8" y="10" width="64" height="8" rx="4" /><rect {...S} x="8" y="30" width="104" height="8" rx="4" opacity=".5" /><rect fill="currentColor" opacity=".5" x="8" y="30" width="30" height="8" rx="4" /></svg> },
  { id: 'research', kind: 'Project research', title: 'Checks the docs for you.',
    copy: 'Ask about the kit’s architecture or roadmap and Otto searches the repo’s own reviewed docs, then names the document he used.',
    art: <svg viewBox="0 0 120 48"><path {...S} d="M20 8h34l10 10v24H20zM54 8v10h10" /><path {...S} d="M30 28h24M30 35h16" opacity=".55" /><circle {...S} cx="88" cy="26" r="9" /><path {...S} d="M95 33l10 9" /></svg> },
  { id: 'extensions', kind: 'Extensions', title: 'Add skills and tools.',
    copy: 'Skills, plugins and MCP tools load only if you allow-list them, and only read-only tools can run.',
    art: <svg viewBox="0 0 120 48"><rect {...S} x="12" y="12" width="26" height="24" rx="6" /><rect {...S} x="47" y="12" width="26" height="24" rx="6" opacity=".6" /><rect {...S} strokeDasharray="3 5" x="82" y="12" width="26" height="24" rx="6" opacity=".6" /><path {...S} d="M95 19v10M90 24h10" /></svg> },
  { id: 'movement', kind: 'Movement and sleep', title: 'Walks, gestures, dozes.',
    copy: 'He walks along the page, waves, nods and points. Leave him alone and he looks about, then falls asleep.',
    art: <svg viewBox="0 0 120 48"><path {...S} d="M10 40h100" opacity=".4" /><rect className="f-walk" {...S} x="20" y="14" width="22" height="22" rx="9" /><text x="78" y="22" fill="currentColor" fontSize="12" fontWeight="600">z</text><text x="90" y="14" fill="currentColor" fontSize="9" opacity=".7">z</text></svg> },
  { id: 'themes', kind: 'Themes', title: 'Four looks.',
    copy: 'Default, midnight, cyber and minimal change his colours, glow and personality, live and per instance.',
    art: <svg viewBox="0 0 120 48">{[['#b5a1ff', 8], ['#4a5ad8', 36], ['#34e0c4', 64], ['#e9e9f2', 92]].map(([c, x]) => <circle key={c} cx={Number(x) + 14} cy="24" r="12" fill={String(c)} opacity=".9" />)}</svg> },
  { id: 'ar', kind: 'Android AR', title: 'Otto in your room.',
    copy: 'First slice: on a compatible Android phone, place Otto on a surface or in front of you with WebXR. iPhones keep the 2D Otto.',
    art: <svg viewBox="0 0 120 48"><path {...S} d="M14 34l46-10 46 10-46 10z" opacity=".55" /><circle className="f-ping" {...S} cx="60" cy="28" r="8" /><rect {...S} x="50" y="6" width="20" height="16" rx="7" /></svg> },
  { id: 'mascot', kind: 'Drop-in', wide: true, title: 'One element, any page.',
    copy: 'The <otto-mascot> element puts the robot, his movement, gestures, sound and awareness on any site, no React needed. A small React wrapper and a useOtto hook are included. The Gemini voice panel stays with this repo’s server.',
    art: <svg viewBox="0 0 220 48"><path {...S} d="M30 12L10 24l20 12M190 12l20 12-20 12" /><rect {...S} x="86" y="8" width="48" height="32" rx="12" /><circle cx="102" cy="24" r="4" fill="currentColor" /><circle cx="118" cy="24" r="4" fill="currentColor" /></svg> },
]

export default function Features() {
  return (
    <Chapter id="features" className="site-chapter--features" eyebrow="What Otto can do" heading={['More than', 'a talking head.']} label="the features" spot="left">
      <p>Everything below ships in the kit today.</p>
      <ul className="f-grid" role="list">
        {CARDS.map(card => (
          <li key={card.id} className={['f-item', card.big && 'f-item--big', card.wide && 'f-item--wide'].filter(Boolean).join(' ')} data-reveal>
            <article className="f-card-box">
              <div className="f-art" aria-hidden="true">{card.art}</div>
              <p className="f-kind">{card.kind}<span className="f-tag">Shipped</span></p>
              <h3 className="f-title">{card.title}</h3>
              <p className="f-copy">{card.copy}</p>
            </article>
          </li>
        ))}
      </ul>
    </Chapter>
  )
}
