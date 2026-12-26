import type { Page } from '@playwright/test'
import { test, expect } from './helpers'

// Help with the page: "what's left to fill in?" and "read this to me". No backend, no key.

type Snapshot = {
  fields?: { label: string; missing?: true; target?: string }[]
  passages?: { label?: string; text: string; visible: boolean; earlier?: true; cut?: true }[]
}

/** What the lab's snapshot button shows. */
async function snapshot(page: Page): Promise<Snapshot> {
  await page.getByRole('button', { name: 'Snapshot what the model sees' }).click()
  const text = await page.getByLabel('Page snapshot').textContent()
  return JSON.parse(text!.slice(text!.indexOf('{'))) as Snapshot
}

test('the lab: required fields still empty, never a value or whether an optional one was filled', async ({ page }) => {
  await page.goto('/lab.html')
  // The lab's own switches are fields too, outside the form: so each of these says which form it is in.
  const own = (s: Snapshot) => s.fields!.filter(f => ['Name', 'Email', 'Phone (optional)'].includes(f.label))
  const start = await snapshot(page)
  expect(own(start)).toEqual([
    { label: 'Name', kind: 'text', required: true, missing: true, target: 'lab-name', form: 'Sample sign-up' },
    { label: 'Email', kind: 'email address', required: true, missing: true, target: 'lab-email', form: 'Sample sign-up' },
    { label: 'Phone (optional)', kind: 'phone number', form: 'Sample sign-up' },
  ])
  await page.getByLabel('Name', { exact: true }).fill('Ada')
  await page.getByLabel('Phone (optional)').fill('5550100')
  const after = await snapshot(page)
  expect(own(after)[0]).toEqual({ label: 'Name', kind: 'text', required: true, target: 'lab-name', form: 'Sample sign-up' })
  expect(own(after)[2]).toEqual(own(start)[2])
  expect(JSON.stringify(after)).not.toMatch(/Ada|5550100|Password|Card number|Private notes|hunter2/)
})

test('the lab: a marked passage is read from where the visitor has scrolled to, without its private line', async ({ page }) => {
  await page.goto('/lab.html')
  const box = page.getByRole('region', { name: 'What happens next' })
  await box.scrollIntoViewIfNeeded()
  const top = (await snapshot(page)).passages![0]
  expect(top).toMatchObject({ label: 'What happens next', visible: true, cut: true })
  expect(top.text).toMatch(/^We send a receipt.*\nStep 1\./)
  expect(top.earlier).toBeUndefined()
  await box.evaluate(e => { e.scrollTop = e.scrollHeight })
  const end = (await snapshot(page)).passages![0]
  expect(end).toMatchObject({ earlier: true })
  expect(end.text).toMatch(/You can close this page now\.$/)
  expect(end.cut).toBeUndefined()
  expect(JSON.stringify([top, end])).not.toContain('REF-20417')
})

test('asked out loud: the simulated voice names what is left, then reads the passage', async ({ page }) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const box = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(box).toBeEnabled()
  await page.getByLabel('Name', { exact: true }).fill('Ada')
  await page.waitForTimeout(1500) // the snapshot settles (600 ms), then the socket's own debounce (400 ms)
  await box.fill('What do I still need to fill in?')
  await box.press('Enter')
  await expect(panel).toContainText('Still to fill in: Email.')
  await box.fill('Read this to me')
  await box.press('Enter')
  await expect(panel).toContainText('We send a receipt to your email', { timeout: 15_000 })
})

/** The demo app with a socket that records what it is sent. */
async function converse(page: Page) {
  const pages: Snapshot[] = []
  await page.routeWebSocket(/\/api\/v1\/voice\/live/, ws => {
    ws.onMessage(raw => {
      if (typeof raw !== 'string') return
      const message = JSON.parse(raw) as { type: string; key?: string; data?: Snapshot }
      if (message.type === 'context' && message.key === 'page' && message.data) pages.push(message.data)
      if (message.type === 'start') ws.send(JSON.stringify({ type: 'ready', limitSeconds: 600 }))
    })
  })
  await page.goto('/#home')
  await page.evaluate(() => {
    const main = document.querySelector('main')!
    main.insertAdjacentHTML('beforeend', `<article data-otto-readable="Terms">${Array.from({ length: 60 }, (_, i) => `<p>Clause ${i}. ${'These are plain words about the service. '.repeat(6)}</p>`).join('')}</article>`)
  })
  await page.getByRole('button', { name: 'Talk to Otto' }).first().dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  await expect.poll(() => pages.length).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  return pages
}

test('live: the passage follows the scroll, and nothing is sent again when nothing changed', async ({ page }) => {
  const pages = await converse(page)
  expect(pages.at(-1)!.fields).toBeUndefined() // includeFields is off in the demo
  const clause = page.getByText('Clause 30.')
  await clause.evaluate(e => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await expect.poll(() => pages.at(-1)!.passages?.[0]?.text).toMatch(/^Clause (29|30)\./)
  expect(pages.at(-1)!.passages![0]).toMatchObject({ label: 'Terms', visible: true, earlier: true, cut: true })
  await page.waitForTimeout(1500)
  const sent = pages.length
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      document.body.dispatchEvent(new Event('input', { bubbles: true }))
      document.dispatchEvent(new Event('scroll'))
    })
    await page.waitForTimeout(700)
  }
  await page.waitForTimeout(1000)
  expect(pages.length).toBe(sent)
})

test('a field in a disabled fieldset is not listed; one in its legend is', async ({ page }) => {
  await page.goto('/lab.html')
  await page.evaluate(() => document.querySelector('#lab-form')!.insertAdjacentHTML('beforeend',
    '<fieldset disabled><legend><input aria-label="In the legend"></legend><input aria-label="Switched off" required></fieldset>'))
  const labels = (await snapshot(page)).fields!.map(f => f.label)
  expect(labels).toContain('In the legend')
  expect(labels).not.toContain('Switched off')
})
