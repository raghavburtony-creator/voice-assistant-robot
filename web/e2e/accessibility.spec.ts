import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect } from './helpers'

// Accessibility profiles (D-47) end to end: the server's tool sends only a profile id; the page recolours the site through
// the tokens it declared in site.json (--demo-danger, --demo-success), adds the profile's CSS, and can undo it. The voice
// server is faked at the socket.

const RED = 'rgb(197, 34, 31)'      // --demo-danger as the site set it
const SAFE = 'rgb(179, 71, 0)'      // #B34700, the red-blind swap
const BLUE = 'rgb(0, 114, 178)'     // #0072B2, success for red-blind visitors

async function connect(page: Page, url: string, talk: () => Promise<void>) {
  let socket: WebSocketRoute | null = null
  const sent: Record<string, unknown>[] = []
  await page.routeWebSocket(/\/api\/v1\/voice\/live/, ws => {
    socket = ws
    ws.onMessage(raw => {
      if (typeof raw !== 'string') return
      const m = JSON.parse(raw) as Record<string, unknown>
      sent.push(m)
      if (m.type === 'start') ws.send(JSON.stringify({ type: 'ready', limitSeconds: 600 }))
    })
  })
  await page.goto(url)
  await talk()
  return { send: (body: object) => socket!.send(JSON.stringify({ type: 'action', ...body })), sent }
}

const badge = (page: Page) => page.locator('.is-down').first()
const background = (page: Page, selector: string) => page.locator(selector).first().evaluate(e => getComputedStyle(e).backgroundColor)

test('React demo: a red-blind profile swaps the site\'s red and green, adds cues, reports itself, and lasts the visit', async ({ page }) => {
  const server = await connect(page, '/#features', async () => {
    await page.getByRole('button', { name: 'Talk to Otto' }).first().dispatchEvent('click')
    const panel = page.getByRole('region', { name: 'Voice guide' })
    await panel.getByRole('button', { name: 'Start talking' }).click()
    await panel.getByRole('button', { name: 'Use text only' }).click()
    await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  })
  await expect(badge(page)).toBeVisible()
  expect(await background(page, '.is-down')).toBe(RED)

  server.send({ action: 'accessibility', apply: 'protanopia', optional: [] })
  await expect(page.locator('html')).toHaveClass(/otto-a11y-protanopia/)
  await expect.poll(() => background(page, '.is-down')).toBe(SAFE)
  expect(await background(page, '.is-ok')).toBe(BLUE)
  // The server learns what is on (ids only).
  await expect.poll(() => server.sent.findLast(m => m.type === 'context' && m.key === 'accessibility'))
    .toMatchObject({ data: { active: [{ id: 'protanopia', optional: [] }] } })
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await expect(panel).toContainText('Changed the display for:')

  // Anything that is not a profile id from the data changes nothing.
  server.send({ action: 'accessibility', apply: 'wizard', optional: [] })
  server.send({ action: 'accessibility', apply: 'dyslexia', optional: ['html{display:none}'] })
  await page.waitForTimeout(200)
  await expect(page.locator('html')).not.toHaveClass(/otto-a11y-dyslexia/)

  // A reload in this visit keeps it; undo takes it off.
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/otto-a11y-protanopia/)
  await expect.poll(() => background(page, '.is-down')).toBe(SAFE)
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('a11y')))).toEqual([]) // never beyond the visit
})

test('React demo: the panel\'s undo turns the profile off', async ({ page }) => {
  const server = await connect(page, '/#features', async () => {
    await page.getByRole('button', { name: 'Talk to Otto' }).first().dispatchEvent('click')
    const panel = page.getByRole('region', { name: 'Voice guide' })
    await panel.getByRole('button', { name: 'Start talking' }).click()
    await panel.getByRole('button', { name: 'Use text only' }).click()
    await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  })
  server.send({ action: 'accessibility', apply: 'protanopia', optional: [] })
  await expect.poll(() => background(page, '.is-down')).toBe(SAFE)
  await page.getByRole('region', { name: 'Voice guide' }).getByRole('button', { name: /undo/i }).first().click()
  await expect(page.locator('html')).not.toHaveClass(/otto-a11y-protanopia/)
  await expect.poll(() => background(page, '.is-down')).toBe(RED)
})

test('plain page: the same profile works through otto-mascot/navigation, and clear all restores it', async ({ page }) => {
  const server = await connect(page, '/embed.html#features', async () => {
    await page.getByRole('button', { name: 'Talk to Otto' }).click()
    await expect(page.getByText('Connected.')).toBeVisible()
  })
  expect(await background(page, '.is-down')).toBe(RED)
  server.send({ action: 'accessibility', apply: 'protanopia', optional: [] })
  await expect.poll(() => background(page, '.is-down')).toBe(SAFE)
  await expect.poll(() => server.sent.findLast(m => m.type === 'context' && m.key === 'accessibility'))
    .toMatchObject({ data: { active: [{ id: 'protanopia' }] } })
  server.send({ action: 'accessibility', clear: 'all' })
  await expect.poll(() => background(page, '.is-down')).toBe(RED)
  await expect(page.locator('html')).not.toHaveClass(/otto-a11y-/)
})
