import type { Page, WebSocketRoute } from '@playwright/test'
import { test, expect } from './helpers'

// The page's own links and buttons as guide targets (guidance/discover.ts), on a page nobody tagged
// (fixtures/untagged.html): the plain-page adapter and the React kit. The voice server is faked at the socket.

type Target = { id: string; label: string; description?: string }
type Used = { untagged: { used: string[]; measure(runs: number): number } }

async function open(page: Page, query: string) {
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
  await page.goto(`/e2e/fixtures/untagged.html?${query}`)
  if (query.includes('react')) {
    await expect(page.locator('.otto-dock')).toBeAttached()
    await page.keyboard.press('Alt+o')
    const panel = page.locator('.voice-assistant')
    await panel.getByRole('button', { name: 'Start talking' }).click()
    await panel.getByRole('button', { name: 'Use text only' }).click()
  } else await page.getByRole('button', { name: 'Talk', exact: true }).click()
  const reports = () => sent.filter(m => m.type === 'context' && m.key === 'guide_targets')
  const targets = () => ((reports().at(-1)?.data as { targets?: Target[] } | null)?.targets ?? [])
  await expect.poll(() => targets().length).toBeGreaterThan(0)
  return { sent, reports, targets, point: (target: string) => socket!.send(JSON.stringify({ type: 'action', action: 'guide', target })) }
}

const FOUND = [
  ['the Sign up button', undefined], ['Pages', 'navigation'], ['Prices', 'link'], ['Older versions', 'button'],
  ['Download', 'link'], ['Delete my account', 'button'],
]
const seen = (targets: Target[]) => targets.map(t => [t.label, t.description])

for (const [name, query] of [['a plain page', ''], ['the React kit', 'react']]) {
  test(`${name}: "where is the download button?" works with nothing tagged, and Otto only points`, async ({ page }) => {
    const { sent, targets, point, reports } = await open(page, query)
    await expect.poll(() => seen(targets())).toEqual(FOUND)
    // Nothing private, typed or see-through, and no address.
    expect(JSON.stringify(sent)).not.toMatch(/Jane|hunter2|Not there yet|Skip to content|s3cret|app\.zip/)

    const { id } = targets().find(t => t.label === 'Download')!
    const link = page.locator('#download')
    await expect(link).not.toBeInViewport()
    point(id)
    await expect(link).toBeInViewport()
    const ring = page.locator('[data-otto-spotlight]')
    await expect.poll(async () => {
      const [box, target] = await Promise.all([ring.boundingBox(), link.boundingBox()])
      return !!box && !!target && Math.abs(box.y + box.height / 2 - (target.y + target.height / 2)) < target.height
    }).toBe(true)

    // The mark it was found by goes, so it never turns into a tagged target; and the page goes quiet again.
    await expect(page.locator('[data-otto-target]')).toHaveCount(1)
    await page.waitForTimeout(1500)
    const quiet = reports().length
    await page.waitForTimeout(1500)
    expect(reports().length).toBe(quiet)
    expect(seen(targets())).toEqual(FOUND)
    expect(targets().find(t => t.label === 'Download')!.id).toBe(id)
    expect(await page.evaluate(() => (window as unknown as Used).untagged.used)).toEqual([])
    expect(page.url()).toContain('untagged.html')
  })

  test(`${name}: what is drawn later is found, and what is gone or private is not pointed at`, async ({ page }) => {
    const { targets, point } = await open(page, query)
    await expect.poll(() => seen(targets())).toEqual(FOUND)
    const id = targets().find(t => t.label === 'Delete my account')!.id
    await page.evaluate(() => {
      document.getElementById('delete')!.setAttribute('data-otto-private', '')
      document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button>Contact us</button>')
    })
    point(id) // the old id, before and after the page's next report
    await expect.poll(() => targets().map(t => t.label)).toContain('Contact us')
    expect(targets().map(t => t.id)).not.toContain(id)
    point(id)
    await page.waitForTimeout(500)
    await expect(page.locator('#delete')).not.toBeInViewport()
    await expect(page.locator('[data-otto-target]')).toHaveCount(1)
  })

  test(`${name}: off by default, only tagged targets are reported`, async ({ page }) => {
    const { targets } = await open(page, `${query}&off`)
    await page.evaluate(() => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button>Contact us</button>'))
    await page.waitForTimeout(800)
    expect(targets().map(t => t.id)).toEqual(['signup'])
  })
}

test('one look at a page with 2,000 links is quick', async ({ page }) => {
  const { reports, targets } = await open(page, 'links=2000')
  await expect.poll(() => targets().length).toBe(61) // the tagged one, and 60 found
  expect((reports().at(-1)!.data as { omitted: number }).omitted).toBeGreaterThan(1500)
  const ms = await page.evaluate(() => (window as unknown as Used).untagged.measure(15))
  console.log(`one look at 2,000 links: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThan(400) // far above what it takes, for a slow machine
})
