// The closing call to action. Bottom padding keeps the walking Otto's dock off the links.
import { playSite } from './siteSound'
import './footer.css'

const REPO = 'https://github.com/raghavburtony-creator/voice-assistant-robot'

export default function Footer({ onInstall }: { onInstall: () => void }) {
  return (
    <footer className="site-end">
      <div className="site-end__cta">
        <h2 className="site-display site-end__title">Add Otto to your app.</h2>
        <div className="site-end__actions">
          <button type="button" className="site-btn site-btn--primary site-btn--lg" onClick={() => { playSite('tick'); onInstall() }}>Get the code</button>
          <a className="site-btn site-btn--ghost site-btn--lg" href={REPO} rel="noopener noreferrer">Source on GitHub</a>
        </div>
      </div>
      <div className="site-end__meta">
        <a href={`${REPO}#readme`} rel="noopener noreferrer">Docs</a>
        <p>Otto is a vendored Originkit Clay Robot, drawn with WebGL 2.</p>
      </div>
    </footer>
  )
}
