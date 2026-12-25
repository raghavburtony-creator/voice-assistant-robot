// A stand-in for Otto's voice server, for the lab: no backend, no Gemini key. It speaks the server's protocol
// (server/app/voice/route.py) over an object that behaves like a WebSocket, so the real useVoiceAssistant, SpeechPlayer,
// mouth analyzer, speech bubble and barge-in run exactly as they do live.
//
//   reply(text)   Otto answers: the transcript in pieces and synthetic speech (24 kHz PCM16) streamed faster than real time,
//                 in chunks, as Gemini Live does, then turn_complete
//   bargeIn()     the server hears the visitor over Otto (Gemini's own voice detection): it stops and sends `interrupted`
//   action(a)     a tool sends an action (guide, task, card), as tools.py does
//   context(key)  the last context the page sent under `key` (e.g. 'page': the privacy-filtered snapshot the model reads)
//
// Typed questions: "show me X" / "where is X" -> a guide action; "card" or "how do I install" -> a show_card action and a
// one-line spoken answer; "where am I?" / "where was I?" / "what's next?" -> the step from the guide_task_running context
// the page sent, as the model answers it; "what's left?" / "what do I still need to fill in?" and "read this" -> the `page`
// context's fields and passages, the same way; anything else -> the stock answer.

export type ServerLog = (line: string) => void
type FakeMemoryItem = {
  id: string
  kind: 'user_fact' | 'preference' | 'instruction' | 'episodic' | 'session' | 'temporary'
  content: string
  sensitivity: 'normal' | 'sensitive'
  created_at: number
  updated_at: number
  owner_locked: boolean
}

const FAKE_MEMORY_PROFILE_KEY = 'otto-lab:memory-profile'

function loadFakeMemoryProfile(): FakeMemoryItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAKE_MEMORY_PROFILE_KEY) || '[]')
    if (!Array.isArray(value)) return []
    return value.filter((item): item is FakeMemoryItem =>
      item !== null && typeof item === 'object'
      && typeof item.id === 'string' && /^[0-9a-f-]{36}$/.test(item.id)
      && ['user_fact', 'preference', 'instruction', 'episodic', 'session', 'temporary'].includes(item.kind)
      && typeof item.content === 'string' && item.content.length <= 2000
      && (item.sensitivity === 'normal' || item.sensitivity === 'sensitive')
      && Number.isSafeInteger(item.created_at) && Number.isSafeInteger(item.updated_at)
      && typeof item.owner_locked === 'boolean'
    ).slice(0, 500)
  } catch {
    return []
  }
}

const RATE = 24000
const CHUNK_S = 0.1   // seconds of audio per chunk
const SEND_MS = 40    // a chunk every 40 ms: 2.5x real time, like a fast connection
const CPS = 15        // the made-up voice says about 15 characters a second

/**
 * Speech-like audio: a voiced buzz (pitch ~140 Hz, harmonics shaped by two drifting formants) in syllables of ~4 a second,
 * some with a consonant burst or a hiss (2-4 kHz noise), words separated by short pauses. Deterministic for a given seed.
 */
export function fakeSpeechPcm(seconds: number, seed = 1): Int16Array {
  const n = Math.round(seconds * RATE)
  const out = new Int16Array(n)
  let s = seed >>> 0 || 1
  const noise = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0xffffffff * 2 - 1 }
  let phase = 0, prevN = 0, hp = 0
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    const word = t % 1.6, inWord = word < 1.25 && t < seconds - 0.15
    const sylF = (t * 4.3) % 1, syl = Math.floor(t * 4.3)
    const vowel = inWord ? Math.sin(Math.PI * Math.min(1, sylF / 0.85)) ** 1.5 : 0
    const consonant = inWord && syl % 2 === 0 ? Math.max(0, 1 - sylF / 0.12) : 0
    const hiss = inWord && syl % 3 === 1 ? Math.max(0, (sylF - 0.7) / 0.3) : 0
    const f0 = 140 + 25 * Math.sin(t * 2.1)
    const f1 = 550 + 200 * Math.sin(syl * 1.7), f2 = 1500 + 400 * Math.sin(syl * 2.3)
    phase += f0 / RATE
    let voiced = 0
    for (let k = 1; k <= 24; k++) {
      const hz = k * f0
      if (hz > 4500) break
      const g = Math.exp(-(((hz - f1) / 180) ** 2)) + 0.55 * Math.exp(-(((hz - f2) / 260) ** 2)) + 0.25 * Math.exp(-(((hz - f0) / 60) ** 2))
      voiced += (g / k) * Math.sin(2 * Math.PI * k * phase)
    }
    // High-passed noise for the consonants and hiss.
    const w = noise()
    hp = 0.6 * (hp + w - prevN)
    prevN = w
    const sample = 0.32 * vowel * voiced + 0.16 * (consonant + hiss) * hp
    out[i] = Math.max(-1, Math.min(1, sample)) * 0x7fff
  }
  return out
}

