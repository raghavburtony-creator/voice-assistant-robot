import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect } from './helpers'

// Otto himself, for the hearing and speech profiles (D-47 phase 1, issue 281). The voice server is faked at the socket; the
// page counts what it does with sound through spies set before any page script runs: sound cues (an oscillator each),
// microphone requests, and speech playback (an audio buffer source each). A profile is on from the start of the visit,
// the way a reload in this visit keeps it (this tab's storage), so the whole conversation runs under it.

const A11Y_KEY = 'otto-kit:a11y'

declare global {
  interface Window { __cues: number; __mic: number; __played: number; __speak: (on: boolean) => void }
}

/** Runs in the page before any script: counts cues, microphone requests and playback; with `fake`, a microphone whose loudness the test controls. */
const spies = (fake: boolean) => {
  window.__cues = 0; window.__mic = 0; window.__played = 0
  const osc = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function (this: AudioContext) { window.__cues++; return osc.call(this) }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: [number?, number?, number?]) { window.__played++; return start.apply(this, args) }
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    window.__mic++
    if (!fake) return real(constraints)
    // A tone through a gain the test turns up and down: speech, and silence. Made with the real oscillator: not a cue.
    const context = new AudioContext()
    const tone = osc.call(context), gain = context.createGain(), out = context.createMediaStreamDestination()
    gain.gain.value = 0
    tone.frequency.value = 220
    tone.connect(gain).connect(out)
    tone.start()
    void context.resume()
    window.__speak = on => { gain.gain.value = on ? 0.6 : 0 }
    return out.stream
  }
}

async function withProfile(page: Page, ...ids: { id: string; optional?: string[] }[]) {
  await page.addInitScript(([key, value]) => { if (value) sessionStorage.setItem(key, value) }, [A11Y_KEY, ids.length ? JSON.stringify(ids.map(i => ({ id: i.id, optional: i.optional ?? [] }))) : ''])
}

type Fake = {
  say(body: object): void
  audio(seconds: number): void
  sent: Record<string, unknown>[]
  binary: number[]
  ended(): number
}

/** Fakes the voice server: answers `start`, records what the page sends. */
async function server(page: Page, { fakeMic = false } = {}): Promise<Fake> {
  await page.addInitScript(spies, fakeMic)
  let socket: WebSocketRoute | null = null
  const sent: Record<string, unknown>[] = []
  const binary: number[] = []
  await page.routeWebSocket(/\/api\/v1\/voice\/live/, ws => {
    socket = ws
    ws.onMessage(raw => {
      if (typeof raw !== 'string') { binary.push(Date.now()); return }
      const m = JSON.parse(raw) as Record<string, unknown>
      sent.push(m)
      if (m.type === 'start') ws.send(JSON.stringify({ type: 'ready', limitSeconds: 600 }))
    })
  })
  return {
    say: body => socket!.send(JSON.stringify(body)),
    // 24 kHz, 16-bit, silent: long enough to still be playing a moment later.
    audio: seconds => socket!.send(Buffer.alloc(Math.round(24_000 * 2 * seconds))),
    sent, binary,
    ended: () => sent.filter(m => m.type === 'mic_off').length,
  }
}

const cues = (page: Page) => page.evaluate(() => window.__cues)
const played = (page: Page) => page.evaluate(() => window.__played)
const micRequests = (page: Page) => page.evaluate(() => window.__mic)

async function openPanel(page: Page) {
  await page.goto('/#features')
  await page.getByRole('button', { name: 'Talk to Otto' }).first().dispatchEvent('click')
  return page.getByRole('region', { name: 'Voice guide' })
}

const statusLine = (page: Page) => page.locator('.voice-assistant__status')

