import { test, expect } from './helpers'
import type { Page } from '@playwright/test'

// Keeping an answer: the panel's copy buttons, and the questions it offers first (site.json `suggestions`).

const openPanel = async (page: Page) => {
  await page.goto('/lab.html')
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  return panel
}
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText())

test('the visitor copies a card, its code and the conversation; nothing is offered before there is something to copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const panel = await openPanel(page)
  // The site map's own questions, before the first message.
  await expect(panel.getByRole('list', { name: 'Suggested questions' }).getByRole('button')).toHaveText(['What can this app do?', 'Take me to Features', 'Show me a message'])
  await expect(panel.getByRole('button', { name: /^Copy/ })).toHaveCount(0)

  const box = panel.getByRole('textbox', { name: 'Type a question instead' })
  await box.fill('How do I install it? Show me a card')
  await box.press('Enter')
  const card = panel.getByRole('article', { name: 'Card: Install the kit' })
  await card.getByRole('button', { name: 'Copy code: Install the kit' }).click()
  await expect(card.getByRole('status')).toHaveText('Copied.')
  const code = await clipboard(page)
  expect(code).toContain('npm ci')
  expect(code).not.toContain('Install the kit')

  // By keyboard, and a full-size target.
  const whole = card.getByRole('button', { name: 'Copy card: Install the kit' })
  expect((await whole.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await whole.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => clipboard(page)).toMatch(/^Install the kit\n\n[\s\S]+npm ci/)

  await panel.getByRole('button', { name: 'Copy conversation' }).click()
  await expect.poll(() => clipboard(page)).toMatch(/^You: How do I install it\? Show me a card\n\n/)
  expect(await clipboard(page)).toContain('Otto showed a card:\nInstall the kit')
})

test('a clipboard the browser refuses is said plainly', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new DOMException('denied', 'NotAllowedError') } } }))
  const panel = await openPanel(page)
  const box = panel.getByRole('textbox', { name: 'Type a question instead' })
  await box.fill('Show me a card')
  await box.press('Enter')
  await panel.getByRole('button', { name: /^Copy card/ }).first().click()
  await expect(panel.getByText("Couldn't copy")).toBeVisible()
})