type Listener = ((event: { data: unknown }) => void) | null

class FakeSocket {
  readyState = 0
  binaryType = 'arraybuffer'
  onopen: (() => void) | null = null
  onmessage: Listener = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  private server: FakeVoiceServer
  constructor(server: FakeVoiceServer) { this.server = server }
  send(data: unknown) { this.server.receive(this, data) }
  close() {
    if (this.readyState === 3) return
    this.readyState = 3
    this.server.disconnect(this)
  }
  deliver(data: unknown) { if (this.readyState === 1) this.onmessage?.({ data }) }
}

export type PendingReasonName = 'approval' | 'input' | 'confirmation' | 'retry'
const PENDING_ACTIONS: Record<PendingReasonName, string> = {
  approval: 'Send the weekly report', input: 'Which name should the report use?', confirmation: 'Archive the old reports', retry: 'Fetch the project docs',
}

export class FakeVoiceServer {
  private socket: FakeSocket | null = null
  private streaming: number | undefined
  private timers = new Set<number>()
  /** Microphone frames received (the lab shows them flowing again after a barge-in). */
  micFrames = 0
  /** What the page says it is sharing, and how many frames came (D-21): a count, never the pictures. */
  capture: 'camera' | 'screen' | null = null
  /** Current share generation (D-30): late environmental messages must belong to this share. */
  captureGeneration = 0
  imageFrames = 0
  connected = false
  speaking = false
  private log: ServerLog
  private contexts = new Map<string, unknown>()
  private continuitySeenRunning = false
  private memoryRequestCounter = 0
  /** The ids of the background tasks the lab's "server" has said are working, so a Stop can end one. */
  private workingTasks = new Set<string>()
  private pausedTasks = new Set<string>()
  private workEnabled = false
  private handoffSelection: { taskIds: string[]; decisionIds: string[]; expiresAt: number } | null = null
  /** Completed result cards waiting for a browser acknowledgement, retained across fake-socket reconnects. */
  private outbox: { id: string; card: { title: string; body: string } }[] = []
  private outboxCounter = 0
  /** The one pending item the lab's "server" is waiting on (#174), and the one tool approval it asked for. */
  private pending: { id: string; token: string; task_id: string; reason: PendingReasonName; action: string; risk: string; expires_at: number } | null = null
  private approval: string | null = null
  private pendingCounter = 0
  private pendingMemory: { request_id: string; content: string; kind: 'user_fact' | 'preference'; operation?: 'update' | 'forget'; record_id?: string } | null = null
  private resolvedMemory: string[] = []
  private readonly savedMemories: FakeMemoryItem[] = loadFakeMemoryProfile()
  private memoryEnabled = false
  private continuitySaved: { task: string; step: string; savedAt: number } | null = (() => {
    try { return JSON.parse(localStorage.getItem('otto-lab:continuity-task') || 'null') } catch { return null }
  })()
  constructor(log: ServerLog = () => {}) { this.log = log }

  /** What the page last sent under `key` (null when cleared, undefined when never sent). */
  context(key: string): unknown { return this.contexts.get(key) }

