import { test, expect } from './helpers'
import type { Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

const shot = { maxDiffPixelRatio: 0.02, animations: 'disabled' as const }

test('site offline replay bubbles', async ({ page, errors }) => {
  // DIAGNOSTIC (temporary)
  await page.addInitScript(() => {
    const w = window as unknown as { __d: number; __lt: number[]; __use: string[] }; w.__d = 0; w.__lt = []; w.__use = []
    const o = WebGL2RenderingContext.prototype.drawArrays
    WebGL2RenderingContext.prototype.drawArrays = function (...a: Parameters<typeof o>) { w.__d++; return o.apply(this, a) }
    const u = WebGL2RenderingContext.prototype.useProgram
    WebGL2RenderingContext.prototype.useProgram = function (p) { w.__use.push(String(w.__d)); if (w.__use.length > 6) w.__use.shift(); return u.call(this, p) }
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) w.__lt.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] }) } catch { /* */ }
  })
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
  const diag = await page.evaluate(() => new Promise(res => {
    const w = window as unknown as { __d: number; __lt: number[] }; const d0 = w.__d; const gaps: number[] = []; let last = performance.now(); const t0 = last
    const f = () => { const n = performance.now(); gaps.push(Math.round(n - last)); last = n; if (n - t0 < 8000) requestAnimationFrame(f); else res({ gaps, draws: w.__d - d0, lt: w.__lt.slice(-12), canv: document.querySelectorAll('canvas').length, idleCb: 0 }) }
    requestAnimationFrame(f)
  }))
  console.log('DIAG ' + JSON.stringify(diag))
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
  // Not a pixel baseline: the kit's text is system-ui, which is a different font on every machine. Assert the design instead.
  const css = (selector: string, props: string[]) => log.locator(selector).first().evaluate((el, names) => {
    const cs = getComputedStyle(el)
    return Object.fromEntries(names.map(n => [n, cs.getPropertyValue(n)]))
  }, props)
  expect((await log.boundingBox())!.height).toBeGreaterThan(40)
  const mine = await css('.voice-assistant__line--user', ['background-image', 'border-bottom-right-radius', 'border-top-left-radius'])
  expect(mine['background-image']).toContain('gradient') // the accent gradient
  expect(mine['border-bottom-right-radius']).toBe('6px') // the tail corner, on the visitor's side
  expect(mine['border-top-left-radius']).toBe('18px')
  const otto = await css('.voice-assistant__line--assistant', ['border-bottom-left-radius', 'border-top-left-radius', 'border-top-width', 'backdrop-filter'])
  expect(otto['border-bottom-left-radius']).toBe('6px') // the tail corner, toward Otto
  expect(otto['border-top-left-radius']).toBe('18px')
  expect(otto['border-top-width']).toBe('1px')
  expect(otto['backdrop-filter']).toContain('blur') // frosted
  const token = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--otto-bubble-otto-border').trim())
  expect(token).not.toBe('') // the bubble tokens exist in both themes
}

test('kit log bubbles, light', async ({ page }) => exchange(page, 'light'))
test('kit log bubbles, dark', async ({ page }) => exchange(page, 'dark'))

// A long panel scrolls; it must not squeeze the transcript to 0 px (voice.css: flex-shrink on the log).
test('the transcript keeps its height in a short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await exchange(page, 'light')
})
