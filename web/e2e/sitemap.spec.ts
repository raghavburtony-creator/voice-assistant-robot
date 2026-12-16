import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect } from './helpers'

// lead_to on the demo app (D-45): the server's lead action opens the page from site.json and Otto points at the section.
// The voice server is faked at the socket: it answers the start, and the test sends what lead_to would send.

async function connect(page: Page, hash: string): Promise<{ server: () => WebSocketRoute; sent: Record<string, unknown>[] }> {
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
  await page.goto(`/${hash}`)
  await page.getByRole('button', { name: 'Talk to Otto' }).first().dispatchEvent('click')
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await panel.getByRole('button', { name: 'Start talking' }).click()
  await panel.getByRole('button', { name: 'Use text only' }).click()
  await expect(panel.getByRole('textbox', { name: 'Type a question instead' })).toBeEnabled()
  return { server: () => socket!, sent }
}

test('lead_to opens another page from the site map and Otto points at the section there', async ({ page }) => {
  const { server } = await connect(page, '#home')
  server().send(JSON.stringify({ type: 'action', action: 'lead', page: 'about', section: 'privacy' }))
  await expect(page).toHaveURL(/#about$/)
  await expect(page.locator('#privacy')).toBeVisible()
  const ring = page.locator('[data-otto-spotlight]')
  await expect(ring).toHaveCount(1)
  // The ring is drawn over the section, not somewhere else on the page.
  // (It glides there, so wait for it to settle.)
  await expect.poll(async () => {
    const [box, target] = await Promise.all([ring.boundingBox(), page.locator('#privacy').boundingBox()])
    return !!box && !!target && Math.abs(box.y + box.height / 2 - (target.y + target.height / 2)) < target.height
      && Math.abs(box.x + box.width / 2 - (target.x + target.width / 2)) < target.width / 2
  }, { timeout: 5000 }).toBe(true)
  await expect(page.getByRole('region', { name: 'Voice guide' })).toContainText('Took you to the privacy note, on About')
  // The lead is used once: nothing is left waiting in the tab.
  expect(await page.evaluate(() => sessionStorage.getItem('otto-kit:lead'))).toBeNull()
})

test('lead_to on the current page points without navigating, and an unknown section is refused', async ({ page }) => {
  const { server } = await connect(page, '#features')
  server().send(JSON.stringify({ type: 'action', action: 'lead', page: 'features', section: 'privacy' }))
  server().send(JSON.stringify({ type: 'action', action: 'lead', page: 'features', section: 'show-message' }))
  await expect(page.locator('[data-otto-spotlight]')).toHaveCount(1)
  await expect(page).toHaveURL(/#features$/)
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await expect(panel).toContainText('Took you to the Show a message button, on Features')
  await expect(panel).not.toContainText('privacy note')
})

test('a section the page hides is reported hidden, so Otto can say how to reveal it (D-45)', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = '#privacy { display: none }'
      document.head.append(style)
    })
  })
  const { server, sent } = await connect(page, '#home')
  server().send(JSON.stringify({ type: 'action', action: 'lead', page: 'about', section: 'privacy' }))
  await expect(page).toHaveURL(/#about$/)
  await expect.poll(() => sent.find(m => m.type === 'context' && m.key === 'lead'), { timeout: 5000 })
    .toEqual({ type: 'context', key: 'lead', data: { page: 'about', section: 'privacy', found: false, hidden: true }, announce: 'lead_section_hidden' })
  await expect(page.locator('[data-otto-spotlight]')).toHaveCount(0)
})
