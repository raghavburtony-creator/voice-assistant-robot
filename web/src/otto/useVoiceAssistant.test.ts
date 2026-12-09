import { afterEach, describe, expect, it } from 'vitest'
import { DESTINATIONS_CONTEXT_KEY, publishContext } from './context'
import {
  applyBackgroundTask, applyMemoryResult, backgroundTasksFromList, cancelTaskMessage, pauseTaskMessage, pendingAnswerMessage, pendingFromSnapshot, pendingWithApproval, resumeTaskMessage, workSettingsMessage, currentPageInfo, MAX_BACKGROUND_TASKS, pageMessage, startMessage, errorMessage, endedText, NO_RETRY_CODES,
  type BackgroundTask, type MemoryProposalEntry, type PendingCard,
} from './useVoiceAssistant'

afterEach(() => publishContext(DESTINATIONS_CONTEXT_KEY, null))

describe('the current page on the voice protocol', () => {
  it('keeps configured pages and reported runtime destination ids in start and page updates', () => {
    publishContext(DESTINATIONS_CONTEXT_KEY, { destinations: [{ id: 'project.42', label: 'Project 42' }] })
    expect(startMessage('en', 'home', 'short')).toEqual({
      type: 'start', language: 'en', page: 'home', title: 'Home', detail: 'short',
    })
    expect(startMessage('en', 'project.42', 'detailed')).toEqual({
      type: 'start', language: 'en', page: 'project.42', title: 'Project 42', detail: 'detailed',
    })
    expect(pageMessage('project.42')).toEqual({ type: 'page', page: 'project.42', title: 'Project 42' })
  })

  it('uses the runtime id as title when the current destination has no live label', () => {
    expect(pageMessage('settings:team')).toEqual({ type: 'page', page: 'settings:team', title: 'settings:team' })
  })

  it('never sends a route, URL, sentence, or malformed runtime id as the current page', () => {
    for (const unsafe of ['/settings', 'https://example.com/project/42', 'project 42', '-project', 'x'.repeat(65)]) {
      expect(currentPageInfo(unsafe)).toEqual({ page: 'home', title: 'Home' })
      expect(pageMessage(unsafe)).toEqual({ type: 'page', page: 'home', title: 'Home' })
      expect(startMessage('en', unsafe, 'short').page).toBe('home')
    }
  })
})

describe('the server\'s answer to a memory proposal', () => {
  const id = 'a'.repeat(32)
  const entry = (status: MemoryProposalEntry['status']): MemoryProposalEntry =>
    ({ type: 'memory_proposal', request_id: id, content: 'Prefers short answers', kind: 'user_fact', redacted: false, operation: 'add', status })

  it('moves an open proposal to the answered status', () => {
    for (const open of ['pending', 'saving', 'discarding'] as const) {
      expect(applyMemoryResult([entry(open)], id, 'saved')[0].status).toBe('saved')
    }
    expect(applyMemoryResult([entry('saving')], id, 'expired')[0].status).toBe('expired')
  })

  it('never changes a proposal that already has its answer', () => {
    for (const done of ['saved', 'discarded', 'expired', 'unavailable', 'failed'] as const) {
      expect(applyMemoryResult([entry(done)], id, 'expired')[0].status).toBe(done)
    }
  })

  it('leaves other proposals alone', () => {
    const other = { ...entry('pending'), request_id: 'b'.repeat(32) }
    const [first, second] = applyMemoryResult([entry('saving'), other], id, 'saved')
    expect([first.status, second.status]).toEqual(['saved', 'pending'])
  })
})

