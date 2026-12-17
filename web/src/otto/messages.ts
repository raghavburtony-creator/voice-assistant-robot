// The messages the voice server sends (server/app/voice/route.py). They come from a model's server, so each one is checked
// before the page uses it. Anything that does not fit is dropped, never guessed at.

import { z } from 'zod'
import { COMMANDS, isPage, siteSection, type CommandName } from '../otto.config'
import { PROFILES } from './accessibility/bundled'
import { GUIDE_TASK_MOVES, type GuideTaskMove } from './guidance/task'
import { isRuntimeId } from './runtimeId'

// The same six kinds as server/app/voice/memory_consent.py (_MEMORY_KINDS); server/tests/test_voice.py checks they match.
const MEMORY_KINDS = ['user_fact', 'preference', 'instruction', 'episodic', 'session', 'temporary'] as const

const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), limitSeconds: z.number().finite().positive().optional().catch(undefined) }),
  z.object({ type: z.literal('transcript'), role: z.enum(['user', 'assistant']), text: z.string() }),
  z.object({ type: z.literal('interrupted') }),
  z.object({ type: z.literal('turn_complete') }),
  // A visitor turn starts (D-38); the browser's telemetry names this id.
  z.object({ type: z.literal('turn'), id: z.string().regex(/^[0-9a-f]{16}$/) }),
  z.object({ type: z.literal('action'), action: z.string(), page: z.unknown().optional(), section: z.unknown().optional(), apply: z.unknown().optional(), optional: z.unknown().optional(), clear: z.unknown().optional(), name: z.unknown().optional(), target: z.unknown().optional(), task: z.unknown().optional(), step: z.unknown().optional(), move: z.unknown().optional(), card: z.unknown().optional(), destination: z.unknown().optional(), turn: z.string().regex(/^[0-9a-f]{16}$/).optional().catch(undefined) }),
  z.object({ type: z.literal('avatar'), event: z.unknown() }),
  z.object({ type: z.literal('environmental'), generation: z.number().int().positive(), proposal: z.unknown() }),
  z.object({
    type: z.literal('memory_proposal'),
    request_id: z.string().regex(/^[0-9a-f]{32}$/),
    content: z.string().max(600)
      .transform(value => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim())
      .pipe(z.string().min(1)),
    kind: z.enum(MEMORY_KINDS),
    redacted: z.boolean(),
    operation: z.enum(['add', 'update', 'forget']).default('add'),
    record_id: z.string().regex(/^[0-9a-f-]{36}$/).optional(),
  }),
  z.object({
    type: z.literal('memory_result'),
    request_id: z.string().regex(/^[0-9a-f]{32}$/),
    status: z.enum(['saved', 'discarded', 'expired', 'unavailable', 'failed']),
  }),
  z.object({ type: z.literal('memory_state'), available: z.boolean(), enabled: z.boolean() }),
  // A high-risk tool is waiting for the visitor (#173). The panel shows it as a pending card with Approve and Deny (#174).
  z.object({
    type: z.literal('approval_request'),
    request_id: z.string().regex(/^[0-9a-f]{32}$/),
    tool_label: z.string().max(80),
    risk: z.literal('high'),
    expires_at: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('work_state'), available: z.boolean(), enabled: z.boolean() }),
  z.object({
    type: z.literal('context_usage'),
    used_tokens: z.number().int().positive(),
    window_tokens: z.number().int().positive(),
    percent: z.number().int().min(0).max(100),
    level: z.enum(['warning', 'critical']),
  }),
  z.object({
    type: z.literal('handoff_options'),
    tasks: z.array(z.object({
      id: z.string().refine(isRuntimeId),
      title: z.string().max(80),
      state: z.enum(['created', 'queued', 'running', 'waiting', 'verifying', 'paused', 'interrupted', 'needs_you']),
    })).max(4),
    decisions: z.array(z.object({
      id: z.string().regex(/^[0-9a-f]{32}$/),
      tool_label: z.string().max(80),
      risk: z.enum(['high']),
    })).max(4),
  }),
  z.object({
    type: z.literal('handoff_result'),
    status: z.enum(['saved', 'unavailable', 'invalid', 'failed']),
    redacted: z.boolean(),
    expires_at: z.number().int().nonnegative().optional(),
    task_count: z.number().int().min(0).max(4).optional(),
    decision_count: z.number().int().min(0).max(4).optional(),
  }),
  // A checked task result, delivered at least once until the browser acknowledges its stable id (D-36).
  z.object({ type: z.literal('outbox_event'), id: z.string().regex(/^o-[0-9a-f]{32}$/), card: z.unknown() }),
  // The items are checked one by one in `toTaskListItems`, so one bad item drops itself and not the whole list.
  z.object({ type: z.literal('task_list'), items: z.array(z.unknown()).max(20) }),
  // Work that needs the visitor (#174): a full snapshot of at most four open items, checked one by one in `toPendingItems`.
  z.object({ type: z.literal('pending_items'), items: z.array(z.unknown()).max(4) }),
  z.object({
    type: z.literal('memory_items'),
    items: z.array(z.object({
      id: z.string().regex(/^[0-9a-f-]{36}$/),
      kind: z.enum(['user_fact', 'preference', 'instruction', 'episodic', 'session', 'temporary']),
      content: z.string().max(2000),
      sensitivity: z.enum(['normal', 'sensitive']),
      created_at: z.number().int().nonnegative(),
      updated_at: z.number().int().nonnegative(),
      owner_locked: z.boolean(),
    })).max(500),
  }),
  z.object({
    type: z.literal('memory_manage_result'),
    operation: z.enum(['forget_one', 'forget_all']),
    status: z.enum(['forgotten', 'not_found', 'unavailable', 'failed']),
    record_id: z.string().regex(/^[0-9a-f-]{36}$/).optional(),
    count: z.number().int().nonnegative().optional(),
  }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
  z.object({ type: z.literal('ended'), reason: z.string() }),
])

