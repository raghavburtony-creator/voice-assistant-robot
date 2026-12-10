// The messages this page sends on the voice protocol (server/app/voice/route.py documents both directions).
// Each one is built here so its validation cannot drift. The server checks every one again (D-02, D-22).

import { isPage, PAGES } from '../../otto.config'
import type { AnswerLength } from '../consent'
import { findDestination } from '../context'
import { isRuntimeId } from '../runtimeId'
import type { PendingCard } from './panelState'

/** A current view sent on the wire: a configured page or a runtime id, never a URL/path. Invalid host input falls back safely. */
export function currentPageInfo(value: string): { page: string; title: string } {
  const page = isPage(value) || isRuntimeId(value) ? value : PAGES[0].id
  const title = PAGES.find(item => item.id === page)?.title ?? findDestination(page)?.label ?? page
  return { page, title }
}

/** The two protocol messages that carry the current view, kept here so their validation and titles cannot drift. */
export function startMessage(language: string, page: string, detail: AnswerLength) {
  return { type: 'start' as const, language, ...currentPageInfo(page), detail }
}
export function pageMessage(page: string) {
  return { type: 'page' as const, ...currentPageInfo(page) }
}

/** The visitor's answer to a pending card: Approve or Deny of a tool call (`approval_answer`) or an answer to a task's item
 *  (`pending_answer`, with the item's own token). Visitor-only; the server checks it again (D-22). */
export function pendingAnswerMessage(card: PendingCard, answer: { approved: boolean } | { confirmed: boolean } | { retry: boolean } | { text: string }): object | null {
  if (card.kind === 'approval') return 'approved' in answer ? { type: 'approval_answer', request_id: card.id, approved: answer.approved } : null
  return card.token ? { type: 'pending_answer', id: card.id, token: card.token, answer } : null
}

/** The visitor pressed Pause or Resume on one background task, or flipped the durable-work switch. Visitor-only; the server checks again. */
export function pauseTaskMessage(id: string): { type: 'pause_task'; id: string } { return { type: 'pause_task', id } }
export function resumeTaskMessage(id: string): { type: 'resume_task'; id: string } { return { type: 'resume_task', id } }
export function workSettingsMessage(enabled: boolean): { type: 'work_settings'; enabled: boolean } { return { type: 'work_settings', enabled } }

/** The visitor pressed Stop on one background task. Only the visitor sends it; the server checks the id again. */
export function cancelTaskMessage(id: string): { type: 'cancel_task'; id: string } {
  return { type: 'cancel_task', id }
}