describe('the background tasks the panel lets the visitor stop', () => {
  const job: BackgroundTask = { id: 'task-1', label: 'Search the project docs' }

  it('lists a task when the server says it is working, and drops it when it succeeds, fails or is cancelled', () => {
    const listed = applyBackgroundTask([], { kind: 'working', id: 'task-1', topic: 'Search the project docs' })
    expect(listed).toEqual([job])
    expect(applyBackgroundTask(listed, { kind: 'success', id: 'task-1' })).toEqual([])
    expect(applyBackgroundTask(listed, { kind: 'failure', id: 'task-1', message: 'Cancelled.' })).toEqual([])
  })

  it('labels a task with no topic, and lists each task once', () => {
    expect(applyBackgroundTask([], { kind: 'working', id: 'task-2' })).toEqual([{ id: 'task-2', label: 'Background task' }])
    const once = applyBackgroundTask([job], { kind: 'working', id: 'task-1', topic: 'Again' })
    expect(once).toEqual([job])
  })

  it('leaves the list alone for other events, an end with no id or another id, and an id the server would refuse', () => {
    for (const event of [
      { kind: 'success' as const }, { kind: 'failure' as const, id: 'task-9' }, { kind: 'thinking' as const, id: 'task-1' },
      { kind: 'waiting' as const, message: 'x' }, { kind: 'working' as const, id: 'bad id' }, { kind: 'working' as const, id: '/etc' },
    ]) {
      expect(applyBackgroundTask([job], event)).toEqual([job])
    }
  })

  it('never lists more than the cap', () => {
    let tasks: BackgroundTask[] = []
    for (let n = 0; n < MAX_BACKGROUND_TASKS + 3; n++) tasks = applyBackgroundTask(tasks, { kind: 'working', id: `task-${n}` })
    expect(tasks).toHaveLength(MAX_BACKGROUND_TASKS)
  })

  it('stops one task with a message that holds only its id', () => {
    expect(cancelTaskMessage('task-1')).toEqual({ type: 'cancel_task', id: 'task-1' })
  })

  it('pauses, resumes and switches durable work with messages that hold only what the server checks', () => {
    expect(pauseTaskMessage('task-1')).toEqual({ type: 'pause_task', id: 'task-1' })
    expect(resumeTaskMessage('task-1')).toEqual({ type: 'resume_task', id: 'task-1' })
    expect(workSettingsMessage(true)).toEqual({ type: 'work_settings', enabled: true })
  })

  it('replaces the list from the server task_list: unfinished tasks only, paused ones kept, bad items dropped', () => {
    const item = (id: string, state: string) => ({ id, title: `Job ${id}`, state, progress: 0, reason: null })
    expect(backgroundTasksFromList([
      item('task-1', 'running'), item('task-2', 'paused'), item('task-3', 'completed'), item('task-4', 'cancelled'),
      item('task-5', 'failed'), item('bad id', 'running'), 'junk',
    ])).toEqual([
      { id: 'task-1', label: 'Job task-1', state: 'running' }, { id: 'task-2', label: 'Job task-2', state: 'paused' },
    ])
    expect(backgroundTasksFromList([])).toEqual([])
  })
})

describe('pending cards (TASK-03, #174)', () => {
  const NOW = 1_700_000_000
  const item = (id: string, over: Record<string, unknown> = {}) => ({
    id: `p-${id.repeat(32)}`, task_id: `t-${id.repeat(32)}`, reason: 'confirmation', action: 'Archive the old reports', risk: 'low',
    expires_at: NOW + 3600, token: `token-${id.repeat(16)}`, ...over,
  })

  it('replaces the task cards from each snapshot and keeps the approval cards', () => {
    const approval = pendingWithApproval([], { request_id: 'c'.repeat(32), tool_label: 'Delete the draft', risk: 'high', expires_at: NOW + 120 })
    const one = pendingFromSnapshot(approval, [item('a'), item('b'), 'junk'], NOW)
    expect(one.map(card => [card.kind, card.reason])).toEqual([['approval', 'approval'], ['task', 'confirmation'], ['task', 'confirmation']])
    const two = pendingFromSnapshot(one, [item('b')], NOW)  // 'a' was answered: it goes, with no "Expired"
    expect(two.map(card => card.id)).toEqual(['c'.repeat(32), `p-${'b'.repeat(32)}`])
  })

  it('keeps an item that left the list because its time ran out, marked expired, until dismissed', () => {
    const first = pendingFromSnapshot([], [item('a', { expires_at: NOW + 30 })], NOW)
    const after = pendingFromSnapshot(first, [], NOW + 31)
    expect(after).toHaveLength(1)
    expect(after[0]).toMatchObject({ expired: true, reason: 'confirmation' })
    expect(pendingFromSnapshot(after, [], NOW + 32)[0].expired).toBe(true)  // stays across later snapshots
  })

  it('sends a task answer with the item token and a tool approval as approval_answer, and nothing for a card it cannot answer', () => {
    const task: PendingCard = { kind: 'task', id: 'p-1', reason: 'input', action: 'Name?', risk: 'low', expires_at: NOW, token: 'tok-tok-tok-tok-tok' }
    expect(pendingAnswerMessage(task, { text: 'blue' })).toEqual({ type: 'pending_answer', id: 'p-1', token: 'tok-tok-tok-tok-tok', answer: { text: 'blue' } })
    expect(pendingAnswerMessage({ ...task, token: undefined }, { text: 'blue' })).toBeNull()
    const tool: PendingCard = { kind: 'approval', id: 'c'.repeat(32), reason: 'approval', action: 'Delete', risk: 'high', expires_at: NOW }
    expect(pendingAnswerMessage(tool, { approved: false })).toEqual({ type: 'approval_answer', request_id: 'c'.repeat(32), approved: false })
    expect(pendingAnswerMessage(tool, { text: 'yes' })).toBeNull()
  })
})

describe('the abuse-cap messages', () => {
  it('words rate_limited and turn_limit in plain sentences, whatever the server text says', () => {
    expect(errorMessage('rate_limited', 'x')).toMatch(/too many conversations from here\. Try again later\.$/)
    expect(endedText('turn_limit')).toBe('This conversation reached its turn limit. Start again to keep talking.')
    expect(endedText('whatever')).toBe('The conversation has ended.')
  })
  it('lets the visitor retry a rate limit later', () => {
    expect(NO_RETRY_CODES).not.toContain('rate_limited')
  })
})
