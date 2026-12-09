import { test, expect } from './helpers'
import type { Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

const shot = { maxDiffPixelRatio: 0.02, animations: 'disabled' as const }

test('site offline replay bubbles', async ({ page, errors }) => {
  await page.route('**/api/v1/health', r => r.fulfill({ status: 502, body: 'bad gateway' }))
  await page.goto('/site.html')
  await expect.poll(() => errors.some(e => e.includes('502'))).toBe(true)
  errors.splice(0, errors.length, ...errors.filter(e => !e.includes('502 (Bad Gateway)'))) // the browser logs the stubbed 502
  const chat = page.locator('#talk .site-chat[data-replay]')
  await chat.scrollIntoViewIfNeeded()
  await expect(chat.getByText('Illustrative session')).toBeVisible()
  // The page settles into place a moment after load (reveals, smooth scroll); wait for the scroll position to rest.
  let last = -1
  await expect(async () => { const y = await page.evaluate(() => scrollY); const rest = y === last; last = y; await page.waitForTimeout(700); expect(rest).toBe(true) }).toPass()
  // The walking Otto stands wherever the scroll left him; this snapshot is about the bubbles, so he is taken out of it.
  await page.addStyleTag({ content: '.otto-stage { visibility: hidden !important }' })
  await expect(chat).toHaveScreenshot('site-chat.png', shot)
})

async function exchange(page: Page, theme: 'light' | 'dark') {
  await page.goto('/lab.html')
  await page.evaluate(t => { if (t === 'dark') document.documentElement.dataset.theme = 'dark' }, theme)
  await page.getByLabel('Use the real Otto').check()
  await page.getByRole('button', { name: 'Talk to Otto' }).dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  const input = panel.getByRole('textbox', { name: 'Type a question instead' })
  await expect(input).toBeEnabled()
  await input.fill('What can you do?')
  await panel.getByRole('button', { name: 'Send' }).click()
  const log = panel.locator('.voice-assistant__log')
  await expect(log).toContainText('What can you do?')
  await expect(log).toContainText('Just ask.') // the fake server's full reply
  // Let the reply finish so status chrome is stable (the log itself is what is captured).
  await page.waitForTimeout(500)
  await expect(log).toHaveScreenshot(`kit-log-${theme}.png`, { ...shot, mask: [page.locator('canvas')] })
}

test('kit log bubbles, light', async ({ page }) => exchange(page, 'light'))
test('kit log bubbles, dark', async ({ page }) => exchange(page, 'dark'))

// A long panel scrolls; it must not squeeze the transcript to 0 px (voice.css: flex-shrink on the log).
test('the transcript keeps its height in a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await exchange(page, 'light')
})
