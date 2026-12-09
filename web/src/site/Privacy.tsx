import Chapter from './Chapter'

const PROMISES = [
  ['Your key stays on the server', 'The Gemini key never reaches the browser. The page talks to your server, which holds it.'],
  ['Asks before the mic', 'Otto asks once whether to use the microphone, and you can type instead. "Hey Otto" is off until you turn it on.'],
  ['Remembers only with a yes', 'Nothing is saved unless you confirm it, and you can see and forget what he keeps.'],
  ['Private fields stay private', 'Passwords, payment fields, anything you type and anything marked private are never read.'],
] as const

export default function Privacy() {
  return (
    <Chapter id="privacy" eyebrow="Private by design" heading={['Helpful,', 'not nosy.']} label="the privacy section" spot="right">
      <ul className="site-promises">
        {PROMISES.map(([title, body]) => <li key={title} data-reveal><strong>{title}</strong><span>{body}</span></li>)}
      </ul>
    </Chapter>
  )
}
