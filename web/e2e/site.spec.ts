import { test, expect } from './helpers'
import type { Page } from '@playwright/test'

const health = (page: Page, status: number) =>
  page.route('**/api/v1/health', r => r.fulfill(status === 200
    ? { status, contentType: 'application/json', body: '{"status":"ok"}' }
    : { status, body: 'bad gateway' }))

const open = async (page: Page, status = 200) => {
  await health(page, status)
  await page.goto('/site.html')
  await expect(page.locator('#hero-title')).toBeVisible()
}

test('loads past the preloader with no page errors', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', e => errs.push(e.message))
  await open(page)
  await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 10_000 })
  expect(errs).toEqual([])
})

test.describe('offline replay', () => {
  test.use({ reducedMotion: 'reduce' })
  test('badge, all lines at once, retry button', async ({ page, errors }) => {
    await open(page, 502)
    // The browser itself logs the stubbed 502; nothing else is expected.
    await expect.poll(() => errors.some(e => e.includes('502'))).toBe(true)
    errors.splice(0, errors.length, ...errors.filter(e => !e.includes('502 (Bad Gateway)')))
    const chat = page.locator('#talk .site-chat[data-replay]')
    await expect(chat.getByText('Illustrative session')).toBeVisible()
    const lines = chat.locator('li.voice-assistant__line')
    expect(await lines.count()).toBeGreaterThan(1)
    for (const l of await lines.all()) await expect(l).toBeVisible()
    await expect(chat.getByRole('button', { name: 'Try the live chat again' })).toBeVisible()
  })
})

test('online: nav "Talk to Otto" opens the voice panel without starting it', async ({ page }) => {
  await open(page, 200)
  await page.locator('.site-nav').getByRole('button', { name: 'Talk to Otto' }).click()
  const panel = page.getByRole('region', { name: 'Voice guide' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Voice guide' })).toBeVisible()
})

test('faces: mood map options, status chips, keyboard and caption', async ({ page }) => {
  await open(page)
  const map = page.getByRole('listbox', { name: "Otto's faces by mood" })
  await map.scrollIntoViewIfNeeded()
  await expect(map.getByRole('option')).toHaveCount(27)
  await expect(page.locator('.faces button[data-face]')).toHaveCount(7)
  const caption = page.locator('.faces__caption')
  const selected = map.locator('[role="option"][aria-selected="true"]')

  // Touch the map first so the auto-cycle stops, then drive it by keyboard.
  await map.getByRole('option', { name: 'Curious' }).click()
  await expect(selected).toHaveAttribute('data-mood-face', 'curious')
  await map.focus()
  const before = (await caption.textContent())!
  const beforeFace = await selected.getAttribute('data-mood-face')
  await page.keyboard.press('ArrowRight')
  await expect(map.locator('[role="option"][aria-selected="true"]')).not.toHaveAttribute('data-mood-face', beforeFace!)
  // Home is the gloomiest face, which has its own line.
  await page.keyboard.press('Home')
  await expect(selected).toHaveAttribute('data-mood-face', 'crying')
  await expect(caption).toContainText('three things break')
  expect(await caption.textContent()).not.toBe(before)

  // Hovering the map must not pick a face.
  const hoverBox = (await map.boundingBox())!
  const keep = await selected.getAttribute('data-mood-face')
  await page.mouse.move(hoverBox.x + hoverBox.width * 0.9, hoverBox.y + hoverBox.height * 0.1)
  await page.mouse.move(hoverBox.x + hoverBox.width * 0.8, hoverBox.y + hoverBox.height * 0.2)
  await expect(selected).toHaveAttribute('data-mood-face', keep!)

  const status = page.locator('.faces button[data-face="musical"]')
  // Keyboard, not the mouse: the walking Otto's canvas can stand over the chip and take the click.
  await status.focus()
  await page.keyboard.press('Enter')
  await expect(status).toHaveAttribute('aria-pressed', 'true')
  await expect(caption).toContainText('audio or video plays')
})

test.describe('faces, reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('does not auto-change', async ({ page }) => {
    await open(page)
    const now = page.locator('[data-face-now]')
    await page.locator('.faces').scrollIntoViewIfNeeded()
    const before = await now.textContent()
    await page.waitForTimeout(3000)
    expect(await now.textContent()).toBe(before)
  })
})

test('customise: theme, hotkey, tabs', async ({ page }) => {
  await open(page)
  const cyber = page.locator('button[data-theme="cyber"]')
  await cyber.scrollIntoViewIfNeeded()
  await cyber.click()
  await expect(cyber).toHaveAttribute('aria-pressed', 'true')
  const snippet = page.locator('code[data-snippet]')
  await expect(snippet).toContainText('theme="cyber"')

  const key = page.getByRole('textbox', { name: 'Hotkey' })
  await key.fill('!')
  await expect(snippet).not.toContainText('!')
  await key.fill('k')
  await expect(snippet).toContainText('K')

  await page.getByRole('tab', { name: 'React' }).click()
  await expect(page.locator('#make [role="tabpanel"]')).toContainText('OttoMascot')
})

test('nav anchor scrolls to #privacy and focuses it', async ({ page }) => {
  await open(page)
  await page.locator('nav[aria-label="Sections"]').getByRole('link', { name: 'Private by design' }).click()
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('privacy')
  await expect(page.locator('#privacy')).toBeInViewport()
})

test('keyboard: the skip link is first in tab order', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to the chat' })).toBeFocused()
})

test('sound toggle starts off, then on with a Footsteps chip', async ({ page }) => {
  await open(page)
  const toggle = page.getByRole('button', { name: 'Sound off' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Footsteps' })).toBeVisible()
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('no Lenis, headings not split', async ({ page }) => {
    await open(page)
    await page.waitForTimeout(1000)
    expect(await page.evaluate(() => document.documentElement.className)).not.toContain('lenis')
    // SplitText wraps each line in a mask element; the source markup has only the two .site-display__line spans.
    expect(await page.locator('#hero-title > *').count()).toBe(2)
    expect(await page.locator('#hero-title [class*="mask"]').count()).toBe(0)
  })
})

test('motion on: Lenis runs (positive control)', async ({ page }) => {
  await open(page)
  await expect(page.locator('html')).toHaveClass(/lenis/)
})

test.describe('phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('no horizontal scroll', async ({ page }) => {
    await open(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