export type ServerMessage = z.infer<typeof messageSchema>
export type ContextUsage = Extract<ServerMessage, { type: 'context_usage' }>
export type HandoffOptions = Extract<ServerMessage, { type: 'handoff_options' }>
export type HandoffResult = Extract<ServerMessage, { type: 'handoff_result' }>

export const TASK_STATES = ['created', 'queued', 'running', 'waiting', 'verifying', 'paused', 'interrupted', 'needs_you', 'completed', 'failed', 'cancelled'] as const
export type TaskState = typeof TASK_STATES[number]
const taskListItemSchema = z.object({
  id: z.string().refine(isRuntimeId),
  title: z.string().max(80).transform(value => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(1)),
  state: z.enum(TASK_STATES),
  progress: z.number().min(0).max(1),
  reason: z.string().max(40).nullable(),
})
export type TaskListItem = z.infer<typeof taskListItemSchema>

/** The items of a `task_list` message that pass the check (a result or note is never in one). At most 20; the rest are dropped. */
export function toTaskListItems(items: readonly unknown[]): TaskListItem[] {
  const out: TaskListItem[] = []
  for (const item of items.slice(0, 20)) {
    const parsed = taskListItemSchema.safeParse(item)
    if (parsed.success) out.push(parsed.data)
  }
  return out
}
export const PENDING_REASONS = ['approval', 'input', 'confirmation', 'retry'] as const
export type PendingReason = typeof PENDING_REASONS[number]
const pendingItemSchema = z.object({
  id: z.string().refine(isRuntimeId),
  task_id: z.string().refine(isRuntimeId),
  reason: z.enum(PENDING_REASONS),
  action: z.string().max(80).transform(value => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(1)),
  risk: z.enum(['low', 'medium', 'high']),
  expires_at: z.number().int().nonnegative(),
  token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
})
export type PendingItem = z.infer<typeof pendingItemSchema>