  /** Pass to <Otto createSocket={server.createSocket} />. */
  readonly createSocket = (url: string): WebSocket => {
    const socket = new FakeSocket(this)
    this.socket = socket
    this.log(`connect ${new URL(url).pathname}`)
    if (!this.workEnabled) {
      this.workingTasks.clear()
      this.pausedTasks.clear()
      this.approval = null
      this.handoffSelection = null
    }
    this.pending = null
    this.later(() => { socket.readyState = 1; socket.onopen?.() }, 300)
    return socket as unknown as WebSocket
  }

  /** A background task needs the visitor (#174): the server sends the full `pending_items` snapshot, as the real one does. */
  needsYou(reason: PendingReasonName = 'approval', expiresInSeconds = 3600) {
    if (!this.socket || !this.connected) return false
    const n = ++this.pendingCounter
    this.pending = {
      id: `p-${n.toString(16).padStart(32, '0')}`, token: `lab-resume-token-${n}`, task_id: 'lab-pending-task', reason,
      action: PENDING_ACTIONS[reason], risk: reason === 'approval' ? 'high' : 'low', expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    }
    this.sendPending()
    this.log(`needs you (${reason}): ${this.pending.action}`)
    return true
  }

  /** A high-risk tool is waiting for Approve or Deny (#173's `approval_request`). */
  approvalRequest() {
    if (!this.socket || !this.connected) return false
    this.approval = (++this.pendingCounter).toString(16).padStart(32, '0')
    this.send({ type: 'approval_request', request_id: this.approval, tool_label: 'Delete the draft', risk: 'high', expires_at: Math.floor(Date.now() / 1000) + 120 })
    this.sendHandoffOptions()
    this.log('approval request: Delete the draft')
    return true
  }

  private sendPending() { this.send({ type: 'pending_items', items: this.pending ? [this.pending] : [] }) }

  private sendHandoffOptions() {
    const tasks = this.workEnabled ? this.taskListItems().slice(0, 4).map(item => ({
      id: item.id, title: item.title, state: item.state,
    })) : []
    const decisions = this.workEnabled && this.approval
      ? [{ id: this.approval, tool_label: 'Delete the draft', risk: 'high' as const }]
      : []
    this.send({ type: 'handoff_options', tasks, decisions })
  }

  /** Test/lab helper: a completed durable result can arrive while no browser socket is attached. */
  queueTaskResult(title = 'Task finished', body = 'The background task is complete.'): string | null {
    if (!this.workEnabled) return null
    const id = `o-${(++this.outboxCounter).toString(16).padStart(32, '0')}`
    this.outbox.push({ id, card: { title, body } })
    if (this.connected) this.replayOutbox()
    return id
  }

  private replayOutbox() {
    for (const item of this.outbox) this.send({ type: 'outbox_event', id: item.id, card: item.card })
  }

  contextUsage(level: 'warning' | 'critical' = 'warning') {
    if (!this.connected) return false
    const percent = level === 'critical' ? 95 : 80
    const window_tokens = 131_072
    this.send({ type: 'context_usage', used_tokens: Math.ceil(window_tokens * percent / 100), window_tokens, percent, level })
    return true
  }

  /** Like the server: the token must match, the answer must fit the reason, and one answer resumes the task. */
  private answerPending(message: { id?: unknown; token?: unknown; answer?: unknown }) {
    const item = this.pending
    const answer = message.answer as Record<string, unknown> | null
    const key = item ? ({ approval: 'approved', confirmation: 'confirmed', retry: 'retry', input: 'text' } as const)[item.reason] : null
    const fits = item && key && answer && typeof answer === 'object' && Object.keys(answer).length === 1
      && (key === 'text' ? typeof answer[key] === 'string' : typeof answer[key] === 'boolean')
    if (!item || message.id !== item.id || message.token !== item.token || !fits) { this.sendPending(); this.log('pending answer refused'); return }
    this.pending = null
    this.sendPending()
    const value = answer[key as string]
    this.log(`resumed ${item.task_id} with ${JSON.stringify(answer)}`)
    this.later(() => {
      if (item.reason === 'retry' && value === false) { this.avatar({ kind: 'failure', id: item.task_id, message: 'Something went wrong.' }); return }
      const body = item.reason === 'input' ? `Used the name "${String(value)}".`
        : value ? `Done: ${item.action}.` : `Not done: ${item.action}. You said no.`
      this.send({ type: 'action', action: 'card', card: { title: 'Task finished', body } })
    }, 300)
  }

