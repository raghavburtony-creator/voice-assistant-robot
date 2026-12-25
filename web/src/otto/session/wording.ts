// What the panel says about a voice session: errors, endings, microphone notes, and each action Otto took with its undo.
// Shell (it reads this app's config and the guidance lookups); useVoiceAssistant.ts re-exports it.

import { ASSISTANT_NAME, COMMAND_LABELS, PAGES, siteSection } from '../../otto.config'
import { findDestination } from '../context'
import type { GuideTaskMove } from '../guidance/task'
import { findGuideTarget, findGuideTask } from '../guidance/targets'
import { PROFILES } from '../accessibility/bundled'
import type { AssistantAction, AssistantCard } from '../messages'
import { cardText } from '../navigation/card'

/** One thing Otto did, in plain words, and the action that takes it back (null when nothing can). */
export type ActionRecord = { id: number; label: string; inverse: AssistantAction | null }
export const MAX_ACTION_RECORDS = 10

const TASK_MOVE_LABELS: Record<GuideTaskMove, string> = { stop: 'Stopped the task', back: 'Went back a step', next: 'Moved on a step' }

/** The words and the undo for an action. `before` is the page that was showing. Add a case for each new kind of action. */
export function describeAction(action: AssistantAction, before: string): { label: string; inverse: AssistantAction | null } {
  if (action.action === 'navigate') {
    const title = PAGES.find(item => item.id === action.page)?.title ?? findDestination(action.page)?.label ?? action.page
    const back = PAGES.find(item => item.id === before)
    return { label: `Opened ${title}`, inverse: back && back.id !== action.page ? { action: 'navigate', page: back.id } : null }
  }
  if (action.action === 'lead') {
    const title = PAGES.find(item => item.id === action.page)?.title ?? action.page
    const back = PAGES.find(item => item.id === before)
    const inverse: AssistantAction | null = back && back.id !== action.page ? { action: 'navigate', page: back.id } : null
    const section = action.section ? siteSection(action.page, action.section) : null
    return { label: section ? `Took you to ${section.label}, on ${title}` : `Opened ${title}`, inverse }
  }
  if (action.action === 'accessibility') {
    if ('apply' in action) return { label: `Changed the display for: ${PROFILES.get(action.apply)?.name ?? action.apply}`, inverse: { action: 'accessibility', clear: action.apply } }
    return { label: action.clear === 'all' ? 'Put the display back to normal' : `Turned off: ${PROFILES.get(action.clear)?.name ?? action.clear}`, inverse: null }
  }
  if (action.action === 'guide') return { label: `Showed you: ${findGuideTarget(action.target)?.info.label ?? action.target}`, inverse: null }
  if (action.action === 'task') return { label: `Started: ${findGuideTask(action.task)?.title ?? action.task}`, inverse: null }
  if (action.action === 'task_resume') return { label: `Resumed: ${findGuideTask(action.task)?.title ?? action.task}`, inverse: null }
  if (action.action === 'task_move') return { label: TASK_MOVE_LABELS[action.move], inverse: null }
  if (action.action === 'card') return { label: `Put a card in the panel: ${action.card.title}`, inverse: null }
  return { label: COMMAND_LABELS[action.name], inverse: null }
}

export const MESSAGES = {
  connect: `${ASSISTANT_NAME} could not connect. The rest of the app still works.`,
  upstream: `${ASSISTANT_NAME} stopped unexpectedly. The rest of the app still works.`,
  busy: `${ASSISTANT_NAME} is busy with other conversations. Try again in a minute.`,
  rate_limited: `${ASSISTANT_NAME} is taking a break: too many conversations from here. Try again later.`,
  time_limit: 'This conversation reached its time limit. Start again to keep talking.',
  turn_limit: 'This conversation reached its turn limit. Start again to keep talking.',
  service_ended: `${ASSISTANT_NAME} finished the conversation.`,
  closed: 'The conversation has ended.',
} as const

/** The words for a server error code. Codes with no entry (not_configured, bad_start) keep the server's own sentence. */
export function errorMessage(code: string, serverText: string): string {
  if (code === 'busy' || code === 'upstream' || code === 'rate_limited') return MESSAGES[code]
  return serverText || MESSAGES.upstream
}

/** The words for an `ended` reason; an unknown one reads as a plain close. */
export function endedText(reason: string): string {
  return reason === 'time_limit' || reason === 'turn_limit' || reason === 'service_ended' ? MESSAGES[reason] : MESSAGES.closed
}

/** A retry cannot help when the server is not set up or refused the start. */
export const NO_RETRY_CODES = ['not_configured', 'bad_start']

export const MIC_NOTES = {
  refused: `${ASSISTANT_NAME} cannot use the microphone. You can type your questions.`,
  quiet: 'The microphone was turned off after 60 seconds with no speech. Press Mute microphone again to speak.',
} as const

/** The conversation as the panel shows it, as plain text with who said what: for the visitor's own clipboard, nowhere else. */
export function transcriptText(entries: readonly { role: 'user' | 'assistant' | 'card'; text: string; card?: AssistantCard }[]): string {
  return entries.map(entry => entry.card ? `${ASSISTANT_NAME} showed a card:\n${cardText(entry.card)}` : `${entry.role === 'user' ? 'You' : ASSISTANT_NAME}: ${entry.text.trim()}`).join('\n\n')
}
