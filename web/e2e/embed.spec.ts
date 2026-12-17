import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect } from './helpers'

// Otto on a plain page (embed.html: no React): <otto-mascot>, the voice bridge and otto-mascot/navigation (D-46). The voice
// server is faked at the socket; the test sends what the server's tools would send.

async function connect(page: Page): Promise<{ server: () => WebSocketRoute; sent: Record<string, unknown>[] }> {
  let socket: WebSocketRoute | null = null
  const sent: Record<string, unknown>[] = []
  await page.routeWebSocket(/\/api\/v1\/voice\/live/, ws => {
    socket = ws
    ws.onMessage(raw => {
      if (typeof raw !== 'string') return
      const message = JSON.parse(raw) as Record<string, unknown>
      sent.push(message)
      if (message.type === 'start') ws.send(JSON.stringify({ type: 'ready', limitSeconds: 600 }))
    })
  })
  await page.goto('/embed.html')
  await page.getByRole('button', { name: 'Talk to Otto' }).click()
  await expect(page.getByText('Connected.')).toBeVisible()
  return { server: () => socket!, sent }
}

const action = (body: Record<string, unknown>) => JSON.stringify({ type: 'action', ...body })

test('on a plain page, the server learns the page and its targets once the session is ready', async ({ page }) => {
  const { sent } = await connect(page)
  // The page, its targets, and which accessibility profiles are on (none yet: null).
  await expect.poll(() => sent.map(m => m.type === 'context' ? `context:${String(m.key)}` : m.type))
    .toEqual(['start', 'page', 'context:guide_targets', 'context:accessibility'])
  expect(sent[3]).toEqual({ type: 'context', key: 'accessibility', data: null })
  expect(sent[0]).toMatchObject({ type: 'start', page: 'home' })
  expect(sent[1]).toEqual({ type: 'page', page: 'home', title: 'Home' })
  expect(sent[2]).toMatchObject({ type: 'context', key: 'guide_targets' })
  const ids = ((sent[2].data as { targets: { id: string }[] }).targets).map(t => t.id)
  expect(ids).toContain('nav')
})

test('lead_to on a plain page opens the page and Otto points at the section', async ({ page }) => {
  const { server, sent } = await connect(page)
  server().send(action({ action: 'lead', page: 'about', section: 'privacy' }))
  await expect(page).toHaveURL(/#about$/)
  await expect(page.locator('#privacy')).toBeVisible()
  const ring = page.locator('[data-otto-spotlight]')
  await expect(ring).toHaveCount(1)
  await expect.poll(async () => {
    const [box, target] = await Promise.all([ring.boundingBox(), page.locator('#privacy').boundingBox()])
    return !!box && !!target && Math.abs(box.y + box.height / 2 - (target.y + target.height / 2)) < target.height
  }, { timeout: 5000 }).toBe(true)
  // The server hears the new page (the session lives on: a hash route does not reload).
  await expect.poll(() => sent.filter(m => m.type === 'page').at(-1)).toEqual({ type: 'page', page: 'about', title: 'About' })
})

test('on a plain page, show_target points, a listed command runs, and anything else is dropped', async ({ page }) => {
  const { server } = await connect(page)
  server().send(action({ action: 'guide', target: 'nav' }))
  await expect(page.locator('[data-otto-spotlight]')).toHaveCount(1)
  server().send(action({ action: 'navigate', page: 'features' }))
  await expect(page).toHaveURL(/#features$/)
  server().send(action({ action: 'command', name: 'show_message' }))
  await expect(page.locator('#message')).toContainText('Hello from Otto')
  // Not in the site map, or not a thing this page has: nothing happens.
  for (const bad of [{ action: 'navigate', page: 'admin' }, { action: 'command', name: 'delete_everything' },
    { action: 'lead', page: 'features', section: 'privacy' }, { action: 'guide', target: 'nowhere' }]) {
    server().send(action(bad))
  }
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/#features$/)
})
