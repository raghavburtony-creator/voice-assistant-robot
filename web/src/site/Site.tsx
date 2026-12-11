// Otto's showcase site. The real kit runs here: <Otto> is the robot that walks down the page as you scroll, and his
// panel is the live chat. The site only tells his stage where to walk and reports its sections, so Otto can take a
// visitor to one (runtime destinations, D-23) or point at it (show_target).

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import {
  Otto, createGestureChannel, createOttoEvents, createOttoGuide, createOttoStage, defineOttoConfig, publishContext,
  DESTINATIONS_CONTEXT_KEY, DESTINATIONS_CONTEXT_FIELD, type AssistantAction, type OttoEvent, type PanelControls, type Reaction, type ThemeName,
} from '../otto'
import { NO_PROPS, type PropSet } from '../otto/robot/robot'
import { apiBase, ASSISTANT_NAME, SHORTCUT_KEY } from '../otto.config'
import { SECTIONS, findSection } from './sections'
import { startScroll, scrollToSection } from './scroll'
import { disposeSound, playKit, playSite, savedSoundOn, setFootsteps, setSoundOn, step } from './siteSound'
import Preloader from './Preloader'
import Hero from './Hero'
import Talk from './Talk'
import Faces from './Faces'
import Features from './Features'
import Play from './Play'
import { PLAY_START, observe } from './play'
import Privacy from './Privacy'
import Customize from './Customize'
import HowItWorks from './HowItWorks'
import Footer from './Footer'

// What the walking Otto steps clear of, so he never stands over the words or the chat.
const AVOID = ['.site-chat', '.site-display', '.site-hero__ctas', '.site-promises', '.f-grid', '.site-lede', '.moodmap', '.wardrobe', '.faces__row', '.play__cards', '.play__said',
  '.site-hero__facts', '.how-flow', '.site-end']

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
  const [worn, setWorn] = useState<PropSet>(NO_PROPS) // what the wardrobe has put on Otto
  const [play, setPlay] = useState(PLAY_START) // what he has felt, for the play chapter
  // His own judgement of every event, touches included (the existing onReaction hook); the play chapter reads the touch ones.
  const onReaction = useCallback((event: OttoEvent, reaction: Reaction) => setPlay(state => observe(state, event, reaction)), [])

  // Smooth scroll and reveals start once the preloader has gone, so nothing animates behind it.
  useEffect(() => { if (loaded && root.current) return startScroll(root.current) }, [loaded])
  useEffect(() => () => disposeSound(), [])

  // Is the voice server there? If not, the Talk section plays a recorded session instead. "Try again" reruns this.
  const check = useRef<AbortController | null>(null)
  const checkServer = useCallback(() => {
    check.current?.abort()
    const ctrl = new AbortController()
    check.current = ctrl
    setServer('checking')
    fetch(`${apiBase()}/api/v1/health`, { signal: ctrl.signal })
      .then(res => { if (!ctrl.signal.aborted) setServer(res.ok ? 'online' : 'offline') })
      .catch(() => { if (!ctrl.signal.aborted) setServer('offline') })
  }, [])
  useEffect(() => { checkServer(); return () => check.current?.abort() }, [checkServer])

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
  // Offline, the primary action shows the recorded session instead of opening a panel that can't connect.
  const offline = server === 'offline'
  const primary = offline ? () => scrollToSection('talk') : talk

  // The narrow-screen menu: closes on Escape (focus back to its button), on a choice, and on a click outside.
  const [menu, setMenu] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const menuPanel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!menu) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); menuButton.current?.focus() } }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!menuPanel.current?.contains(target) && !menuButton.current?.contains(target)) setMenu(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown) }
  }, [menu])
  const go = (id: string) => (event: MouseEvent) => { event.preventDefault(); setMenu(false); scrollToSection(id) }
  const links = SECTIONS.slice(1).map(({ id, label, nav }) => <a key={id} href={`#${id}`} onClick={go(id)}>{nav ?? label}</a>)

  return <>
    <Preloader onDone={() => setLoaded(true)} />
    <div ref={root} className="site" data-loaded={loaded || undefined}>
      <a className="site-skip" href="#talk">Skip to the chat</a>
      <header className="site-nav">
        <a className="site-nav__brand" href="#hero" onClick={event => { event.preventDefault(); scrollToSection('hero') }}>
          <span className="site-nav__mark" aria-hidden="true" />Otto
        </a>
        <nav aria-label="Sections" className="site-nav__links">{links}</nav>
        <div className="site-nav__actions">
          <button type="button" className="site-chip" aria-pressed={sound} onClick={toggleSound}
            title={soundHint && !sound ? 'You had sound on last time' : undefined}>
            Sound {sound ? 'on' : 'off'}
          </button>
          {/* Always rendered so turning sound on doesn't shift the nav; hidden from everyone until then. */}
          <button type="button" className="site-chip site-nav__steps" aria-pressed={steps} onClick={toggleSteps}
            disabled={!sound} aria-hidden={!sound || undefined} data-off={!sound || undefined}>Footsteps</button>
          <button type="button" className="site-btn site-btn--primary" onClick={primary}>{offline ? 'Watch the demo' : 'Talk to Otto'}</button>
          <button ref={menuButton} type="button" className="site-chip site-nav__menu" aria-expanded={menu} aria-controls="site-menu"
            onClick={() => setMenu(open => !open)}>Menu</button>
        </div>
        <nav ref={menuPanel} id="site-menu" className="site-nav__panel" aria-label="Sections menu" hidden={!menu}>{links}</nav>
      </header>
      <main>
        <Hero server={server} onTalk={talk} />
        <Talk server={server} onTalk={talk} onRetry={checkServer} />
        <Features />
        <HowItWorks />
        <Faces worn={worn} onWorn={setWorn} />
        <Play state={play} />
        <Privacy />
        <Customize theme={theme} onTheme={setTheme} />
      </main>
      <Footer onInstall={() => scrollToSection('make')} />
    </div>
    <Otto page="home" onAction={onAction} config={config} stage={stage} gestures={gestures} guide={guide} events={events}
      panelControls={panel} worn={worn} onReaction={onReaction} />
  </>
}
