// The live chat's chapter. Talk opens Otto's own panel (the real conversation, by voice or text). When the server isn't
// there, a recorded session plays here instead, in the panel's bubbles, clearly labelled.

import { useEffect, useRef, useState } from 'react'
import Chapter from './Chapter'
import type { ServerState } from './Site'
import replay from './replay.json'
import { reducedMotion } from './scroll'

type Line = { role: 'user' | 'assistant'; text: string; face?: string }
const STEP_MS = 2600

export default function Talk({ server, onTalk }: { server: ServerState; onTalk: () => void }) {
  return (
    <Chapter id="talk" eyebrow="Talk to Otto" heading={['Say it, or type it.', 'He answers out loud.']} label="the chat"
      spot="left" visual={<ChatWindow server={server} onTalk={onTalk} />}>
      <p>Push to talk, keep the mic open, or just type. Otto speaks with Gemini Live, his mouth moves with his voice, and
        everything he says is written in the panel too.</p>
      <p>Ask him to take you somewhere on this page, or to show you his faces.</p>
    </Chapter>
  )
}

function ChatWindow({ server, onTalk }: { server: ServerState; onTalk: () => void }) {
  if (server === 'online') return (
    <div className="site-chat">
      <ol className="voice-assistant__log site-chat__log">
        <li className="voice-assistant__line voice-assistant__line--assistant">Hi, I'm Otto. Press Talk and ask me anything about this page.</li>
      </ol>
      <div className="site-chat__composer">
        <button type="button" className="site-btn site-btn--primary site-btn--lg" onClick={onTalk}>Talk to Otto</button>
        <span className="site-muted">or press Alt+O</span>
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
  return <Replay onRetry={() => window.location.reload()} />
}

function Replay({ onRetry }: { onRetry: () => void }) {
  const lines = replay.lines as Line[]
  const [shown, setShown] = useState(reducedMotion() ? lines.length : 1)
  const box = useRef<HTMLDivElement>(null)
  // Plays once it's on screen, a line every few seconds.
  useEffect(() => {
    if (shown >= lines.length) return
    const el = box.current
    if (!el) return
    let timer = 0
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer)
      if (entry.isIntersecting) timer = window.setInterval(() => setShown(n => Math.min(lines.length, n + 1)), STEP_MS)
    })
    observer.observe(el)
    return () => { observer.disconnect(); window.clearInterval(timer) }
  }, [lines.length, shown >= lines.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = shown < lines.length ? lines[shown] : null
  return (
    <div ref={box} className="site-chat" data-replay="">
      <p className="site-chat__badge">Illustrative session · live chat is offline</p>
      <ol className="voice-assistant__log site-chat__log" aria-live="polite">
        {lines.slice(0, shown).map((line, i) => (
          <li key={i} className={`voice-assistant__line voice-assistant__line--${line.role}`}>{line.text}</li>
        ))}
        {next?.role === 'assistant' && <li className="voice-assistant__line voice-assistant__line--assistant site-typing" aria-label="Otto is typing"><span /><span /><span /></li>}
      </ol>
      <div className="site-chat__composer">
        <button type="button" className="site-btn site-btn--ghost" onClick={onRetry}>Try the live chat again</button>
      </div>
    </div>
  )
}
