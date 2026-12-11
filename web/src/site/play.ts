// The play chapter's rules (pure): which touch ticks which card, and what the live readout says. The site hears touches
// as `express` events (topics from awareness/useTouch.ts) through <Otto onReaction>; nothing here reads the DOM.

export type PlayTopic = 'pet' | 'tickle' | 'dizzy' | 'carry'

export const PLAY_CARDS: readonly { topic: PlayTopic; title: string; hint: string }[] = [
  { topic: 'pet', title: 'Stroke his head', hint: 'Slide slowly across him, back and forth.' },
  { topic: 'tickle', title: 'Scribble to tickle', hint: 'Scribble over him fast.' },
  { topic: 'dizzy', title: 'Click fast… if you dare', hint: 'Five quick clicks in two seconds.' },
  { topic: 'carry', title: 'Grab and drop him', hint: 'Hold him a moment, then drag and let go.' },
]

export const PLAY_IDLE = 'Touch him and I will say what he noticed.'
export const PLAY_BACK = 'He is back to himself.'

/** The part of an Otto event this chapter reads. */
export type TouchEvent = { type: string; topic?: string; data?: Readonly<Record<string, unknown>> }

export type PlayState = {
  /** Topics seen so far, in the order they first happened. */
  done: readonly PlayTopic[]
  /** What the readout says. */
  said: string
  /** How long the face lasts (ms); the readout goes back to PLAY_BACK after it. 0: it stays. */
  ms: number
  /** Counts what he noticed, so the same touch twice still restarts the timer. */
  n: number
}

export const PLAY_START: PlayState = { done: [], said: PLAY_IDLE, ms: 0, n: 0 }

const seconds = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return `${s} ${s === 1 ? 'second' : 'seconds'}` }
const faceMs = (event: TouchEvent, fallback: number) => {
  const ms = event.data?.faceMs
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : fallback
}

/** What a touch event says, or null for any other event. `angry` (he was poked again and again) has no card. */
export function noticed(event: TouchEvent): { topic: PlayTopic | 'angry'; said: string; ms: number } | null {
  if (event.type !== 'express') return null
  switch (event.topic) {
    case 'pet': return { topic: 'pet', said: 'He liked that.', ms: faceMs(event, 2500) }
    case 'tickle': return { topic: 'tickle', said: 'He is giggling.', ms: faceMs(event, 2000) }
    case 'dizzy': { const ms = faceMs(event, 3000); return { topic: 'dizzy', said: `Dizzy for ${seconds(ms)}`, ms } }
    case 'angry': return { topic: 'angry', said: 'He is annoyed.', ms: faceMs(event, 2000) }
    case 'carry': return { topic: 'carry', said: 'He is being carried.', ms: 0 }
    default: return null
  }
}

/** The next state after an event; the same object when the event is not a touch. */
export function observe(state: PlayState, event: TouchEvent): PlayState {
  const seen = noticed(event)
  if (!seen) return state
  const done = seen.topic === 'angry' || state.done.includes(seen.topic) ? state.done : [...state.done, seen.topic]
  return { done, said: seen.said, ms: seen.ms, n: state.n + 1 }
}

export const isDone = (state: PlayState, topic: PlayTopic) => state.done.includes(topic)
