// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VoiceAssistant, { CopyButtons, VoiceCard } from './VoiceAssistant'
import { COPY_NOTES } from './clipboard'
import { transcriptText } from './session/wording'
import { SITE_MAP } from '../otto.config'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement, root: Root
const clipboard = (writeText: ((text: string) => Promise<void>) | null) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText ? { writeText } : undefined })
const render = (node: React.ReactNode) => act(() => root.render(node))
const press = async (name: string) => {
  const button = [...host.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)
  if (!button) throw new Error(`no button "${name}"`)
  await act(async () => { button.click() })
}
const status = () => host.querySelector('.voice-assistant__copy [role=status]')!.textContent

beforeEach(() => { host = document.body.appendChild(document.createElement('div')); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.useRealTimers(); Reflect.deleteProperty(navigator, 'clipboard') })

const CARD = { title: 'Install', body: 'Run this <b>once</b>.', code: 'npm ci\n\tnpm test', followUps: ['Why?'] }

describe('copying a card', () => {
  it('copies the code alone, or the whole card as plain text, only on a press, and says so', async () => {
    const write = vi.fn(async () => {})
    clipboard(write)
    render(<VoiceCard card={CARD} onAsk={() => {}} />)
    expect(write).not.toHaveBeenCalled()
    expect(status()).toBe('')
    await press('Copy code: Install')
    expect(write).toHaveBeenLastCalledWith('npm ci\n\tnpm test')
    expect(status()).toBe(COPY_NOTES.done)
    await press('Copy card: Install')
    expect(write).toHaveBeenLastCalledWith('Install\n\nRun this <b>once</b>.\n\nnpm ci\n\tnpm test')
    expect(host.querySelector('b')).toBeNull()
  })

  it('has no code button without code', () => {
    render(<VoiceCard card={{ title: 'T', body: 'b' }} onAsk={() => {}} />)
    expect([...host.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Copy card'])
  })

  it.each([['missing', null], ['refused', async () => { throw new DOMException('no', 'NotAllowedError') }]] as const)('a %s clipboard says what to do instead', async (_, write) => {
    clipboard(write)
    render(<VoiceCard card={CARD} onAsk={() => {}} />)
    await press('Copy card: Install')
    expect(status()).toBe(COPY_NOTES.failed)
  })

  it('"Copied." goes after a while; pressing again puts new words there, so they are announced again', async () => {
    vi.useFakeTimers()
    clipboard(async () => {})
    render(<CopyButtons items={[{ label: 'Copy conversation', text: 'x' }]} />)
    await press('Copy conversation')
    const first = host.querySelector('[role=status] > span')
    await press('Copy conversation')
    expect(host.querySelector('[role=status] > span')).not.toBe(first)
    act(() => { vi.advanceTimersByTime(4000) })
    expect(status()).toBe('')
  })
})

describe('the conversation as text', () => {
  it('names who said what, in order, with cards as text', () => {
    expect(transcriptText([
      { role: 'user', text: 'How do I install it? ' }, { role: 'assistant', text: 'Here is how.' }, { role: 'card', text: 'Install', card: CARD },
    ])).toBe('You: How do I install it?\n\nOtto: Here is how.\n\nOtto showed a card:\nInstall\n\nRun this <b>once</b>.\n\nnpm ci\n\tnpm test')
  })
})

describe('the panel', () => {
  const none = () => {}
  const assistant = (over: object) => ({
    status: 'listening', transcript: [], error: '', errorCode: '', endedMessage: '', actions: [], micMuted: false, micSilent: false, micNote: '', micReady: false,
    levelRef: { current: 0 }, consent: 'text', consentAsked: false, talkMode: 'push', talking: false, answerLength: 'short', limitWarning: false, waking: false,
    memoryProposals: [], memoryAvailable: false, memoryEnabled: false, memoryItems: [], memoryManageResult: null, backgroundTasks: [], pendingCards: [],
    workAvailable: false, workEnabled: false, contextUsage: null, handoffOptions: null, handoffResult: null, handoffSaving: false, turnPhase: 'idle', canRepeat: false,
    sendText: none, ...over,
  }) as unknown as React.ComponentProps<typeof VoiceAssistant>['assistant']
  const chips = () => [...host.querySelectorAll('[aria-label="Suggested questions"] button')].map(b => b.textContent)

  it("offers the site map's questions for the page, and none when it lists none", () => {
    render(<VoiceAssistant assistant={assistant({})} onClose={none} page="home" />)
    expect(chips()).toEqual(SITE_MAP.suggestions('home'))
    const asked = vi.spyOn(SITE_MAP, 'suggestions').mockImplementation(page => (page === 'shop' ? ['Is it in stock?'] : []))
    render(<VoiceAssistant assistant={assistant({})} onClose={none} page="shop" />)
    expect(asked).toHaveBeenLastCalledWith('shop')
    expect(chips()).toEqual(['Is it in stock?'])
    render(<VoiceAssistant assistant={assistant({})} onClose={none} page="empty" />)
    expect(host.querySelector('[aria-label="Suggested questions"]')).toBeNull()
  })

  it('offers "Copy conversation" only once there is one, also after it ended', async () => {
    const write = vi.fn(async () => {})
    clipboard(write)
    render(<VoiceAssistant assistant={assistant({})} onClose={none} />)
    expect(host.textContent).not.toContain('Copy conversation')
    render(<VoiceAssistant assistant={assistant({ status: 'ended', transcript: [{ id: 1, role: 'user', text: 'Hi' }, { id: 2, role: 'assistant', text: 'Hello.' }] })} onClose={none} />)
    await press('Copy conversation')
    expect(write).toHaveBeenCalledWith('You: Hi\n\nOtto: Hello.')
  })
})
