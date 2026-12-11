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

/** The part of Otto's decision this chapter reads (a Reaction from awareness/reactions.ts). */
export type Decision = { size: string; face?: string; faceMs?: number }

export type PlayState = {
  /** Topics seen so far, in the order they first happened. */
  done: readonly PlayTopic[]
  /** What the readout says. */
  said: string
  /** How long it lasts (ms); the readout then says `then`. 0: it stays until the next touch. */
  ms: number
  /** What the readout says once `ms` is over. */
  then: string
  /** Counts what he noticed, so the same touch twice still restarts the timer. */
  n: number
}

export const PLAY_START: PlayState = { done: [], said: PLAY_IDLE, ms: 0, then: PLAY_IDLE, n: 0 }

const seconds = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return `${s} ${s === 1 ? 'second' : 'seconds'}` }
const faceMs = (event: TouchEvent, decision: Decision | undefined, fallback: number) => {
  for (const ms of [decision?.faceMs, event.data?.faceMs]) if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return ms
  return fallback
}

type Noticed = { topic: PlayTopic | 'angry' | 'pickup'; said: string; ms: number; then: string }

/** What a touch event says, or null for any other event. `angry` (he was poked again and again) has no card; picking him up has none either: the drop does. */
export function noticed(event: TouchEvent, decision?: Decision): Noticed | null {
  if (event.type !== 'express') return null
  const f = (fallback: number) => faceMs(event, decision, fallback)
  switch (event.topic) {
    case 'pet': return { topic: 'pet', said: 'He liked that.', ms: f(2500), then: PLAY_BACK }
    case 'tickle': return { topic: 'tickle', said: 'He is giggling.', ms: f(2000), then: PLAY_BACK }
    case 'dizzy': { const ms = f(3000); return { topic: 'dizzy', said: `Dizzy for ${seconds(ms)}`, ms, then: PLAY_BACK } }
    case 'angry': return { topic: 'angry', said: 'He is annoyed.', ms: f(2000), then: PLAY_BACK }
    case 'carry': return { topic: 'pickup', said: 'He is being carried.', ms: 0, then: PLAY_IDLE }
    case 'drop': return { topic: 'carry', said: 'He is back on the ground.', ms: 3000, then: PLAY_IDLE }
    default: return null
  }
}

/**
 * The next state after an event and Otto's decision on it; the same object when it is not a touch. Honest: with a decision, only
 * a reaction that kept its face counts (asleep, a repeat, a cooldown or a conversation shrink or drop it); without one, none does.
 */
export function observe(state: PlayState, event: TouchEvent, decision?: Decision): PlayState {
  const seen = noticed(event, decision)
  if (!seen) return state
  if (!decision || decision.size === 'none' || !decision.face) return state
  const done = seen.topic === 'angry' || seen.topic === 'pickup' || state.done.includes(seen.topic) ? state.done : [...state.done, seen.topic]
  return { done, said: seen.said, ms: seen.ms, then: seen.then, n: state.n + 1 }
}

export const isDone = (state: PlayState, topic: PlayTopic) => state.done.includes(topic)
