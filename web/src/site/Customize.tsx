// "Make it yours": the install steps, a live customiser and the snippet it writes. Everything shown is built from state
// by snippet.ts and rendered as text (never innerHTML).
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { THEME_NAMES, type ThemeName } from '../otto'
import Chapter from './Chapter'
import Showcase from './Showcase'
import { playSite } from './siteSound'
import { BUILD_CMD, buildSnippet, cleanHotkey, DEFAULT_HOTKEY, KIT_PATHS, PLACEMENTS, setupLine, themeSound, type Placement } from './snippet'
import './customize.css'

const TABS = ['html', 'react'] as const
type Tab = (typeof TABS)[number]
const LABEL: Record<Tab, string> = { html: 'HTML', react: 'React' }

/** One code block with its own Copy button; the button's name says what it copies. */
function Block({ text, name, main, onCopy }: { text: string; name: string; main?: boolean; onCopy: (text: string) => void }) {
  return (
    <div className="make__block">
      <pre className={main ? 'make__pre make__pre--main' : 'make__pre'}>{main ? <code data-snippet>{text}</code> : <code>{text}</code>}</pre>
      <button type="button" className="site-btn site-btn--ghost make__copy" aria-label={`Copy the ${name}`} onClick={() => onCopy(text)}>Copy</button>
    </div>
  )
}

export default function Customize({ theme, onTheme }: { theme: ThemeName; onTheme: (theme: ThemeName) => void }) {
  const [sound, setSound] = useState(true)
  const [placement, setPlacement] = useState<Placement>('dock')
  const [hotkey, setHotkey] = useState(DEFAULT_HOTKEY)
  const [tab, setTab] = useState<Tab>('html')
  const [status, setStatus] = useState('')
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ html: null, react: null })
  const id = useId()

  const snippet = buildSnippet({ theme, sound, placement, hotkey }, tab)
  const tick = () => playSite('tick')

  const pickTheme = (t: ThemeName) => { tick(); onTheme(t); setSound(themeSound(t)) }
  const onHotkey = (raw: string) => {
    const v = cleanHotkey(raw.slice(-1)) // the newest character wins; anything but A-Z / 0-9 is ignored
    if (v) setHotkey(v)
  }
  const pickTab = (t: Tab) => { setTab(t); setStatus('') }
  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab), n = TABS.length
    const next = e.key === 'ArrowRight' ? TABS[(i + 1) % n] : e.key === 'ArrowLeft' ? TABS[(i + n - 1) % n]
      : e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[n - 1] : null
    if (!next) return
    e.preventDefault()
    pickTab(next)
    tabs.current[next]?.focus()
  }
  const copy = async (text: string) => {
    tick()
    try { await navigator.clipboard.writeText(text); setStatus('Copied') }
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
          <div className="make__row">
            <span id={`${id}-sound`} className="make__label">Sound</span>
            <div className="make__chips">
              {/* The name stays exactly "Sound"; on or off comes from aria-checked, so the visible word is hidden from it. */}
              <button type="button" role="switch" aria-checked={sound} aria-labelledby={`${id}-sound`} className="make__switch"
                onClick={() => { tick(); setSound(s => !s) }}>
                <span className="make__track" aria-hidden="true"><span className="make__thumb" /></span>
                <span className="make__state" aria-hidden="true">{sound ? 'On' : 'Off'}</span>
              </button>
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
          <div className="make__bar">
            <h3 className="make__heading">Install</h3>
            <div role="tablist" aria-label="Snippet language" onKeyDown={onTabKey} className="make__tabs">
              {TABS.map(t => (
                <button key={t} type="button" role="tab" id={`${id}-tab-${t}`} aria-selected={tab === t} aria-controls={`${id}-panel`}
                  tabIndex={tab === t ? 0 : -1} className="make__tab" ref={el => { tabs.current[t] = el }}
                  onClick={() => { tick(); pickTab(t) }}>{LABEL[t]}</button>
              ))}
            </div>
          </div>
          <ol className="make__steps">
            <li className="make__step">
              <p className="make__steptitle">Copy the kit into your project</p>
              <ul className="make__paths">{KIT_PATHS.map(p => <li key={p}><code>{p}</code></li>)}</ul>
            </li>
          </ol>
          {/* Steps 2 and 3 follow the tab, so they are its panel. */}
          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} className="make__panelcode">
            <ol className="make__steps" start={2}>
              <li className="make__step">
                <p className="make__steptitle">{tab === 'html' ? 'Build the element and load it' : 'Import the React wrapper'}</p>
                {tab === 'html' && <Block text={BUILD_CMD} name="build command" onCopy={copy} />}
                <Block text={setupLine(tab)} name={tab === 'html' ? 'script tag' : 'import line'} onCopy={copy} />
              </li>
              <li className="make__step">
                <p className="make__steptitle">Add Otto where you want him</p>
                <Block text={snippet} name="snippet" main onCopy={copy} />
              </li>
            </ol>
          </div>
          <p className="make__status" role="status" aria-live="polite">{status}</p>
        </div>
      </div>
    </div>
  )

  return <Chapter id="make" eyebrow="Make it yours" heading={['Your app.', 'Your Otto.']} label="the customiser" spot="center" visual={visual} />
}
