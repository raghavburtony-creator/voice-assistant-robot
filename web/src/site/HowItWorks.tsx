// How Otto acts (D-22): the model only proposes; two checks stand between it and your page. Claims follow README "How it works".
import Chapter from './Chapter'
import './howitworks.css'

const STEPS = [
  ['The model proposes', 'Gemini asks for a tool, such as opening a page. Nothing it says is turned into an action.', false],
  ['Your server checks it', 'tools.py checks every argument against allow-lists before anything is sent on.', true],
  ['The browser checks it again', 'toAssistantAction checks the action a second time, on the page.', true],
  ['Your app runs it', 'Your onAction handler does the work, in your own code.', false],
  ['Otto shows it', 'He walks, points or puts a card up, and the panel says it as text.', false],
] as const

const Tick = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>

export default function HowItWorks() {
  return (
    <Chapter id="how" eyebrow="How it works" heading={['He proposes.', 'You decide.']} label="how Otto works" spot="left"
      className="site-chapter--how" visual={
        <ol className="how-flow">
          {STEPS.map(([title, line, check], i) => (
            <li key={title} className={check ? 'how-step how-step--check' : 'how-step'}>
              <span className="how-step__dot" aria-hidden="true">{check ? <Tick /> : i + 1}</span>
              <div>
                {check && <span className="how-step__badge">Check</span>}
                <h3 className="how-step__title">{title}</h3>
                <p className="how-step__line">{line}</p>
              </div>
            </li>
          ))}
        </ol>
      }>
      <p>Only tool calls make anything happen. The model proposes an action; your server checks its arguments, the browser checks it again, and only then does your app run it.</p>
      <p>The Gemini key lives on your server and never reaches the browser. Live audio is billed per minute, so sessions are capped in length and number.</p>
    </Chapter>
  )
}
