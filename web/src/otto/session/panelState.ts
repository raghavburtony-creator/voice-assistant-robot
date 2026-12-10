// The panel's lists that the server keeps up to date: memory proposals, background tasks and pending cards.
// Pure functions over the current list and a checked server message. useVoiceAssistant.ts re-exports them.

import type { AvatarEvent } from '../awareness/avatar'
import {
  toPendingItems, toTaskListItems, type MemoryProposal, type MemoryProposalStatus, type PendingItem, type TaskState,
} from '../messages'
import { isRuntimeId } from '../runtimeId'

export type MemoryProposalEntry = MemoryProposal & { status: MemoryProposalStatus }

/** The statuses a proposal can still move out of: only an open request takes a server answer. */
const OPEN_MEMORY_STATUSES: readonly MemoryProposalStatus[] = ['pending', 'saving', 'discarding']

/** Applies the server's answer to one proposal, but only while it is still open, so a late or repeated answer cannot
 *  turn a "saved" or "discarded" proposal into something else. */
export function applyMemoryResult(
  proposals: MemoryProposalEntry[], requestId: string, status: MemoryProposalStatus,
): MemoryProposalEntry[] {
  return proposals.map(proposal =>
    proposal.request_id === requestId && OPEN_MEMORY_STATUSES.includes(proposal.status) ? { ...proposal, status } : proposal,
  )
}

/** A background task the server is running (TASK-01, #49), as the panel lists it: its id and the label the server set. */
export type BackgroundTask = { id: string; label: string; state?: TaskState }
/** More than this many are not listed; the server runs at most four at once (MAX_ACTIVE in tasks.py). */
export const MAX_BACKGROUND_TASKS = 8

/** Keeps the panel's list of running background tasks from the avatar events the server sends: a `working` event with an
 *  id adds one, and a `success` or `failure` with that id removes it. Any other event, or an id that is not a runtime id
 *  (the server would refuse it), changes nothing. */
export function applyBackgroundTask(tasks: BackgroundTask[], event: AvatarEvent): BackgroundTask[] {
  if (event.kind === 'working') {
    if (!isRuntimeId(event.id) || tasks.some(task => task.id === event.id) || tasks.length >= MAX_BACKGROUND_TASKS) return tasks
    return [...tasks, { id: event.id, label: event.topic ?? 'Background task' }]
  }
  if ((event.kind === 'success' || event.kind === 'failure') && event.id !== undefined && tasks.some(task => task.id === event.id)) {
    return tasks.filter(task => task.id !== event.id)
  }
  return tasks
}

/** Replaces the panel's list from the server's `task_list` (sent on connect and after the durable-work switch or a Pause or
 *  Resume): unfinished tasks only, so a reconnected page sees its owner's running, paused and interrupted work. */
export function backgroundTasksFromList(items: readonly unknown[]): BackgroundTask[] {
  return toTaskListItems(items)
    .filter(item => item.state !== 'completed' && item.state !== 'failed' && item.state !== 'cancelled')
    .slice(0, MAX_BACKGROUND_TASKS)
    .map(item => ({ id: item.id, label: item.title, state: item.state }))
}

/** One card in the panel for work that needs the visitor: a pending item of a background task (`kind: 'task'`, answered with its
 *  token) or a high-risk tool's approval request (`kind: 'approval'`, #173). Both are text with the buttons their reason needs. */
export type PendingCard = Pick<PendingItem, 'id' | 'reason' | 'action' | 'risk' | 'expires_at'> & { kind: 'task' | 'approval'; token?: string; expired?: boolean }
/** An item that vanished from the server's list this close to its expiry (seconds, clock skew) is shown as "Expired". */
const EXPIRY_SLACK_SECONDS = 2

/** Replaces the task items from the server's `pending_items` snapshot, keeping approval requests. An item that left the list
 *  because its time ran out stays, marked expired, until the visitor dismisses it; any other that left (answered, cancelled) goes. */
export function pendingFromSnapshot(current: PendingCard[], items: readonly unknown[], nowSeconds: number): PendingCard[] {
  const fresh = toPendingItems(items).map((item): PendingCard => ({ ...item, kind: 'task' }))
  const gone = current.filter(card => card.kind === 'task' && !fresh.some(item => item.id === card.id)
    && (card.expired || card.expires_at <= nowSeconds + EXPIRY_SLACK_SECONDS)).map(card => ({ ...card, expired: true }))
  return [...current.filter(card => card.kind === 'approval'), ...fresh, ...gone].slice(-8)
}

/** Adds (or refreshes) the card for a high-risk tool's `approval_request`. */
export function pendingWithApproval(current: PendingCard[], message: { request_id: string; tool_label: string; risk: 'high'; expires_at: number }): PendingCard[] {
  const card: PendingCard = { kind: 'approval', id: message.request_id, reason: 'approval', action: message.tool_label.trim() || 'A tool', risk: message.risk, expires_at: message.expires_at }
  return [...current.filter(c => c.id !== card.id), card].slice(-8)
}
