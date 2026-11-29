// The messages the voice server sends (server/app/voice/route.py). They come from a model's server, so each one is checked
// before the page uses it. Anything that does not fit is dropped, never guessed at.

import { z } from 'zod'
import { COMMANDS, isPage, type CommandName } from '../otto.config'
import { GUIDE_TASK_MOVES, type GuideTaskMove } from './guidance/task'
import { isRuntimeId } from './runtimeId'
import { DESKTOP_ACTIONS, type DesktopAction, type DesktopActionReport } from './desktop'

const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), limitSeconds: z.number().finite().positive().optional().catch(undefined) }),
  z.object({ type: z.literal('transcript'), role: z.enum(['user', 'assistant']), text: z.string() }),
  z.object({ type: z.literal('interrupted') }),
  z.object({ type: z.literal('turn_complete') }),
  z.object({ type: z.literal('action'), action: z.string(), page: z.unknown().optional(), name: z.unknown().optional(), target: z.unknown().optional(), task: z.unknown().optional(), step: z.unknown().optional(), move: z.unknown().optional(), card: z.unknown().optional(), destination: z.unknown().optional(), desktop_action: z.unknown().optional(), request_id: z.unknown().optional() }),
  z.object({ type: z.literal('avatar'), event: z.unknown() }),
  z.object({ type: z.literal('environmental'), generation: z.number().int().positive(), proposal: z.unknown() }),
  z.object({
    type: z.literal('memory_proposal'),
    request_id: z.string().regex(/^[0-9a-f]{32}$/),
    content: z.string().max(600)
      .transform(value => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim())
      .pipe(z.string().min(1)),
    kind: z.enum(['user_fact', 'preference', 'instruction', 'episodic', 'session', 'temporary']),
    operation: z.enum(['add', 'update', 'forget']).optional(),
    record_id: z.string().regex(/^[0-9a-f-]{36}$/).optional(),
    redacted: z.boolean(),
  }),
  z.object({
    type: z.literal('memory_result'),
    request_id: z.string().regex(/^[0-9a-f]{32}$/),
    status: z.enum(['saved', 'discarded', 'expired', 'unavailable', 'failed']),
  }),
  z.object({ type: z.literal('memory_state'), available: z.boolean(), enabled: z.boolean() }),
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
export type MemoryProposal = Extract<ServerMessage, { type: 'memory_proposal' }>
export type MemoryItem = Extract<ServerMessage, { type: 'memory_items' }>['items'][number]
export type MemoryManageResult = Extract<ServerMessage, { type: 'memory_manage_result' }>
export type MemoryProposalStatus = 'pending' | 'saving' | 'discarding' | 'saved' | 'discarded' | 'expired' | 'unavailable' | 'failed'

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
export type AssistantAction = { action: 'navigate'; page: string } | { action: 'command'; name: CommandName } | { action: 'guide'; target: string }
  | { action: 'task'; task: string } | { action: 'task_resume'; task: string; step: string } | { action: 'task_move'; move: GuideTaskMove } | { action: 'card'; card: AssistantCard } | { action: 'desktop_action'; desktop_action: DesktopAction; request_id: string }

export type ReportDesktopActionResult = (report: DesktopActionReport) => boolean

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
const isDesktopAction = (value: unknown): value is DesktopAction => typeof value === 'string' && (DESKTOP_ACTIONS as readonly string[]).includes(value)

/** The action in a server message, or null when it is unknown or unusable. This is the browser's own allow-list. */
export function toAssistantAction(message: { action: string; page?: unknown; name?: unknown; target?: unknown; task?: unknown; step?: unknown; move?: unknown; card?: unknown; destination?: unknown; desktop_action?: unknown; request_id?: unknown },
  isTarget?: (id: string) => boolean, isTask?: (id: string) => boolean, isDestination?: (id: string) => boolean): AssistantAction | null {
  if (message.action === 'navigate' && isPage(message.page)) return { action: 'navigate', page: message.page }
  if (message.action === 'navigate' && isRuntimeId(message.page) && isDestination?.(message.page)) return { action: 'navigate', page: message.page }
  if (message.action === 'command' && isCommand(message.name)) return { action: 'command', name: message.name }
  // A target or task id must fit the runtime id rule (D-23) and still be in the page's own live registry.
  if (message.action === 'guide' && isRuntimeId(message.target) && isTarget?.(message.target)) return { action: 'guide', target: message.target }
  if (message.action === 'task' && isRuntimeId(message.task) && isTask?.(message.task)) return { action: 'task', task: message.task }
  if (message.action === 'task_resume' && isRuntimeId(message.task) && isTask?.(message.task) && isRuntimeId(message.step)) return { action: 'task_resume', task: message.task, step: message.step }
  if (message.action === 'task_move' && isMove(message.move)) return { action: 'task_move', move: message.move }
  if (message.action === 'card') { const card = toAssistantCard(message.card); return card ? { action: 'card', card } : null }
  if (message.action === 'desktop_action' && isDesktopAction(message.desktop_action)
    && typeof message.request_id === 'string' && /^[0-9a-f]{32}$/.test(message.request_id)) {
    return { action: 'desktop_action', desktop_action: message.desktop_action, request_id: message.request_id }
  }
  return null
}
