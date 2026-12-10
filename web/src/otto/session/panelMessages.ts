// The server messages that only update the panel: Otto's avatar state, camera proposals, memory, durable work, handoff,
// background tasks, pending cards and approvals, and the outbox. None of them touches audio, timers or the socket's
// lifecycle; those stay in useVoiceAssistant.ts. Every message here was already checked by `parseServerMessage` (D-02).

import type { Dispatch, SetStateAction } from 'react'
import { parseAvatarEvent, type AvatarEvent } from '../awareness/avatar'
import { toEnvironmentalAttention } from '../awareness/environmental'
import type { OttoEvent } from '../awareness/events'
import type { CaptureSource } from '../capture'
import {
  toAssistantCard, type AssistantCard, type ContextUsage, type HandoffOptions, type HandoffResult, type MemoryItem,
  type MemoryManageResult, type ServerMessage,
} from '../messages'
import {
  applyBackgroundTask, applyMemoryResult, backgroundTasksFromList, pendingFromSnapshot, pendingWithApproval,
  type BackgroundTask, type MemoryProposalEntry, type PendingCard,
} from './panelState'

export const PANEL_MESSAGE_TYPES = [
  'avatar', 'environmental', 'memory_proposal', 'memory_result', 'memory_state', 'memory_items', 'memory_manage_result',
  'work_state', 'context_usage', 'handoff_options', 'handoff_result', 'task_list', 'pending_items', 'outbox_event',
  'approval_request',
] as const
export type PanelMessage = Extract<ServerMessage, { type: typeof PANEL_MESSAGE_TYPES[number] }>

export function isPanelMessage(message: ServerMessage): message is PanelMessage {
  return (PANEL_MESSAGE_TYPES as readonly string[]).includes(message.type)
}

/** At most 700 durable submissions are possible in the seven-day retention window (100/day). */
export const MAX_SEEN_OUTBOX_EVENTS = 700

type Set_<T> = Dispatch<SetStateAction<T>>

/** What a panel message may change, and the few things it may do: put a card in the panel, tell Otto, acknowledge. */
export type PanelDeps = {
  setMemoryProposals: Set_<MemoryProposalEntry[]>
  setMemoryAvailable: Set_<boolean>
  setMemoryEnabled: Set_<boolean>
  setMemoryItems: Set_<MemoryItem[]>
  setMemoryManageResult: Set_<MemoryManageResult | null>
  setWorkAvailable: Set_<boolean>
  setWorkEnabled: Set_<boolean>
  setContextUsage: Set_<ContextUsage | null>
  setHandoffOptions: Set_<HandoffOptions | null>
  setHandoffResult: Set_<HandoffResult | null>
  setHandoffSaving: Set_<boolean>
  setBackgroundTasks: Set_<BackgroundTask[]>
  setPendingCards: Set_<PendingCard[]>
  addCard: (card: AssistantCard) => void
  onAvatar?: (event: AvatarEvent) => void
  onEnvironmental?: (event: Pick<OttoEvent, 'type' | 'topic' | 'message' | 'importance'>) => void
  /** What the visitor is sharing now, and its generation (D-21): a proposal from an earlier share is dropped. */
  sharing: () => { source: CaptureSource | null; generation: number }
  /** Outbox ids already shown on this page, so a redelivery is acknowledged but not shown twice. */
  seenOutboxEvents: Set<string>
  /** Sends a message on this conversation's socket, if it is still open. */
  send: (message: object) => void
  forgetOwner: () => void
  nowSeconds: () => number
}

export function applyPanelMessage(message: PanelMessage, deps: PanelDeps): void {
  switch (message.type) {
    case 'avatar': {
      // Presentation only: it changes how Otto looks, never what the page does, and it is checked like any server message.
      const avatar = parseAvatarEvent(message.event)
      if (avatar) {
        // A question to the visitor is also in the panel as text, not only in Otto's bubble and a screen reader's live region.
        if (avatar.kind === 'permission' && avatar.state === 'asking' && avatar.message) deps.addCard({ title: 'Asking your permission', body: avatar.message })
        deps.setBackgroundTasks(current => applyBackgroundTask(current, avatar))
        deps.onAvatar?.(avatar)
      }
      return
    }
    case 'environmental': {
      // Stop/hidden-tab/session teardown clears the share before any late proposal can reach Otto.
      const { source, generation } = deps.sharing()
      const event = toEnvironmentalAttention(source, generation, message.generation, message.proposal)
      if (event) deps.onEnvironmental?.(event)
      return
    }
    case 'memory_proposal':
      deps.setMemoryProposals(current => [
        ...current.filter(proposal => proposal.request_id !== message.request_id),
        { ...message, status: 'pending' as const },
      ].slice(-3))
      return
    case 'memory_result':
      deps.setMemoryProposals(current => applyMemoryResult(current, message.request_id, message.status))
      return
    case 'memory_state':
      deps.setMemoryAvailable(message.available)
      deps.setMemoryEnabled(message.enabled)
      if (!message.enabled) deps.setMemoryItems([])
      return
    case 'memory_items':
      deps.setMemoryItems(message.items)
      return
    case 'memory_manage_result':
      deps.setMemoryManageResult(message)
      // Visitor reset (D-34): once the server has forgotten everything, drop the owner cookie so the next session is a fresh owner.
      if (message.operation === 'forget_all' && message.status === 'forgotten') deps.forgetOwner()
      return
    case 'work_state':
      deps.setWorkAvailable(message.available)
      deps.setWorkEnabled(message.enabled)
      if (!message.enabled) deps.setHandoffOptions(null)
      return
    case 'context_usage':
      deps.setContextUsage(message)
      return
    case 'handoff_options':
      deps.setHandoffOptions(message)
      return
    case 'handoff_result':
      deps.setHandoffSaving(false)
      deps.setHandoffResult(message)
      return
    case 'task_list':
      deps.setBackgroundTasks(backgroundTasksFromList(message.items))
      return
    case 'pending_items':
      deps.setPendingCards(current => pendingFromSnapshot(current, message.items, deps.nowSeconds()))
      return
    case 'approval_request':
      deps.setPendingCards(current => pendingWithApproval(current, message))
      return
    case 'outbox_event': {
      const acknowledge = () => deps.send({ type: 'outbox_ack', id: message.id })
      const seen = deps.seenOutboxEvents
      if (seen.has(message.id)) { acknowledge(); return }
      const card = toAssistantCard(message.card)
      if (card) {
        seen.add(message.id)
        if (seen.size > MAX_SEEN_OUTBOX_EVENTS) {
          const oldest = seen.values().next().value
          if (oldest) seen.delete(oldest)
        }
        deps.addCard(card)
        acknowledge()
      }
      return
    }
  }
}
