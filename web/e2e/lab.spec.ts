import { test, expect } from './helpers'

test('the lab loads with no console errors', async ({ page }) => {
  await page.goto('/lab.html')
  await expect(page.getByRole('heading', { name: 'Otto lab' })).toBeVisible()
})

test('barge-in stops Otto mid-speech and the server log records it', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  // The dock button sits under the lab's <main> in this layout, so click it by event, not by pointer.
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()

  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled() // after the simulated connect and ready
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const stop = panel.getByRole('button', { name: 'Stop talking' }) // only shown while status is speaking
  await expect(stop).toBeVisible()
  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('reply:')

  await page.getByRole('button', { name: /^Barge in/ }).click()

  await expect(stop).toBeHidden() // speech stopped, state left speaking
  await expect(log).toContainText('interrupted (the server heard the visitor)')
  await expect(log).not.toContainText('Otto is not speaking')
  await expect(log).not.toContainText('turn_complete') // it was cut off, not finished
})

test('the server tells Otto how things are going: a permission request reaches the page and is announced (#58)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  await page.getByRole('button', { name: 'Server: asks permission' }).click()
  // The question reaches the page through the whole path (wire, check, Otto's event, his judgement) and is said to screen
  // readers, even in a conversation, where his own voice keeps the gestures.
  await expect(page.locator('.otto-sr').filter({ hasText: 'May I send this for you?' })).toHaveCount(1)
  // And in the panel as visible text, for a visitor who sees Otto but does not use a screen reader.
  await expect(panel.getByText('May I send this for you?')).toBeVisible()
  // The other answers and a job's start and end are accepted without error (the lab fails a test on any console error).
  for (const name of ['Server: permission denied', 'Server: a long job starts', 'Server: the job succeeds']) {
    await page.getByRole('button', { name }).click()
  }
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('avatar: {"kind":"success","id":"lab-job"')
})

test('the model hears what the app is busy with, only while a conversation is open', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  const ask = page.getByRole('button', { name: "What the server knows of the app's tasks" })
  const newest = page.locator('#lab-server + ol li').first()
  // No conversation yet: a task that runs and ends stays in the browser.
  await page.getByRole('button', { name: 'A 1 s task, then success' }).click()
  await page.waitForTimeout(1200)
  await ask.click()
  await expect(newest).toHaveText(/app tasks: null$/)

  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  // Opening the conversation sends what the browser already knew: that task, ended.
  await expect(async () => { await ask.click(); await expect(newest).toHaveText(/"outcome":"succeeded".*"message":"The lab task finished."/, { timeout: 250 }) }).toPass()
  // A task that is still running, then fails (sends are debounced, so poll).
  await page.getByRole('button', { name: 'A 3 s task, then failure' }).click()
  await expect(async () => { await ask.click(); await expect(newest).toContainText('"outcome":"running"', { timeout: 250 }) }).toPass()
  await expect(async () => { await ask.click(); await expect(newest).toHaveText(/"outcome":"failed".*"message":"The lab task failed."/, { timeout: 250 }) }).toPass({ timeout: 8000 })
  await expect(newest).toContainText('"running":[]')
})



test('a memory proposal is saved only after the visitor presses Save', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()

  await input.fill('Remember that I prefer concise answers')
  await panel.getByRole('button', { name: 'Send' }).click()
  const request = panel.getByRole('article', { name: 'Memory request' })
  await expect(request).toContainText('I prefer concise answers')
  await request.getByRole('button', { name: 'Save' }).click()
  await expect(request).toContainText('Saved to this app profile.')

  await input.fill('Remember that I like green tea')
  await panel.getByRole('button', { name: 'Send' }).click()
  const second = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'I like green tea' })
  await expect(second).toBeVisible()
  await second.getByRole('button', { name: 'Not now' }).click()
  await expect(second).toContainText('Not saved.')

  const server = page.getByRole('region', { name: 'Simulated server' })
  await expect(server).toContainText('memory: saved')
  await expect(server).toContainText('memory: discarded')

  // An update and a forget read as what they do; a forget never offers "Save".
  await input.fill('Update that I prefer detailed answers')
  await panel.getByRole('button', { name: 'Send' }).click()
  const update = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'Update this memory' })
  await expect(update.getByRole('button', { name: 'Update' })).toBeVisible()
  await update.getByRole('button', { name: 'Not now' }).click()

  await input.fill('Forget that I like green tea')
  await panel.getByRole('button', { name: 'Send' }).click()
  const forget = panel.getByRole('article', { name: 'Memory request' }).filter({ hasText: 'Forget this memory?' })
  await expect(forget).toBeVisible()
  await expect(forget.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await forget.getByRole('button', { name: 'Forget' }).click()
  await expect(forget).toContainText('Memory forgotten.')
})