test('deaf: a whole conversation without a microphone or a sound cue, with captions and a visible status for every state', async ({ page }) => {
  await withProfile(page, { id: 'deaf' })
  const srv = await server(page)
  const panel = await openPanel(page)

  // Text mode: the microphone is not asked about, and the session starts as text.
  await expect(panel.getByRole('region', { name: 'Use your microphone?' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Start typing' }).click()
  const typing = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(typing).toBeEnabled()
  await expect(typing).toBeFocused() // the typing box is first
  await expect(statusLine(page)).toHaveAttribute('data-state', 'listening')
  await expect(statusLine(page).locator('svg')).toHaveCount(1) // text plus an icon

  // Text in: Thinking.
  await typing.fill('What can Otto do here?')
  await typing.press('Enter')
  await expect.poll(() => srv.sent.find(m => m.type === 'text')).toMatchObject({ text: 'What can Otto do here?' })
  await expect(statusLine(page)).toHaveAttribute('data-state', 'thinking')
  await expect(statusLine(page)).toContainText('Thinking')

  // Captions out, as he says it: the first words are on screen before the rest arrive.
  srv.say({ type: 'transcript', role: 'assistant', text: 'He shows you around' })
  const log = panel.getByRole('list', { name: 'Conversation' })
  await expect(log).toContainText('He shows you around')
  await expect(statusLine(page)).toHaveAttribute('data-state', 'answering')
  await expect(statusLine(page)).toContainText('Answering')
  srv.say({ type: 'transcript', role: 'assistant', text: ' and answers by text.' })
  await expect(log).toContainText('He shows you around and answers by text.')

  // Done, with the next step said in words.
  srv.say({ type: 'turn_complete' })
  await expect(statusLine(page)).toHaveAttribute('data-state', 'done')
  await expect(statusLine(page)).toContainText('type below')

  // A second turn works the same way, and the answer stays in the log.
  await typing.fill('Thanks')
  await typing.press('Enter')
  await expect(statusLine(page)).toHaveAttribute('data-state', 'thinking')
  srv.say({ type: 'transcript', role: 'assistant', text: 'You are welcome.' })
  srv.say({ type: 'turn_complete' })
  await expect(statusLine(page)).toHaveAttribute('data-state', 'done')
  await expect(log).toContainText('You are welcome.')

  // The server learns what is switched on (ids only).
  await expect.poll(() => srv.sent.findLast(m => m.type === 'context' && m.key === 'accessibility'))
    .toMatchObject({ data: { active: [{ id: 'deaf' }], behaviours: ['captions-always', 'text-mode', 'visual-status'] } })

  // An error is text plus an icon too, and the session never asked for a microphone or played a chirp.
  srv.say({ type: 'error', code: 'upstream', message: 'x' })
  await expect(statusLine(page)).toHaveAttribute('data-state', 'error')
  await expect(statusLine(page)).toContainText('stopped unexpectedly')
  await expect(statusLine(page).locator('svg')).toHaveCount(1)
  expect(await micRequests(page)).toBe(0)
  expect(await cues(page)).toBe(0)
  // Per visit only: nothing about the microphone or the talk mode was saved.
  expect(await page.evaluate(() => ['otto-kit:mic-consent', 'otto-kit:mic-talk'].filter(k => localStorage.getItem(k) !== null))).toEqual([])
})

test('control: the same conversation without a profile does play its sound cues, so the spy means something', async ({ page }) => {
  const srv = await server(page)
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  await expect.poll(() => cues(page)).toBeGreaterThan(0) // the connect chirp
  srv.say({ type: 'error', code: 'upstream', message: 'x' })
  await expect(statusLine(page)).not.toHaveAttribute('data-state', /./) // and the plain status line, as before
})

test('deaf: turning the profile off puts every setting back', async ({ page }) => {
  const srv = await server(page)
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const typing = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(typing).toBeEnabled()
  await expect(statusLine(page)).not.toHaveAttribute('data-state', /./)

  srv.say({ action: 'accessibility', apply: 'deaf', optional: [], type: 'action' })
  await expect(statusLine(page)).toHaveAttribute('data-state', 'listening')
  await expect(typing).toBeFocused()
  await expect(page.locator('html')).toHaveClass(/otto-a11y-deaf/)

  srv.say({ action: 'accessibility', clear: 'deaf', type: 'action' })
  await expect(statusLine(page)).not.toHaveAttribute('data-state', /./)
  await expect(page.locator('html')).not.toHaveClass(/otto-a11y-deaf/)
  // The visitor's own microphone choice is as it was: they chose text, and the card to change it is still there.
  await panel.getByRole('button', { name: 'Change microphone choice' }).click()
  await expect(panel.getByRole('region', { name: 'Use your microphone?' })).toBeVisible()
})

test('hard of hearing: no sound cues, captions stay scrollable, and Repeat plays the last answer again', async ({ page }) => {
  await withProfile(page, { id: 'hard-of-hearing' })
  const srv = await server(page)
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const typing = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(typing).toBeEnabled()
  expect(await cues(page)).toBe(0) // the connect chirp did not play
  await expect(statusLine(page)).toHaveAttribute('data-state', 'listening') // and a visible status takes its place

  // Nothing to repeat yet.
  await expect(panel.getByRole('button', { name: 'Repeat' })).toHaveCount(0)

  await typing.fill('What is this?')
  await typing.press('Enter')
  srv.audio(1.2)
  srv.say({ type: 'transcript', role: 'assistant', text: 'This is a demo of Otto.' })
  srv.say({ type: 'turn_complete' })
  const last = panel.getByRole('group', { name: 'Last answer' })
  await expect(last).toContainText('This is a demo of Otto.') // the last answer stays on screen
  await expect.poll(() => played(page)).toBe(1)
  await expect(statusLine(page)).toHaveAttribute('data-state', 'done', { timeout: 15_000 }) // playback over

  // Repeat: the same audio again, from what the page kept. It asks the server for nothing.
  // Context and telemetry go out on their own timers; what Repeat must not send is a turn.
  const turns = () => srv.sent.filter(m => m.type === 'text' || m.type === 'mic_off').length
  const turnsBefore = turns()
  const repeat = last.getByRole('button', { name: 'Repeat' })
  await expect(repeat).toBeEnabled()
  await repeat.click()
  await expect.poll(() => played(page)).toBe(2)
  expect(turns()).toBe(turnsBefore)
  expect(await cues(page)).toBe(0)

  // Captions: a long conversation scrolls, and a visitor who scrolled up to re-read is not pulled back down.
  for (let i = 0; i < 24; i++) {
    srv.say({ type: 'transcript', role: 'assistant', text: `Line ${i}. ` })
    srv.say({ type: 'turn_complete' })
  }
  const log = panel.getByRole('list', { name: 'Conversation' })
  await expect(log).toContainText('Line 23.')
  const scrollable = await log.evaluate(el => ({ over: getComputedStyle(el).overflowY, can: el.scrollHeight > el.clientHeight, tab: el.tabIndex }))
  expect(scrollable).toEqual({ over: 'auto', can: true, tab: 0 })
  await log.evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')) })
  srv.say({ type: 'transcript', role: 'assistant', text: 'One more line.' })
  await expect(log).toContainText('One more line.')
  expect(await log.evaluate(el => el.scrollTop)).toBe(0)
})

test('speech difficulties: a pause shorter than the longer timeout does not end the turn, and nothing is sent during it', async ({ page }) => {
  await withProfile(page, { id: 'speech-difficulties' })
  const srv = await server(page, { fakeMic: true })
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('checkbox', { name: 'Keep the microphone open' }).check()
  await panel.getByRole('button', { name: 'Allow microphone' }).click()
  await expect(panel.getByRole('button', { name: 'Mute microphone' })).toBeVisible()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeFocused() // typing is first, microphone or not
  await page.waitForTimeout(1200) // the room's level is learned before any speech counts

  await page.evaluate(() => window.__speak(true))
  await page.waitForTimeout(700)
  const spoken = srv.binary.length
  expect(spoken).toBeGreaterThan(5) // the turn is streaming
  await page.evaluate(() => window.__speak(false))
  await page.waitForTimeout(2400) // past the default 1 s end of speech, inside the patient 4 s
  expect(srv.ended()).toBe(0)
  // No barge-in: after a short gap between words, the silence is not sent, so the server has no end of speech to answer.
  expect(srv.binary.length - spoken).toBeLessThan(10)

  // He goes on, and it is still the same turn.
  await page.evaluate(() => window.__speak(true))
  await page.waitForTimeout(500)
  expect(srv.binary.length - spoken).toBeGreaterThan(8)
  expect(srv.ended()).toBe(0)

  // Then the long timeout does end it, once.
  await page.evaluate(() => window.__speak(false))
  await expect.poll(() => srv.ended(), { timeout: 8000 }).toBe(1)
})

test('control: without the profile the same short pause ends the turn', async ({ page }) => {
  const srv = await server(page, { fakeMic: true })
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('checkbox', { name: 'Keep the microphone open' }).check()
  await panel.getByRole('button', { name: 'Allow microphone' }).click()
  await expect(panel.getByRole('button', { name: 'Mute microphone' })).toBeVisible()
  await page.waitForTimeout(1200)
  await page.evaluate(() => window.__speak(true))
  await page.waitForTimeout(700)
  await page.evaluate(() => window.__speak(false))
  await expect.poll(() => srv.ended(), { timeout: 3000 }).toBe(1) // the default 1 s of silence
})

test('speech difficulties: "I\'m done" ends the turn by hand, and tap to talk switches to push-to-talk and back', async ({ page }) => {
  const srv = await server(page, { fakeMic: true })
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('checkbox', { name: 'Keep the microphone open' }).check()
  await panel.getByRole('button', { name: 'Allow microphone' }).click()
  await expect(panel.getByRole('button', { name: 'Mute microphone' })).toBeVisible()
  await expect(panel.getByRole('button', { name: "I'm done" })).toHaveCount(0) // only with the profile

  srv.say({ type: 'action', action: 'accessibility', apply: 'speech-difficulties', optional: [] })
  const done = panel.getByRole('button', { name: "I'm done" })
  await expect(done).toBeVisible()
  await page.waitForTimeout(1200)
  await page.evaluate(() => window.__speak(true))
  await page.waitForTimeout(600)
  await page.evaluate(() => window.__speak(false))
  await page.waitForTimeout(600)
  expect(srv.ended()).toBe(0)
  await done.click()
  await expect.poll(() => srv.ended(), { timeout: 1500 }).toBe(1)

  // The optional tap to talk, only when the visitor said yes: the microphone is push-to-talk until it is off again.
  srv.say({ type: 'action', action: 'accessibility', apply: 'speech-difficulties', optional: ['tap-to-talk'] })
  await expect(panel.getByRole('button', { name: 'Talk' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Mute microphone' })).toHaveCount(0)
  srv.say({ type: 'action', action: 'accessibility', clear: 'speech-difficulties' })
  await expect(panel.getByRole('button', { name: 'Mute microphone' })).toBeVisible() // the visitor's own open mic is back
  await expect(panel.getByRole('button', { name: "I'm done" })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('otto-kit:mic-talk'))).toBe('open') // the visitor's own choice, untouched by tap to talk
})
