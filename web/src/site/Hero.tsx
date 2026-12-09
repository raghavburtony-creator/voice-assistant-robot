import { useMemo } from 'react'
import { createGestureChannel } from '../otto'
import Showcase from './Showcase'
import { playKit } from './siteSound'

export default function Hero({ onTalk }: { onTalk: () => void }) {
  const gestures = useMemo(createGestureChannel, [])
  const wave = () => { gestures.play('welcomeWave'); playKit('chirpConnect') }
  return (
    <section id="hero" tabIndex={-1} className="site-hero" data-otto-target="hero" data-otto-label="the top of the page" aria-labelledby="hero-title">
      <div className="site-hero__text">
        <p className="site-eyebrow" data-reveal>A robot voice guide for your web app</p>
        <h1 id="hero-title" className="site-display site-display--hero" data-split>
          <span className="site-display__line">Meet Otto.</span>
          <span className="site-display__line"><em>He talks back.</em></span>
        </h1>
        <p className="site-lede" data-reveal>Otto listens, answers out loud and acts on your page: he opens pages, runs your app's
          commands and points at what you're looking for. Every action is checked first.</p>
        <div className="site-hero__ctas" data-reveal>
          <button type="button" className="site-btn site-btn--primary site-btn--lg" onClick={onTalk}>Talk to Otto</button>
          <a className="site-btn site-btn--ghost site-btn--lg" href="#make">Add him to your app</a>
        </div>
      </div>
      <Showcase className="site-hero__otto" expression="happy" gestures={gestures} onActivate={wave} />
      <p className="site-scroll-cue" aria-hidden="true"><span />Scroll, and he'll come along</p>
      <span className="site-spot" data-spot="right" aria-hidden="true" />
    </section>
  )
}