test('the visitor can stop a task the server is running, and only that task goes', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  await page.getByRole('button', { name: 'Server: a long job starts' }).click()
  const running = panel.getByRole('list', { name: 'Running in the background' })
  await expect(running).toContainText('a long job')  // as text in the panel, not only in Otto's face (D-06)
  await running.getByRole('button', { name: 'Stop: a long job' }).click()
  await expect(running).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('cancelled lab-job')
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('"message":"Cancelled."')
})

test('work that needs the visitor shows as a text card and resumes on the answer (#174)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()

  // The server says a task needs the visitor: a card of words, with the buttons for its reason.
  await page.getByRole('button', { name: 'Server: a task needs your approval', exact: true }).click()
  const card = panel.getByRole('article', { name: 'Needs you: Send the weekly report' })
  await expect(card).toContainText('Needs your approval')
  await expect(card).toContainText('Risk: high.')
  await expect(card).toContainText('Answer by')
  await expect(card.getByRole('button')).toHaveText(['Approve', 'Deny'])
  await card.getByRole('button', { name: 'Approve: Send the weekly report' }).click()
  // Answering resumes the task: the card goes and the finished work arrives as a card.
  await expect(card).toHaveCount(0)
  await expect(panel).toContainText('Done: Send the weekly report.')
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('resumed lab-pending-task with {"approved":true}')

  // An input takes text.
  await page.getByRole('button', { name: 'Server: a task needs your answer' }).click()
  const ask = panel.getByRole('article', { name: /^Needs you: Which name/ })
  await ask.getByRole('textbox', { name: 'Your answer' }).fill('Ada')
  await ask.getByRole('button', { name: 'Send' }).click()
  await expect(ask).toHaveCount(0)
  await expect(panel).toContainText('Used the name "Ada".')

  // A high-risk tool's approval request uses the same card.
  await page.getByRole('button', { name: 'Server: a high-risk tool asks' }).click()
  const tool = panel.getByRole('article', { name: 'Needs you: Delete the draft' })
  await expect(tool.getByRole('button')).toHaveText(['Approve', 'Deny'])
  await tool.getByRole('button', { name: 'Deny: Delete the draft' }).click()
  await expect(tool).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Simulated server' })).toContainText('"state":"denied"')
})

test('the microphone check reports which processing the browser applied and the input level (#145)', async ({ page }) => {
  // A stand-in microphone: a steady tone whose track says echo cancellation was not applied, as a webview may.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const destination = context.createMediaStreamDestination()
      gain.gain.value = 0.3
      oscillator.connect(gain).connect(destination)
      oscillator.start()
      const track = destination.stream.getAudioTracks()[0]
      track.getSettings = () => ({ echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48000 })
      return destination.stream
    }
  })
  await page.goto('/lab.html')
  await page.getByRole('button', { name: 'Check my microphone' }).click()
  const result = page.getByRole('status', { name: 'Microphone check result' })
  await expect(result).toContainText('echoCancellation: NOT applied')
  await expect(result).toContainText('noiseSuppression: on, as asked')
  await expect(result).toContainText('channels: 1, sample rate: 48000')
  await expect(result).toContainText(/level over \d+ frames: average [\d.]+, peak [\d.]+/, { timeout: 8000 })
  await expect(result).not.toContainText('No signal')
})


test('a phone AR spot saved before the removal is forgotten when Otto loads (D-44)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.evaluate(() => {
    localStorage.setItem('otto-kit:ar-placement', '{"v":1,"handle":"0b6a2d1e-6c1f-4a8e-9d55-0d2b7c9e1f00","mode":"surface","savedAt":1}')
    localStorage.setItem('otto-kit:keep-me', 'yes')
  })
  await page.getByLabel('Use the real Otto').check()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('otto-kit:ar-placement'))).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem('otto-kit:keep-me'))).toBe('yes')
})

test('the page reports a turn back to the server: playback start and finish, and an action it refused (D-38)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('telemetry playback_started')
  await expect(log).toContainText('turn_complete', { timeout: 15_000 })
  await expect(log).toContainText('telemetry playback_finished') // after the last chunk has played, not when it arrived

  await page.getByRole('button', { name: 'Voice: start a task the page never offered' }).click()
  await expect(log).toContainText('telemetry action_rejected')
})