/** The items of a `pending_items` message that pass the check, at most four. One bad item drops itself, never the list. */
export function toPendingItems(items: readonly unknown[]): PendingItem[] {
  const out: PendingItem[] = []
  for (const item of items.slice(0, 4)) {
    const parsed = pendingItemSchema.safeParse(item)
    if (parsed.success) out.push(parsed.data)
  }
  return out
}

/** The words on a pending card, one button set per reason (D-06: the card is text, and so are its buttons). */
export function pendingCopy(reason: PendingReason): { heading: string; yes: string; no: string } {
  switch (reason) {
    case 'approval': return { heading: 'Needs your approval', yes: 'Approve', no: 'Deny' }
    case 'confirmation': return { heading: 'Needs your confirmation', yes: 'Confirm', no: 'Cancel' }
    case 'retry': return { heading: 'Something went wrong. Try again?', yes: 'Try again', no: 'Give up' }
    default: return { heading: 'Needs your answer', yes: 'Send', no: '' }
  }
}

export type MemoryProposal = Extract<ServerMessage, { type: 'memory_proposal' }>
export type MemoryItem = Extract<ServerMessage, { type: 'memory_items' }>['items'][number]
export type MemoryManageResult = Extract<ServerMessage, { type: 'memory_manage_result' }>
export type MemoryProposalStatus = 'pending' | 'saving' | 'discarding' | 'saved' | 'discarded' | 'expired' | 'unavailable' | 'failed'

/** The words for one proposal. A forget must never read as a save: its confirm button deletes. */
export function memoryProposalCopy(operation: MemoryProposal['operation']) {
  switch (operation) {
    case 'update': return {
      title: 'Update this memory to…?', confirm: 'Update', busy: 'Updating this memory…', done: 'Memory updated.',
      why: "This memory will be changed only after you press Update.",
      redactedWhy: 'Private-looking details have been replaced. The updated entry will be marked sensitive and left out of memory recall by default.',
    }
    case 'forget': return {
      title: 'Forget this memory?', confirm: 'Forget', busy: 'Forgetting this memory…', done: 'Memory forgotten.',
      why: 'This memory will be deleted, and Otto will not learn it again, only after you press Forget.',
      redactedWhy: 'Private-looking details have been replaced. This memory will be deleted only after you press Forget.',
    }
    default: return {
      title: 'Save this to memory?', confirm: 'Save', busy: 'Saving this memory…', done: 'Saved to this app profile.',
      why: "This detail will be saved to this app's memory profile only after you press Save.",
      redactedWhy: 'Private-looking details have been replaced. This entry will be marked sensitive and left out of memory recall by default.',
    }
  }
}

