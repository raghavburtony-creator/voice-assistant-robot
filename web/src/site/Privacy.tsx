import Chapter from './Chapter'
import './privacy.css'

const PROMISES = [
  ['Your key stays on the server', 'The Gemini key never reaches the browser. The page talks to your server, which holds it.'],
  ['Asks before the mic', 'Otto asks once whether to use the microphone, and you can type instead. "Hey Otto" is off until you turn it on.'],
  ['Remembers only with a yes', 'Nothing is saved unless you confirm it, and you can see and forget what he keeps.'],
  ['Private fields stay private', 'Passwords, payment fields, anything you type and anything marked private are never read.'],
] as const

// What Otto's page snapshot sees (D-17): labels yes, typed values and private fields no. Decorative; the promises say it in text.
const ROWS = [
  ['Heading', 'Checkout', true],
  ['Button', 'Pay now', true],
  ['Card number', '•••• •••• •••• ••••', false],
  ['Password', '••••••••', false],
  ['Notes (private)', '••••••••••••', false],
] as const

const Eye = () => <svg viewBox="0 0 16 16"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="8" r="2" fill="currentColor" /></svg>
const Lock = () => <svg viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>

function SnapshotMock() {
  return (
    <figure className="pv-mock" aria-hidden="true">
      <div className="pv-bar"><span /><span /><span /><em>What Otto reads</em></div>
      <ul className="pv-rows">
        {ROWS.map(([field, value, seen]) => (
          <li key={field} className={seen ? 'pv-row pv-row--seen' : 'pv-row pv-row--hidden'}>
            <span className="pv-field">{field}</span>
            <span className="pv-value">{value}</span>
            <span className="pv-mark">{seen ? <><Eye />read</> : <><Lock />not read</>}</span>
          </li>
        ))}
      </ul>
      <div className="pv-key"><Lock /><span>Gemini key: on your server</span></div>
    </figure>
  )
}

export default function Privacy() {
  return (
    <Chapter id="privacy" eyebrow="Private by design" heading={['Helpful,', 'not nosy.']} label="the privacy section" spot="left" visual={<SnapshotMock />}>
      <ul className="site-promises">
        {PROMISES.map(([title, body]) => <li key={title} data-reveal><strong>{title}</strong><span>{body}</span></li>)}
      </ul>
    </Chapter>
  )
}