// What Otto wears reaches the robot from every source. The robot is an aria-hidden canvas, so the test reads the text hook
// `data-worn` that OttoRobot puts on its root from the `worn` prop it hands the scene.
test.describe('what Otto wears', () => {
  type Lab = { __ottoLab: { avatar: (event: Record<string, unknown>) => boolean } }
  const openFull = async (page: import('@playwright/test').Page) => {
    await page.goto('/lab.html')
    await page.getByLabel('Use the real Otto').check()
    await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
    const panel = page.getByRole('region', { name: 'Voice guide' })
    await panel.getByRole('button', { name: 'Start talking' }).click()
    await panel.getByRole('button', { name: 'Use text only' }).click()
    await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
    return panel
  }
  const worn = (page: import('@playwright/test').Page) => page.locator('.otto-robot[data-worn]').first()
  const send = (page: import('@playwright/test').Page, event: Record<string, unknown>) =>
    page.evaluate(e => (window as unknown as Lab).__ottoLab.avatar(e), event)
  // An open conversation puts the headset on by itself (contextual props); a slot the avatar sets, even to null, beats that.
  const LIVE = 'eyes:headsetMic head:none neck:none'

  test('an avatar prop event puts a prop on, takes it off, and an invalid one changes nothing', async ({ page }) => {
    await openFull(page)
    await expect(worn(page)).toHaveAttribute('data-worn', LIVE)
    expect(await send(page, { kind: 'prop', slot: 'eyes', prop: 'sunglasses' })).toBe(true)
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:sunglasses head:none neck:none')
    // A wrong slot for the prop, an unknown name, an unknown slot: nothing moves.
    for (const bad of [{ slot: 'head', prop: 'sunglasses' }, { slot: 'eyes', prop: 'lasers' }, { slot: 'feet', prop: 'bowTie' }, { slot: 'neck', prop: 7 }]) {
      await send(page, { kind: 'prop', ...bad })
    }
    // A valid event after the bad ones lands, so the bad ones were handled (not still in flight).
    await send(page, { kind: 'prop', slot: 'neck', prop: 'bowTie' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:sunglasses head:none neck:bowTie')
    await send(page, { kind: 'prop', slot: 'eyes', prop: null })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:none head:none neck:bowTie')
  })

  test('the avatar overlay wins on the slot it sets and the host\'s other slots stay', async ({ page }) => {
    await openFull(page)
    const wears = page.locator('fieldset', { has: page.getByText('Wears', { exact: true }) })
    await wears.locator('label', { hasText: /^eyes / }).locator('select').selectOption('roundGlasses')
    await wears.locator('label', { hasText: /^head / }).locator('select').selectOption('crown')
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:roundGlasses head:crown neck:none')
    await send(page, { kind: 'prop', slot: 'eyes', prop: 'monocle' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:crown neck:none')
    // The host changes another slot: the overlay still holds its own.
    await wears.locator('label', { hasText: /^neck / }).locator('select').selectOption('scarf')
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:crown neck:scarf')
    // The overlay takes off a slot the host set.
    await send(page, { kind: 'prop', slot: 'head', prop: null })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:monocle head:none neck:scarf')
  })

  test('the event still lands while Otto is talking', async ({ page }) => {
    const panel = await openFull(page)
    await panel.getByRole('textbox', { name: 'Type a question instead' }).fill('What can you do?')
    await panel.getByRole('button', { name: 'Send' }).click()
    await expect(panel.getByRole('button', { name: 'Stop talking' })).toBeVisible() // speaking
    await send(page, { kind: 'prop', slot: 'head', prop: 'partyHat' })
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:headsetMic head:partyHat neck:none')
  })

  // Asleep is only seen on the lab's own robot (the real Otto's status is not reported there), so this one goes onto the
  // host's bus: the same express event the avatar message becomes (toOttoEvents), handled by the same useAwareness path.
  test('the event still lands while Otto is asleep', async ({ page }) => {
    await page.goto('/lab.html')
    await page.getByRole('button', { name: 'Sleep now' }).click()
    await expect(page.locator('strong[role="status"]')).toHaveText('asleep')
    await page.evaluate(() => (window as unknown as { __ottoLab: { notify: (e: unknown) => void } }).__ottoLab
      .notify({ type: 'express', importance: 'minor', topic: 'prop', data: { slot: 'neck', prop: 'scarf' } }))
    await expect(page.locator('strong[role="status"]')).toHaveText('asleep') // still asleep: the prop did not wake him
    await expect(worn(page)).toHaveAttribute('data-worn', 'eyes:none head:none neck:scarf')
  })
})

test('a reply the visitor stops after the server finished it reports no playback_finished (D-38)', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()

  const log = page.getByRole('region', { name: 'Simulated server' })
  await expect(log).toContainText('telemetry playback_started')
  // The fake server sends audio faster than real time, so turn_complete arrives while speech is still queued.
  await expect(log).toContainText('turn_complete', { timeout: 15_000 })
  await panel.getByRole('button', { name: 'Stop talking' }).click()
  await page.waitForTimeout(600) // the flush and any late report have happened by now
  await expect(log).not.toContainText('telemetry playback_finished')
})