/** The message in a text frame, or null for invalid JSON, an unknown type or a shape that does not fit. */
export function parseServerMessage(text: string): ServerMessage | null {
  let value: unknown
  try { value = JSON.parse(text) } catch { return null }
  const parsed = messageSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** A card for the voice panel (the show_card tool): plain text only, rendered as text, never as HTML or a link (D-18). */
export type AssistantCard = { title: string; body: string; code?: string; followUps?: string[] }

/** What Otto may make the page do. Add a variant here when you add a tool that sends a new kind of action. */
export type AssistantAction = { action: 'navigate'; page: string } | { action: 'lead'; page: string; section?: string }
  | { action: 'accessibility'; apply: string; optional: string[] } | { action: 'accessibility'; clear: string } | { action: 'command'; name: CommandName } | { action: 'guide'; target: string }
  | { action: 'task'; task: string } | { action: 'task_resume'; task: string; step: string } | { action: 'task_move'; move: GuideTaskMove } | { action: 'card'; card: AssistantCard }

// The same caps as server/app/voice/tools.py (CARD_*): the browser's own check, not a trust in the server's (D-02).
// eslint-disable-next-line no-control-regex
const line = (max: number) => z.string().transform(v => v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max))
// eslint-disable-next-line no-control-regex
const block = (max: number) => z.string().transform(v => v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').replace(/\s+$/, '').slice(0, max))
const cardSchema = z.object({
  title: line(80), body: line(600), code: block(2000).optional(),
  follow_ups: z.array(z.unknown()).max(10).optional(),
}).transform(({ title, body, code, follow_ups }): AssistantCard | null => {
  if (!title || !body) return null
  const chips = (follow_ups ?? []).flatMap(f => (typeof f === 'string' ? [line(80).parse(f)] : [])).filter(Boolean).slice(0, 3)
  return { title, body, ...(code?.trim() ? { code } : {}), ...(chips.length ? { followUps: chips } : {}) }
})

/** The card in an action, checked and capped, or null. */
export function toAssistantCard(value: unknown): AssistantCard | null {
  const parsed = cardSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

const isMove = (value: unknown): value is GuideTaskMove => typeof value === 'string' && (GUIDE_TASK_MOVES as readonly string[]).includes(value)
const isCommand = (value: unknown): value is CommandName => typeof value === 'string' && (COMMANDS as readonly string[]).includes(value)

/** The action in a server message, or null when it is unknown or unusable. This is the browser's own allow-list. */
export function toAssistantAction(message: { action: string; page?: unknown; section?: unknown; apply?: unknown; optional?: unknown; clear?: unknown; name?: unknown; target?: unknown; task?: unknown; step?: unknown; move?: unknown; card?: unknown; destination?: unknown },
  isTarget?: (id: string) => boolean, isTask?: (id: string) => boolean, isDestination?: (id: string) => boolean): AssistantAction | null {
  if (message.action === 'navigate' && isPage(message.page)) return { action: 'navigate', page: message.page }
  if (message.action === 'navigate' && isRuntimeId(message.page) && isDestination?.(message.page)) return { action: 'navigate', page: message.page }
  // A lead is checked against the site map this page was built with (D-45): the page, and the section if one is named.
  if (message.action === 'lead' && isPage(message.page) && message.section === undefined) return { action: 'lead', page: message.page }
  if (message.action === 'lead' && isPage(message.page) && typeof message.section === 'string' && siteSection(message.page, message.section)) {
    return { action: 'lead', page: message.page, section: message.section }
  }
  // A profile only by id, and optional adaptations only by the profile's own optional ids (D-47): no CSS from the server.
  if (message.action === 'accessibility' && typeof message.apply === 'string') {
    const profile = PROFILES.get(message.apply)
    const optional = Array.isArray(message.optional) ? message.optional : []
    const allowed = new Set(profile?.adaptations.filter(a => a.strength === 'optional').map(a => a.id))
    if (profile && optional.every(o => typeof o === 'string' && allowed.has(o))) return { action: 'accessibility', apply: profile.id, optional: [...new Set(optional as string[])] }
    return null
  }
  if (message.action === 'accessibility' && typeof message.clear === 'string' && (message.clear === 'all' || PROFILES.get(message.clear))) {
    return { action: 'accessibility', clear: message.clear }
  }
  if (message.action === 'command' && isCommand(message.name)) return { action: 'command', name: message.name }
  // A target or task id must fit the runtime id rule (D-23) and still be in the page's own live registry.
  if (message.action === 'guide' && isRuntimeId(message.target) && isTarget?.(message.target)) return { action: 'guide', target: message.target }
  if (message.action === 'task' && isRuntimeId(message.task) && isTask?.(message.task)) return { action: 'task', task: message.task }
  if (message.action === 'task_resume' && isRuntimeId(message.task) && isTask?.(message.task) && isRuntimeId(message.step)) return { action: 'task_resume', task: message.task, step: message.step }
  if (message.action === 'task_move' && isMove(message.move)) return { action: 'task_move', move: message.move }
  if (message.action === 'card') { const card = toAssistantCard(message.card); return card ? { action: 'card', card } : null }
  return null
}
