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

test('on a plain page, a card shows as text; its follow-up is sent only when pressed, and it copies and goes away', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { server, sent } = await connect(page)
  server().send(action({ action: 'card', card: { title: 'Install <b>it</b>', body: '<img src=x onerror=alert(1)> Run this.', code: 'npm ci', follow_ups: ['What does it do?'] } }))
  server().send(action({ action: 'card', card: { title: 'No body' } })) // fails the check: dropped
  const card = page.getByRole('region', { name: 'Cards from Otto' }).getByRole('article')
  await expect(card).toHaveCount(1)
  await expect(card.getByRole('heading')).toHaveText('Install <b>it</b>')
  await expect(card).toContainText('<img src=x onerror=alert(1)> Run this.')
  await expect(card.locator('img, a')).toHaveCount(0)
  // Its style is on, and only on it.
  await expect(card).toHaveCSS('border-top-width', '1px')
  expect(await page.locator('#talk').evaluate(b => getComputedStyle(b).minHeight)).not.toBe('44px')
  expect((await card.getByRole('button', { name: /^Copy card/ }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await card.getByRole('button', { name: /^Copy code/ }).click()
  await expect(page.getByText('Copied.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm ci')

  expect(sent.filter(m => m.type === 'text')).toEqual([])
  await card.getByRole('button', { name: 'What does it do?' }).click()
  await expect.poll(() => sent.filter(m => m.type === 'text')).toEqual([{ type: 'text', text: 'What does it do?' }])
  await card.getByRole('button', { name: /^Dismiss/ }).click()
  await expect(card).toHaveCount(0)
  // The server was never told that cards can't be shown.
  expect(sent.filter(m => m.key === 'channels')).toEqual([])
})

test('the cards keep their style under a strict Content-Security-Policy, with no nonce', async ({ page }) => {
  await page.route('**/csp.html', route => route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self' ws:; style-src 'self'" },
    body: '<!doctype html><title>csp</title><div id="cards"></div><script type="module" src="/csp-test.js"></script>' }))
  await page.route('**/csp-test.js', route => route.fulfill({ contentType: 'text/javascript',
    body: "import { createOttoCards } from '/src/otto/navigation/cards.ts'; createOttoCards(document.querySelector('#cards')).show({ title: 'T', body: 'b' })" }))
  await page.goto('/csp.html')
  await expect(page.getByRole('article', { name: 'Card: T' })).toHaveCSS('border-top-left-radius', '14px')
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

test('on a plain page, Talk starts a new conversation after one has ended, and tells it the page again', async ({ page }) => {
  const { server, sent } = await connect(page)
  await server().close({ code: 1000 })
  await expect(page.getByText('The conversation has ended.')).toBeVisible()
  await expect(page.getByLabel('Type a question instead')).toBeDisabled()
  sent.length = 0
  await page.getByRole('button', { name: 'Talk to Otto' }).click()
  await expect(page.getByText('Connected.')).toBeVisible()
  await expect(page.getByLabel('Type a question instead')).toBeEnabled()
  await expect.poll(() => sent.map(m => m.type === 'context' ? `context:${String(m.key)}` : m.type))
    .toEqual(['start', 'page', 'context:guide_targets', 'context:accessibility'])
})
