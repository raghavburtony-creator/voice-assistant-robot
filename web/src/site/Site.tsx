// Otto's showcase site. The real kit runs here: <Otto> is the robot that walks down the page as you scroll, and his
// panel is the live chat. The site only tells his stage where to walk and reports its sections, so Otto can take a
// visitor to one (runtime destinations, D-23) or point at it (show_target).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Otto, createGestureChannel, createOttoEvents, createOttoGuide, createOttoStage, defineOttoConfig, publishContext,
  DESTINATIONS_CONTEXT_KEY, DESTINATIONS_CONTEXT_FIELD, type AssistantAction, type PanelControls, type ThemeName,
} from '../otto'
import { apiBase, ASSISTANT_NAME, SHORTCUT_KEY } from '../otto.config'
import { SECTIONS, findSection } from './sections'
import { startScroll, scrollToSection } from './scroll'
import { disposeSound, playKit, playSite, savedSoundOn, setFootsteps, setSoundOn, step } from './siteSound'
import Preloader from './Preloader'
import Hero from './Hero'
import Talk from './Talk'
import Faces from './Faces'
import Features from './Features'
import Privacy from './Privacy'
import Customize from './Customize'

// What the walking Otto steps clear of, so he never stands over the words or the chat.
const AVOID = ['.site-chat', '.site-display', '.site-hero__ctas', '.site-promises', '.f-grid', '.site-lede', '.moodmap', '.faces__row']

export type ServerState = 'checking' | 'online' | 'offline'

export default function Site() {
  const [theme, setTheme] = useState<ThemeName>('default')
  const config = useMemo(() => defineOttoConfig({ name: ASSISTANT_NAME, theme, hotkey: SHORTCUT_KEY, movement: { avoid: AVOID } }), [theme])
  const stage = useMemo(() => createOttoStage(config), []) // eslint-disable-line react-hooks/exhaustive-deps
  const gestures = useMemo(createGestureChannel, [])
  const guide = useMemo(createOttoGuide, [])
  const events = useMemo(createOttoEvents, [])
  const panel = useRef<PanelControls | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const [server, setServer] = useState<ServerState>('checking')
  const [sound, setSound] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // Smooth scroll and reveals start once the preloader has gone, so nothing animates behind it.
  useEffect(() => { if (loaded && root.current) return startScroll(root.current) }, [loaded])
  useEffect(() => () => disposeSound(), [])

  // Is the voice server there? If not, the Talk section plays a recorded session instead.
  useEffect(() => {
    const ctrl = new AbortController()
    fetch(`${apiBase()}/api/v1/health`, { signal: ctrl.signal })
      .then(res => setServer(res.ok ? 'online' : 'offline'))
      .catch(() => { if (!ctrl.signal.aborted) setServer('offline') })
    return () => ctrl.abort()
  }, [])

  // The sections, as places Otto may take the visitor.
  useEffect(() => {
    publishContext(DESTINATIONS_CONTEXT_KEY, { [DESTINATIONS_CONTEXT_FIELD]: SECTIONS.map(({ id, label }) => ({ id, label })) })
    return () => publishContext(DESTINATIONS_CONTEXT_KEY, null)
  }, [])

  // As a section crosses the middle of the screen, Otto walks to its spot and greets it with a gesture.
  useEffect(() => {
    let current = ''
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.target.id === current) continue
        current = entry.target.id
        const section = findSection(current)
        const spot = entry.target.querySelector('.site-spot')
        if (spot) void stage.moveToElement(spot, { follow: true })
        if (section?.gesture) gestures.play(section.gesture)
        playSite('chapter')
      }
    }, { rootMargin: '-45% 0px -45% 0px' })
    SECTIONS.forEach(({ id }) => { const el = document.getElementById(id); if (el) observer.observe(el) })
    return () => observer.disconnect()
  }, [stage, gestures])

  // Footsteps while he walks (their own toggle, off by default): a quiet tick at walking pace, departure to arrival.
  useEffect(() => {
    let timer = 0
    const off = stage.onEvent(event => {
      if (event.type === 'depart') { window.clearInterval(timer); step(); timer = window.setInterval(step, 300) }
      else if (event.type === 'arrive' || event.type === 'cancel') window.clearInterval(timer)
    })
    return () => { off(); window.clearInterval(timer) }
  }, [stage])

  const onAction = useCallback((action: AssistantAction) => {
    // Already checked against the destinations above (toAssistantAction); the kit shows guide and task actions itself.
    if (action.action === 'navigate' && findSection(action.page)) scrollToSection(action.page)
  }, [])

  const talk = useCallback(() => { playKit('chirpConnect'); panel.current?.open() }, [])
  const toggleSound = () => { const next = !sound; setSoundOn(next); setSound(next); if (next) playSite('boot') }
  const [steps, setSteps] = useState(false)
  const toggleSteps = () => { setFootsteps(!steps); setSteps(!steps) }
  // A visitor who turned sound on last time sees a hint; sound still needs their click (D-11).
  const [soundHint] = useState(savedSoundOn)

  return <>
    <Preloader onDone={() => setLoaded(true)} />
    <div ref={root} className="site" data-loaded={loaded || undefined}>
      <a className="site-skip" href="#talk">Skip to the chat</a>
      <header className="site-nav">
        <a className="site-nav__brand" href="#hero" onClick={event => { event.preventDefault(); scrollToSection('hero') }}>
          <span className="site-nav__mark" aria-hidden="true" />Otto
        </a>
        <nav aria-label="Sections">
          {SECTIONS.slice(1).map(({ id, label }) => (
            <a key={id} href={`#${id}`} onClick={event => { event.preventDefault(); scrollToSection(id) }}>{label}</a>
          ))}
        </nav>
        <div className="site-nav__actions">
          <button type="button" className="site-chip" aria-pressed={sound} onClick={toggleSound}
            title={soundHint && !sound ? 'You had sound on last time' : undefined}>
            Sound {sound ? 'on' : 'off'}
          </button>
          {sound && <button type="button" className="site-chip" aria-pressed={steps} onClick={toggleSteps}>Footsteps</button>}
          <button type="button" className="site-btn site-btn--primary" onClick={talk}>Talk to Otto</button>
        </div>
      </header>
      <main>
        <Hero onTalk={talk} />
        <Talk server={server} onTalk={talk} />
        <Faces />
        <Features />
        <Privacy />
        <Customize theme={theme} onTheme={setTheme} />
      </main>
      <footer className="site-footer">
        <p>Otto voice kit. Otto is a vendored Originkit Clay Robot, drawn with WebGL 2.</p>
        <p><a href="https://github.com/raghavburtony-creator/voice-assistant-robot">Source on GitHub</a></p>
      </footer>
    </div>
    <Otto page="home" onAction={onAction} config={config} stage={stage} gestures={gestures} guide={guide} events={events}
      panelControls={panel} />
  </>
}