  /** The `task_list` items for the tasks the lab's "server" is running: closed fields only, as the real one sends. */
  private taskListItems() {
    return [...this.workingTasks].map(id => ({
      id, title: 'Background task', state: this.pausedTasks.has(id) ? 'paused' : 'running', progress: 0, reason: null,
    }))
  }

  receive(socket: FakeSocket, data: unknown) {
    if (socket !== this.socket) return
    if (data instanceof ArrayBuffer) { this.micFrames++; return }
    if (typeof data !== 'string') return
    const message = JSON.parse(data) as {
      type: string; text?: string; key?: string; data?: unknown; source?: unknown; generation?: unknown;
      proposal?: unknown; request_id?: unknown; accepted?: unknown; id?: unknown;
      enabled?: unknown; record_id?: unknown; all?: unknown; approved?: unknown; token?: unknown; answer?: unknown;
      task_ids?: unknown; decision_ids?: unknown; event?: unknown; turn?: unknown; action?: unknown;
    }
    if (message.type === 'telemetry') {
      // What the page reports about a turn (D-38). Kept for tests; only ids and closed names, as on the real server.
      if (typeof message.event === 'string' && typeof message.turn === 'string') {
        this.telemetry.push({ event: message.event, turn: message.turn, ...(typeof message.action === 'string' ? { action: message.action } : {}) })
        this.log(`telemetry ${message.event}`)
      }
      return
    }
    if (message.type === 'outbox_ack') {
      if (typeof message.id === 'string') this.outbox = this.outbox.filter(item => item.id !== message.id)
      return
    }
    if (message.type === 'handoff_save') {
      const taskIds = Array.isArray(message.task_ids) ? message.task_ids : []
      const decisionIds = Array.isArray(message.decision_ids) ? message.decision_ids : []
      const validTasks = taskIds.every(id => typeof id === 'string' && this.workingTasks.has(id))
      const validDecisions = decisionIds.every(id => typeof id === 'string' && id === this.approval)
      if (!this.workEnabled) {
        this.send({ type: 'handoff_result', status: 'unavailable', redacted: false })
      } else if (taskIds.length > 4 || decisionIds.length > 4 || (!taskIds.length && !decisionIds.length)
        || new Set(taskIds).size !== taskIds.length || new Set(decisionIds).size !== decisionIds.length
        || !validTasks || !validDecisions) {
        this.send({ type: 'handoff_result', status: 'invalid', redacted: false })
      } else {
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000
        this.handoffSelection = { taskIds: taskIds as string[], decisionIds: decisionIds as string[], expiresAt }
        this.send({
          type: 'handoff_result', status: 'saved', redacted: false, expires_at: Math.floor(expiresAt / 1000),
          task_count: taskIds.length, decision_count: decisionIds.length,
        })
      }
      return
    }
    if (message.type === 'memory_consent') {
      const pending = this.pendingMemory
      if (pending && message.request_id === pending.request_id && typeof message.accepted === 'boolean') {
        const status = message.accepted ? 'saved' : 'discarded'
        if (message.accepted && pending.operation !== 'forget') {
          const now = Math.floor(Date.now() / 1000)
          this.savedMemories.push({
            id: crypto.randomUUID(), kind: pending.kind, content: pending.content,
            sensitivity: 'normal', created_at: now, updated_at: now, owner_locked: false,
          })
          this.persistMemoryProfile()
        }
        this.pendingMemory = null
        this.resolvedMemory.push(pending.request_id)
        this.send({ type: 'memory_result', request_id: pending.request_id, status })
        this.log(`memory: ${status}`)
      } else if (
        typeof message.request_id === 'string' && /^[0-9a-f]{32}$/.test(message.request_id)
        && typeof message.accepted === 'boolean' && !this.resolvedMemory.includes(message.request_id)
      ) {
        this.send({ type: 'memory_result', request_id: message.request_id, status: 'expired' })
        this.log('memory: expired')
      }
      return
    }
    if (message.type === 'memory_list') {
      this.send({ type: 'memory_state', available: true, enabled: this.memoryEnabled })
      this.send({ type: 'memory_items', items: this.memoryEnabled ? this.savedMemories : [] })
      return
    }
    if (message.type === 'memory_settings') {
      if (typeof message.enabled === 'boolean') this.memoryEnabled = message.enabled
      this.send({ type: 'memory_state', available: true, enabled: this.memoryEnabled })
      this.send({ type: 'memory_items', items: this.memoryEnabled ? this.savedMemories : [] })
      this.log(`memory: ${this.memoryEnabled ? 'enabled' : 'disabled'}`)
      return
    }
    if (message.type === 'memory_forget') {
      if (!this.memoryEnabled) {
        this.send({ type: 'memory_manage_result', operation: message.all === true ? 'forget_all' : 'forget_one', status: 'unavailable' })
      } else if (message.all === true) {
        const count = this.savedMemories.length
        this.savedMemories.splice(0)
        this.persistMemoryProfile()
        this.memoryEnabled = false
        this.continuitySaved = null
        try { localStorage.removeItem('otto-lab:continuity-task') } catch { /* ignored */ }
        this.send({ type: 'memory_manage_result', operation: 'forget_all', status: 'forgotten', count })
        this.send({ type: 'memory_state', available: false, enabled: false })
      } else if (typeof message.record_id === 'string') {
        const index = this.savedMemories.findIndex(item => item.id === message.record_id)
        if (index >= 0) {
          this.savedMemories.splice(index, 1)
          this.persistMemoryProfile()
        }
        this.send({ type: 'memory_manage_result', operation: 'forget_one', status: index >= 0 ? 'forgotten' : 'not_found', record_id: message.record_id })
      }
      this.send({ type: 'memory_items', items: this.memoryEnabled ? this.savedMemories : [] })
      return
    }
    if (message.type === 'work_settings') {
      if (typeof message.enabled === 'boolean') this.workEnabled = message.enabled
      if (!this.workEnabled) { this.outbox = []; this.handoffSelection = null }
      this.send({ type: 'work_state', available: true, enabled: this.workEnabled })
      this.send({ type: 'task_list', items: this.taskListItems() })
      this.sendHandoffOptions()
      this.log(`background work kept: ${this.workEnabled}`)
      return
    }
    if (message.type === 'pause_task' || message.type === 'resume_task') {
      // Like the server: only a task it is running can be paused, and only a paused one resumed; the page is told with `task_list`.
      if (typeof message.id === 'string' && this.workingTasks.has(message.id)) {
        if (message.type === 'pause_task') this.pausedTasks.add(message.id)
        else this.pausedTasks.delete(message.id)
        this.send({ type: 'task_list', items: this.taskListItems() })
        this.sendHandoffOptions()
        this.log(`${message.type === 'pause_task' ? 'paused' : 'resumed'} ${message.id}`)
      }
      return
    }
    if (message.type === 'cancel_task') {
      // Like the server: only a task it is running can be stopped, and it says so the way it says any ending.
      if (typeof message.id === 'string' && this.workingTasks.has(message.id)) {
        this.avatar({ kind: 'failure', id: message.id, message: 'Cancelled.' })
        this.log(`cancelled ${message.id}`)
      }
      return
    }
    if (message.type === 'pending_answer') { this.answerPending(message); return }
    if (message.type === 'approval_answer') {
      if (message.request_id === this.approval && typeof message.approved === 'boolean') {
        this.approval = null
        this.avatar({ kind: 'permission', id: 'lab-approval', state: message.approved ? 'granted' : 'denied' })
        this.sendHandoffOptions()
      }
      return
    }
    if (message.type === 'continuity_clear') { this.continuitySaved = null; try { localStorage.removeItem('otto-lab:continuity-task') } catch { /* ignored */ }; return }
    if (message.type === 'frame') { if (this.capture) this.imageFrames++; return }
    if (message.type === 'capture' && (message.source === 'camera' || message.source === 'screen' || message.source === null)) {
      if (typeof message.generation === 'number' && Number.isSafeInteger(message.generation) && message.generation > this.captureGeneration) {
        this.captureGeneration = message.generation
        this.capture = message.source
      }
    }
    if (message.type !== 'context') this.log(`client: ${message.type}${message.text ? ` "${message.text}"` : ''}`)
    else if (typeof message.key === 'string') {
      this.contexts.set(message.key, message.data ?? null)
      if (message.key === 'guide_task_running') {
        const running = message.data as { id?: unknown; stepId?: unknown } | null
        if (running && typeof running.id === 'string' && typeof running.stepId === 'string') {
          this.continuitySeenRunning = true
          this.continuitySaved = { task: running.id, step: running.stepId, savedAt: Date.now() }
          try { localStorage.setItem('otto-lab:continuity-task', JSON.stringify(this.continuitySaved)) } catch { /* lab persistence is best-effort */ }
        } else if (this.continuitySeenRunning) {
          this.continuitySaved = null
          try { localStorage.removeItem('otto-lab:continuity-task') } catch { /* lab persistence is best-effort */ }
        }
      }
      const saved = this.continuitySaved
      if (message.key === 'guide_tasks' && saved) {
        // The page sends the list under `tasks` (capList in Otto.tsx), not as a bare array.
        const tasks = (message.data as { tasks?: Array<{ id?: unknown; stepIds?: unknown }> } | null)?.tasks
        if (!tasks?.length) return
        const match = tasks.find(task => task.id === saved.task)
        if (!Array.isArray(match?.stepIds) || !match.stepIds.includes(saved.step)) {
          this.continuitySaved = null
          try { localStorage.removeItem('otto-lab:continuity-task') } catch { /* ignored */ }
        } else {
          this.send({ type: 'action', action: 'task_resume', task: saved.task, step: saved.step })
          this.continuitySaved = null
          try { localStorage.removeItem('otto-lab:continuity-task') } catch { /* ignored */ }
        }
      }
    }
    if (message.type === 'start') this.later(() => {
      this.connected = true
      this.send({ type: 'ready', limitSeconds: 600 })
      this.replayOutbox()
      this.sendHandoffOptions()
      if (this.handoffSelection) {
        const saved = this.handoffSelection
        this.handoffSelection = null
        if (saved.expiresAt > Date.now()) {
          const taskRows = saved.taskIds.filter(id => this.workingTasks.has(id)).map(id =>
            `Task ${id} is ${this.pausedTasks.has(id) ? 'paused' : 'running'}.`)
          const decisionRows = saved.decisionIds.filter(id => id === this.approval).map(id => `Decision ${id} is pending.`)
          const body = [...taskRows, ...decisionRows].join(' ')
          if (body) this.send({ type: 'action', action: 'card', card: { title: 'Your saved session handoff', body } })
        }
      }
    }, 500)
    else if (message.type === 'text') {
      // A new message while Otto is mid-sentence ends that turn: Gemini reports it as `interrupted` ([verify], Q-01).
      // It takes a round trip to say so, so the page cuts Otto off on its own first.
      if (this.speaking) {
        this.stopStreaming()
        this.later(() => { this.send({ type: 'interrupted' }); this.log('interrupted (a new message ended the turn)') }, 250)
      }
      // A typed message opens a turn (D-38), as on the real server, before anything else of it goes out.
      this.turn = Array.from({ length: 16 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')
      this.send({ type: 'turn', id: this.turn })
      const text = (message.text ?? '').trim()
      const ask = /^(show me|where is) /i.exec(text)
      const remember = /^(?:please\s+)?remember(?:\s+that)?\s+(.{1,600})$/i.exec(text)
      // Update and forget act on one fixed lab record; the real server stages them from a recalled record id.
      const change = /^(update|forget)\s+(?:that\s+)?(.{1,600})$/i.exec(text)
      const staged = remember ?? change
      const askingName = /\bwhat(?:'s| is) my name\b/i.test(text)
      const savedName = this.savedMemories
        .filter(item => item.kind === 'user_fact')
        .map(item => /^my name is\s+(.+)$/i.exec(item.content)?.[1])
        .find((name): name is string => typeof name === 'string' && name.trim().length > 0)
      if (askingName && this.memoryEnabled) {
        this.later(() => this.reply(savedName
          ? `Your name is ${savedName}.`
          : "I don't have your name saved in memory."), 400)
      } else if (staged) {
        const request_id = (++this.memoryRequestCounter).toString(16).padStart(32, '0')
        const pending = remember
          ? { request_id, content: remember[1].trim(), kind: 'user_fact' as const }
          : { request_id, content: change![2].trim(), kind: 'preference' as const,
              operation: change![1].toLowerCase() as 'update' | 'forget', record_id: '11111111-1111-4111-8111-111111111111' }
        this.pendingMemory = pending
        this.later(() => {
          if (this.pendingMemory?.request_id !== request_id) return
          this.send({ type: 'memory_proposal', ...pending, redacted: false })
          this.reply('Please review the memory request in the panel.')
        }, 400)
      } else if (/\bask me\b/i.test(text)) {
        // "ask me to approve / confirm / retry / for a name": the server's task needs the visitor.
        const reason = /\bconfirm/i.test(text) ? 'confirmation' : /\bretry|again/i.test(text) ? 'retry' : /\bname|input|answer/i.test(text) ? 'input' : 'approval'
        this.later(() => { this.needsYou(reason); this.reply('I need your answer in the panel.') }, 400)
      } else if (/\bcard\b|how do i install/i.test(text)) {
        this.later(() => {
          this.send({ type: 'action', action: 'card', card: {
            title: 'Install the kit', body: 'Run these two commands in the web folder, then open the lab.',
            code: 'npm ci\nnpm run dev', follow_ups: ['What does the lab do?', 'Where is the server?'],
          } })
          this.reply("I've put the two commands in the panel.")
        }, 400)
      } else if (ask) {
        const target = text.slice(ask[0].length).trim().toLowerCase().replace(/\s+/g, '-')
        this.later(() => { this.send({ type: 'action', action: 'guide', target }); this.reply(`Here is ${target.replace(/-/g, ' ')}.`) }, 400)
      } else if (/\bwhat'?s left\b|\bstill need\b/i.test(text)) {
        const { fields } = (this.context('page') ?? {}) as { fields?: { label: string; missing?: true }[] }
        const missing = fields?.filter(f => f.missing).map(f => f.label) ?? []
        this.later(() => this.reply(!fields ? "I can't tell what is left on this page."
          : missing.length ? `Still to fill in: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? `, and ${missing.length - 3} more` : ''}.`
            : 'The required fields I can see are filled in. Please check any password or payment field yourself.'), 400)
      } else if (/\bread (this|it|on)\b/i.test(text)) {
        const { passages } = (this.context('page') ?? {}) as { passages?: { text: string; cut?: true }[] }
        const passage = passages?.[0]
        this.later(() => this.reply(passage ? `${passage.text}${passage.cut ? ' There is more: scroll down and I can go on.' : ''}`
          : "I can't read this page out."), 400)
      } else if (/\bwhere (am|was) i\b|\bwhat'?s next\b/i.test(text)) {
        // Only what the page reported (taskProgress in guidance/task.ts); nothing running is said, not guessed.
        const running = this.context('guide_task_running') as { title: string; step: number; total: number; say: string } | null | undefined
        this.later(() => this.reply(running
          ? `You're on step ${running.step} of ${running.total} of ${running.title}: ${running.say}`
          : 'No guided task is running right now.'), 400)
      } else this.later(() => this.reply(), 400)
    }
    else if (message.type === 'stop') socket.close()
  }

  disconnect(socket: FakeSocket) {
    if (socket !== this.socket) return
    this.stopStreaming()
    this.socket = null
    this.connected = false
    this.capture = null
    this.log('disconnected')
  }

  /** Otto answers. */
  reply(text = 'Sure! I can open pages for you, run the app\'s commands, and answer questions about what is on screen. Just ask.') {
    if (!this.socket || !this.connected) return false
    this.stopStreaming()
    const seconds = Math.max(1.2, text.length / CPS)
    const pcm = fakeSpeechPcm(seconds, text.length)
    const per = Math.round(CHUNK_S * RATE)
    const words = text.split(/(?<=\s)/)
    let sent = 0, said = 0, wordAt = 0
    this.speaking = true
    this.log(`reply: ${seconds.toFixed(1)} s of audio in ${Math.ceil(pcm.length / per)} chunks`)
    this.streaming = window.setInterval(() => {
      if (!this.socket) return this.stopStreaming()
      if (sent < pcm.length) {
        const chunk = pcm.slice(sent, sent + per)
        sent += chunk.length
        this.socket.deliver(chunk.buffer)
        // The transcript arrives alongside its audio, a few words at a time.
        const due = Math.round(text.length * Math.min(1, sent / pcm.length))
        let piece = ''
        while (wordAt < words.length && said + words[wordAt].length <= due) { piece += words[wordAt]; said += words[wordAt++].length }
        if (piece) this.send({ type: 'transcript', role: 'assistant', text: piece })
        return
      }
      if (wordAt < words.length) this.send({ type: 'transcript', role: 'assistant', text: words.slice(wordAt).join('') })
      this.send({ type: 'turn_complete' })
      this.log('turn_complete')
      this.stopStreaming()
    }, SEND_MS)
    return true
  }

  /** The server hears the visitor talking over Otto: it stops the turn and says so. */
  /** The model calls a tool that sends an action (as tools.py does), e.g. start_guided_task: { action: 'task', task }. */
  action(action: Record<string, unknown>) {
    if (!this.socket || !this.connected) return false
    this.send({ type: 'action', ...action, ...(this.turn ? { turn: this.turn } : {}) })
    this.log(`action: ${JSON.stringify(action)}`)
    return true
  }

  /** Emit the bounded environmental message from the same server protocol used by Bridge.model_to_browser. */
  environmental(generation: number, proposal: Record<string, unknown>) {
    if (!this.socket || !this.connected || this.capture !== 'camera' || generation !== this.captureGeneration) return false
    this.send({ type: 'environmental', generation, proposal })
    this.log(`environmental: ${JSON.stringify(proposal)}`)
    return true
  }

  /** The server says how things are going (server/app/voice/avatar.py): working, asking permission, success... */
  avatar(event: Record<string, unknown>) {
    if (!this.socket || !this.connected) return false
    if (event.kind === 'working' && typeof event.id === 'string') this.workingTasks.add(event.id)
    if ((event.kind === 'success' || event.kind === 'failure') && typeof event.id === 'string') { this.workingTasks.delete(event.id); this.pausedTasks.delete(event.id) }
    this.send({ type: 'avatar', event })
    if (this.workEnabled) this.sendHandoffOptions()
    this.log(`avatar: ${JSON.stringify(event)}`)
    return true
  }

  bargeIn() {
    if (!this.socket || !this.speaking) return false
    this.stopStreaming()
    this.send({ type: 'interrupted' })
    this.log('interrupted (the server heard the visitor)')
    return true
  }

  dispose() {
    this.stopStreaming()
    this.timers.forEach(t => window.clearTimeout(t))
    this.timers.clear()
    this.socket?.close()
  }

  private persistMemoryProfile() {
    try { localStorage.setItem(FAKE_MEMORY_PROFILE_KEY, JSON.stringify(this.savedMemories)) } catch { /* lab persistence is best-effort */ }
  }
  /** The current turn id (D-38), and what the page reported about turns. */
  turn: string | null = null
  readonly telemetry: { event: string; turn: string; action?: string }[] = []

  private send(message: object) { this.socket?.deliver(JSON.stringify(message)) }
  private stopStreaming() {
    window.clearInterval(this.streaming)
    this.streaming = undefined
    this.speaking = false
  }
  private later(fn: () => void, ms: number) {
    const t = window.setTimeout(() => { this.timers.delete(t); fn() }, ms)
    this.timers.add(t)
  }
}
