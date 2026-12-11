// The live chat's chapter. Talk opens Otto's own panel (the real conversation, by voice or text). When the server isn't
// there, a recorded session plays here instead, in the panel's bubbles, clearly labelled.

import { useEffect, useRef, useState } from 'react'
import { SHORTCUT_KEY } from '../otto.config'
import Chapter from './Chapter'
import type { ServerState } from './Site'
import replay from './replay.json'
import { reducedMotion } from './scroll'
import { playSite } from './siteSound'

type Line = { role: 'user' | 'assistant'; text: string; face?: string }
const STEP_MS = 2600
// Ideas to say out loud once the panel is open. There is no API to prefill the panel, so a chip only opens it.
const PROMPTS = ['What can you do?', 'Show me your faces', 'Take me to privacy']
const HINT = SHORTCUT_KEY ? `or press Alt+${SHORTCUT_KEY.toUpperCase()}` : null

type Props = { server: ServerState; onTalk: () => void; onRetry: () => void }

export default function Talk({ server, onTalk, onRetry }: Props) {
  return (
    <Chapter id="talk" eyebrow="Talk to Otto" heading={['Say it, or type it.', 'He answers out loud.']} label="the chat"
      spot="left" visual={<ChatWindow server={server} onTalk={onTalk} onRetry={onRetry} />}>
      <p>Push to talk, keep the mic open, or just type. Otto speaks with Gemini Live, his mouth moves with his voice, and
        everything he says is written in the panel too.</p>
      <p>Ask him to take you somewhere on this page, or to show you his faces.</p>
    </Chapter>
  )
}

function ChatWindow({ server, onTalk, onRetry }: Props) {
  if (server === 'online') return (
    <div className="site-chat">
      <p className="site-chat__badge site-chat__badge--live">Live · the voice server is online</p>
      <ol className="voice-assistant__log site-chat__log site-chat__log--short">
        <li className="voice-assistant__line voice-assistant__line--assistant">Hi, I'm Otto. Press Talk and ask me anything about this page.</li>
        <li className="voice-assistant__line voice-assistant__line--assistant">I can take you to a section, point at things, and change my face.</li>
      </ol>
      <div className="site-chat__prompts">
        <p className="site-muted">Try asking</p>
        <ul>
          {PROMPTS.map(prompt => (
            <li key={prompt}><button type="button" className="site-chip" onClick={() => { playSite('tick'); onTalk() }}>{prompt}</button></li>
          ))}
        </ul>
      </div>
      <div className="site-chat__composer">
        <button type="button" className="site-btn site-btn--primary site-btn--lg" onClick={onTalk}>Talk to Otto</button>
        {HINT && <span className="site-muted">{HINT}</span>}
      </div>
    </div>
  )
  if (server === 'checking') return (
    <div className="site-chat" aria-busy="true">
      <div className="site-chat__log">
        <div className="site-skeleton site-skeleton--bubble" />
        <div className="site-skeleton site-skeleton--bubble site-skeleton--mine" />
        <div className="site-skeleton site-skeleton--bubble" />
      </div>
      <span className="site-sr">Connecting to Otto</span>
    </div>
  )
  return <Replay onRetry={onRetry} />
}

function Replay({ onRetry }: { onRetry: () => void }) {
  const lines = replay.lines as Line[]
  const all = lines.length
  const [shown, setShown] = useState(reducedMotion() ? all : 1)
  const box = useRef<HTMLDivElement>(null)
  // Plays once it's on screen, a line every few seconds.
  useEffect(() => {
    if (shown >= all) return
    const el = box.current
    if (!el) return
    let timer = 0
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer)
      if (entry.isIntersecting) timer = window.setInterval(() => setShown(n => Math.min(all, n + 1)), STEP_MS)
    })
    observer.observe(el)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, [all, shown >= all]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = shown < all ? lines[shown] : null
  const restart = () => { playSite('tick'); setShown(reducedMotion() ? all : 1) }
  const showAll = () => { playSite('tick'); setShown(all) }
  return (
    <div ref={box} className="site-chat" data-replay="">
      <p className="site-chat__badge">Illustrative session · live chat is offline</p>
      <ol className="voice-assistant__log site-chat__log" aria-live="polite">
        {lines.slice(0, shown).map((line, i) => (
          <li key={i} className={`voice-assistant__line voice-assistant__line--${line.role}`}>{line.text}</li>
        ))}
        {next?.role === 'assistant' && <li className="voice-assistant__line voice-assistant__line--assistant site-typing" aria-hidden="true"><span /><span /><span /></li>}
      </ol>
      <div className="site-chat__composer">
        <button type="button" className="site-chip" onClick={restart}>Replay</button>
        <button type="button" className="site-chip" onClick={showAll} disabled={shown >= all}>Show all</button>
        <button type="button" className="site-btn site-btn--ghost site-chat__retry" onClick={() => { playSite('tick'); onRetry() }}>Try the live chat again</button>
      </div>
    </div>
  )
}
