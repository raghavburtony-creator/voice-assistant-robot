// "Make it yours": the install step, a live customiser and the snippet it writes. Everything shown is built from state
// by snippet.ts and rendered as text (never innerHTML).
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { THEME_NAMES, type ThemeName } from '../otto'
import Chapter from './Chapter'
import Showcase from './Showcase'
import { playSite } from './siteSound'
import { buildSnippet, cleanHotkey, DEFAULT_HOTKEY, PLACEMENTS, themeSound, type Placement } from './snippet'
import './customize.css'

const TABS = ['html', 'react'] as const
type Tab = (typeof TABS)[number]
const LABEL: Record<Tab, string> = { html: 'HTML', react: 'React' }

export default function Customize({ theme, onTheme }: { theme: ThemeName; onTheme: (theme: ThemeName) => void }) {
  const [sound, setSound] = useState(true)
  const [placement, setPlacement] = useState<Placement>('dock')
  const [hotkey, setHotkey] = useState(DEFAULT_HOTKEY)
  const [tab, setTab] = useState<Tab>('html')
  const [status, setStatus] = useState('')
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ html: null, react: null })
  const id = useId()

  const soundOn = sound
  const snippet = buildSnippet({ theme, sound: soundOn, placement, hotkey }, tab)
  const tick = () => playSite('tick')

  const pickTheme = (t: ThemeName) => { tick(); onTheme(t); setSound(themeSound(t)) }
  const onHotkey = (raw: string) => {
    const v = cleanHotkey(raw.slice(-1)) // the newest character wins; anything but A-Z / 0-9 is ignored
    if (v) setHotkey(v)
  }
  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab)
    const next = e.key === 'ArrowRight' ? TABS[(i + 1) % 2] : e.key === 'ArrowLeft' ? TABS[(i + 1) % 2] : e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[1] : null
    if (!next) return
    e.preventDefault()
    setTab(next); setStatus('')
    tabs.current[next]?.focus()
  }
  const copy = async () => {
    tick()
    try { await navigator.clipboard.writeText(snippet); setStatus('Copied') }
    catch { setStatus('Select the code and copy it') }
  }

  const visual = (
    <div className="make">
      <div className="make__stage">
        <Showcase expression="happy" theme={theme} className="make__otto" />
        <p className="make__theme" aria-hidden="true">{theme}</p>
      </div>

      <div className="make__panel">
        <div className="make__controls">
          <div className="make__row" role="group" aria-label="Theme">
            <span className="make__label" aria-hidden="true">Theme</span>
            <div className="make__chips">
              {THEME_NAMES.map(t => (
                <button key={t} type="button" className="site-chip" data-theme={t} aria-pressed={t === theme} onClick={() => pickTheme(t)}>{t}</button>
              ))}
            </div>
          </div>
          <div className="make__row" role="group" aria-label="Sound">
            <span className="make__label" aria-hidden="true">Sound</span>
            <div className="make__chips">
              {[true, false].map(on => (
                <button key={String(on)} type="button" className="site-chip" data-option="sound" aria-pressed={sound === on}
                  onClick={() => { tick(); setSound(on) }}>{on ? 'On' : 'Off'}</button>
              ))}
            </div>
          </div>
          <div className="make__row" role="group" aria-label="Placement">
            <span className="make__label" aria-hidden="true">Placement</span>
            <div className="make__chips">
              {PLACEMENTS.map(p => (
                <button key={p} type="button" className="site-chip" data-placement={p} aria-pressed={placement === p}
                  onClick={() => { tick(); setPlacement(p) }}>{p}</button>
              ))}
            </div>
          </div>
          <div className="make__row" role="group" aria-label="Hotkey">
            <label className="make__label" htmlFor={`${id}-key`}>Hotkey</label>
            <div className="make__chips">
              <input id={`${id}-key`} className="make__key" type="text" inputMode="text" maxLength={1} autoComplete="off" spellCheck={false}
                value={hotkey} onChange={e => onHotkey(e.target.value)} onFocus={e => e.target.select()} aria-describedby={`${id}-keyhint`} />
              <span id={`${id}-keyhint`} className="make__hint">A to Z or 0 to 9</span>
            </div>
          </div>
        </div>

        <div className="make__code">
          <ol className="make__install">
            <li>Copy <code>web/src/otto/</code>, <code>web/src/otto.config.ts</code> and <code>web/public/otto/</code> into your project.</li>
            <li>For plain HTML, build the element with <code>cd web &amp;&amp; npm run build:lib</code> and load <code>otto-mascot.js</code> as a module.</li>
          </ol>
          <div className="make__bar">
            <div role="tablist" aria-label="Snippet language" onKeyDown={onTabKey} className="make__tabs">
              {TABS.map(t => (
                <button key={t} type="button" role="tab" id={`${id}-tab-${t}`} aria-selected={tab === t} aria-controls={`${id}-panel`}
                  tabIndex={tab === t ? 0 : -1} className="make__tab" ref={el => { tabs.current[t] = el }}
                  onClick={() => { tick(); setTab(t); setStatus('') }}>{LABEL[t]}</button>
              ))}
            </div>
            <button type="button" className="site-btn site-btn--ghost make__copy" onClick={copy}>Copy</button>
          </div>
          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} className="make__panelcode">
            {tab === 'html' && <pre className="make__pre"><code>{'<script type="module" src="/otto-mascot.js"></script>'}</code></pre>}
            {tab === 'react' && <pre className="make__pre"><code>{"import { OttoMascot } from 'otto-mascot/react'"}</code></pre>}
            <pre className="make__pre make__pre--main"><code data-snippet>{snippet}</code></pre>
          </div>
          <p className="make__status" role="status" aria-live="polite">{status}</p>
        </div>
      </div>
    </div>
  )

  return <Chapter id="make" eyebrow="Make it yours" heading={['Your app.', 'Your Otto.']} label="the customiser" spot="center" visual={visual} />
}
