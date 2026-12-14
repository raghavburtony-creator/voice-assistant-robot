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

  test('the primary button watches the replay instead of opening a dead panel', async ({ page, errors }) => {
    await open(page, 502)
    await expect.poll(() => errors.some(e => e.includes('502'))).toBe(true)
    errors.splice(0, errors.length, ...errors.filter(e => !e.includes('502 (Bad Gateway)')))
    const nav = page.locator('.site-nav')
    await expect(nav.getByRole('button', { name: 'Talk to Otto' })).toHaveCount(0)
    await nav.getByRole('button', { name: 'Watch the demo' }).click()
    await expect(page.locator('#talk')).toBeInViewport()
    await expect(page.getByRole('region', { name: 'Voice guide' })).toHaveCount(0)
  })
})

test('offline replay: Replay restarts and Show all reveals every line', async ({ page, errors }) => {
  await open(page, 502)
  await expect.poll(() => errors.some(e => e.includes('502'))).toBe(true)
  errors.splice(0, errors.length, ...errors.filter(e => !e.includes('502 (Bad Gateway)')))
  const chat = page.locator('#talk .site-chat[data-replay]')
  await chat.scrollIntoViewIfNeeded()
  const lines = chat.locator('li.voice-assistant__line:not(.site-typing)')
  await chat.getByRole('button', { name: 'Show all' }).click()
  await expect(lines).toHaveCount(6)
  await chat.getByRole('button', { name: 'Replay' }).click()
  await expect(lines).toHaveCount(1)
})

test('the page shows without waiting for the robot code', async ({ page }) => {
  await health(page, 200)
  // Hold the WebGL scene back for 6 s: the words must not wait for decoration (D-06).
  await page.route('**/ClayScene*', async route => { await new Promise(r => setTimeout(r, 6000)); await route.continue() })
  const t0 = Date.now()
  await page.goto('/site.html')
  await expect(page.locator('#hero-title')).toBeVisible({ timeout: 3000 })
  expect(Date.now() - t0).toBeLessThan(4000)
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

test('faces: focusing the mood map stops the auto-cycle and keys act from the focused option', async ({ page }) => {
  await open(page)
  const map = page.getByRole('listbox', { name: "Otto's faces by mood" })
  // The site is hidden until the preloader leaves; a focus before that is dropped by the browser.
  await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 10_000 })
  await map.scrollIntoViewIfNeeded()
  // The scroll reveal fades the chapter in (autoAlpha, 0.9 s); focus given while it still runs is dropped by the browser.
  // (A fixed wait, not only the opacity check: the check can pass before the tween has started.)
  await page.waitForTimeout(2000)
  await expect(page.locator('#faces .site-chapter__visual')).toHaveCSS('opacity', '1')
  // The cycle also visits status faces that are not on the map, so "selected" may be none; read it all in one step.
  const state = () => page.evaluate(() => ({
    selected: document.querySelector('[role="listbox"] [aria-selected="true"]')?.getAttribute('data-mood-face') ?? null,
    focused: (document.activeElement as HTMLElement | null)?.dataset.moodFace ?? null,
    tabbable: document.querySelector('[role="listbox"] [role="option"][tabindex="0"]')?.getAttribute('data-mood-face') ?? null,
  }))
  // Focus by keyboard, with no click: the visitor has not picked anything.
  await page.evaluate(() => document.querySelector<HTMLElement>('[role="listbox"] [role="option"][tabindex="0"]')!.focus())
  const at = await state()
  expect(at.focused).not.toBeNull()
  // Longer than two 2.4 s cycle steps: nothing may move on its own.
  await page.waitForTimeout(5500)
  expect(await state()).toEqual(at)
  // Not announced: the live line stays empty until the visitor picks.
  await expect(page.locator('.faces > p.moodmap__sr[aria-live="polite"]')).toHaveText('')
  // An arrow acts from the focused option: it lands where a key from that face lands, not from a cycled face.
  // The focused face may sit at the right edge, where ArrowRight has nowhere to go: then step the other way.
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(300) // selection is set at once; focus follows on the next frame
  if ((await state()).selected === at.selected) await page.keyboard.press('ArrowLeft')
  // Focus follows the selection a frame later, so wait for both to settle on a new face.
  await expect.poll(async () => {
    const now = await state()
    return now.selected !== at.selected && now.focused === now.selected
  }).toBe(true)
  expect((await state()).focused).not.toBe(at.focused)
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
  await page.locator('nav[aria-label="Sections"]').getByRole('link', { name: 'Privacy', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('privacy')
  await expect(page.locator('#privacy')).toBeInViewport()
})

test('the new How it works section and closing footer are there', async ({ page }) => {
  await open(page)
  await expect(page.locator('#how .how-flow li')).toHaveCount(5)
  const end = page.locator('footer.site-end')
  await expect(end.getByRole('link', { name: 'Source on GitHub' })).toBeVisible()
  await end.getByRole('button', { name: 'Get the code' }).click()
  await expect(page.locator('#make')).toBeInViewport()
})

test('customise: sound switch and a copy button per block', async ({ page }) => {
  await open(page)
  const sw = page.getByRole('switch', { name: 'Sound' })
  await sw.scrollIntoViewIfNeeded()
  const was = await sw.getAttribute('aria-checked')
  await sw.click()
  await expect(sw).not.toHaveAttribute('aria-checked', was!)
  await expect(page.locator('#make').getByRole('button', { name: 'Copy the snippet' })).toBeVisible()
  await expect(page.locator('#make').getByRole('button', { name: 'Copy the script tag' })).toBeVisible()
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

  test('the headline comes before the robot and is near the top', async ({ page }) => {
    await open(page)
    const title = (await page.locator('#hero-title').boundingBox())!
    expect(title.y).toBeLessThan(300)
  })

  test('the menu opens, navigates and closes on Escape', async ({ page }) => {
    await open(page)
    const button = page.locator('.site-nav').getByRole('button', { name: 'Menu' })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    const menu = page.getByRole('navigation', { name: 'Sections menu' })
    await menu.getByRole('link', { name: 'Features' }).click()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('features')
    await button.click()
    await page.keyboard.press('Escape')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(button).toBeFocused()
  })
})

test.describe('faces: wardrobe', () => {
  // On a busy CI runner the preloader and the tab's first activation can take most of the default 30 s (as in bubbles.spec.ts).
  test.setTimeout(60_000)
  const openWardrobe = async (page: Page) => {
    await open(page)
    await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 25_000 })
    const tab = page.locator('#faces-tab-wardrobe')
    await tab.scrollIntoViewIfNeeded()
    // Keyboard, not the mouse: the walking Otto's canvas can stand over the tab and take the click.
    await expect(async () => {
      await tab.focus()
      await expect(tab).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.locator('.wardrobe')).toBeVisible({ timeout: 1500 })
    }).toPass({ timeout: 25_000 })
    return {
      wearing: page.locator('[data-wearing]'),
      shelf: page.getByRole('listbox', { name: 'Eyes props' }),
    }
  }

  test('Enter puts a prop on, Enter again or Delete takes it off, with roving focus', async ({ page }) => {
    const { wearing, shelf } = await openWardrobe(page)
    await expect(wearing).toHaveText('nothing')
    await expect(shelf.getByRole('option')).toHaveCount(7)
    const sun = shelf.locator('[data-prop="sunglasses"]')
    const first = shelf.locator('[data-prop="roundGlasses"]')
    await first.focus()
    await page.keyboard.press('ArrowRight')
    await expect(sun).toBeFocused()
    await expect(sun).toHaveAttribute('tabindex', '0')
    await expect(first).toHaveAttribute('tabindex', '-1')
    await page.keyboard.press('Enter')
    await expect(wearing).toHaveText('sunglasses')
    await expect(sun).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.moodmap__sr').last()).toContainText('Put on sunglasses')
    // Delete takes the worn one off.
    await page.keyboard.press('Delete')
    await expect(wearing).toHaveText('nothing')
    await expect(sun).toHaveAttribute('aria-selected', 'false')
    // Enter on a worn prop removes it too.
    await page.keyboard.press('Enter')
    await expect(wearing).toHaveText('sunglasses')
    await page.keyboard.press('Enter')
    await expect(wearing).toHaveText('nothing')
  })

  test('reaction face is described, buttons are 44px, Take it all off keeps focus, name is visible', async ({ page }) => {
    const { wearing, shelf } = await openWardrobe(page)
    const sun = shelf.locator('[data-prop="sunglasses"]')
    await sun.focus()
    await expect(page.locator('[data-prop-name]')).toHaveText('sunglasses')
    await page.keyboard.press('Enter')
    // Read all three at once: the reaction lasts only 2 s.
    const seen = await page.evaluate(() => [document.querySelector('[data-face-now]')?.textContent, document.querySelector('.faces__caption')?.textContent,
      document.querySelector('.faces .moodmap__sr')?.textContent])
    expect(seen[0]).toBe('Smug')
    expect(seen[1]).toContain('your app asks for it')
    expect(seen[2]).toContain('your app asks for it')
    for (const b of [page.locator('[data-surprise]'), page.getByRole('button', { name: 'Take it all off' })]) {
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    const off = page.getByRole('button', { name: 'Take it all off' })
    await off.focus()
    await page.keyboard.press('Enter')
    await expect(wearing).toHaveText('nothing')
    await expect(off).toBeFocused()
    await expect(off).toHaveAttribute('aria-disabled', 'true')
    expect(await off.evaluate((el: HTMLButtonElement) => el.disabled)).toBe(false)
  })

  test('slot tabs move by arrow keys and the slots combine', async ({ page }) => {
    const { wearing, shelf } = await openWardrobe(page)
    await shelf.locator('[data-prop="monocle"]').focus()
    await page.keyboard.press('Enter')
    await page.locator('#faces-tab-wardrobe').focus() // leave the shelf, then go to the slot tabs
    await page.locator('[data-slot="eyes"]').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('[data-slot="head"]')).toHaveAttribute('aria-selected', 'true')
    const head = page.getByRole('listbox', { name: 'Head props' })
    await expect(head.getByRole('option')).toHaveCount(11)
    await head.locator('[data-prop="crown"]').focus()
    await page.keyboard.press('Enter')
    await expect(wearing).toHaveText('monocle, crown')
  })

  test('Surprise me changes what he wears', async ({ page }) => {
    const { wearing } = await openWardrobe(page)
    const button = page.locator('[data-surprise]')
    await button.focus()
    let last = (await wearing.textContent())!
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Enter')
      await expect(wearing).not.toHaveText(last)
      last = (await wearing.textContent())!
    }
  })

  test('dragging an icon onto Otto wears it, and dropping elsewhere does not', async ({ page }) => {
    const { wearing, shelf } = await openWardrobe(page)
    // The walking Otto's canvas can stand over the shelf and take the mouse; it is not what is under test here.
    await page.addStyleTag({ content: '.otto-stage, .otto-stage * { pointer-events: none !important }' })
    const icon = shelf.locator('[data-prop="heartGlasses"]')
    await icon.scrollIntoViewIfNeeded()
    await page.waitForTimeout(800) // smooth scroll settles
    const from = (await icon.boundingBox())!
    const stage = (await page.locator('.faces__stage').boundingBox())!
    const fx = from.x + from.width / 2, fy = from.y + from.height / 2
    // Dropped on empty page background: nothing.
    await page.mouse.move(fx, fy)
    await page.mouse.down()
    await page.mouse.move(fx + 20, fy + 20, { steps: 4 })
    await expect(page.locator('.wardrobe__ghost')).toBeVisible()
    await page.mouse.up()
    await expect(wearing).toHaveText('nothing')
    // Dropped on Otto: worn. The stage may be partly off screen, so aim at the part that is in view.
    const view = page.viewportSize()!
    const ty = Math.min(Math.max(stage.y + stage.height / 2, 10), view.height - 10)
    await page.mouse.move(fx, fy)
    await page.mouse.down()
    await page.mouse.move(stage.x + stage.width / 2, ty, { steps: 8 })
    await page.mouse.up()
    await expect(wearing).toHaveText('heart glasses')
    await expect(icon).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.wardrobe__ghost')).toHaveCount(0)
  })

  test.describe('narrow', () => {
    test.use({ viewport: { width: 390, height: 800 } })
    test('no horizontal scroll with the wardrobe open', async ({ page }) => {
      const { shelf } = await openWardrobe(page)
      await expect(shelf).toBeVisible()
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(over).toBeLessThanOrEqual(0)
      const pill = (await page.locator('.faces__tabs').boundingBox())!
      expect(pill.x).toBeGreaterThanOrEqual(12)
      expect(pill.x + pill.width).toBeLessThanOrEqual(378)
      // The shelf scrolls inside itself.
      const box = (await shelf.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(390)
    })
  })
})

test.describe('play chapter', () => {
  test.setTimeout(60_000)

  test('five quick clicks on Otto make him dizzy: the card ticks, the readout says so, and he comes back', async ({ page }) => {
    await open(page)
    await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 25_000 })
    await page.locator('#play').scrollIntoViewIfNeeded()
    const card = page.locator('.play__card[data-topic="dizzy"]')
    const said = page.locator('[data-play-said]')
    await expect(card).not.toHaveAttribute('data-done', /.*/)
    await expect(said).toHaveText(/Touch him/)
    const robot = page.locator('.otto-dock .otto-robot').first()
    // Wait for him to stand still on the chapter's spot (state, not a sleep), then click his middle five times at once.
    let last = ''
    await expect.poll(async () => {
      const box = await robot.boundingBox()
      const now = box ? `${Math.round(box.x)},${Math.round(box.y)}` : ''
      const still = now !== '' && now === last
      last = now
      return still
    }, { timeout: 30_000, intervals: [300] }).toBe(true)
    const box = (await robot.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    const probe = async (label: string) => {
      const b = await robot.boundingBox()
      const panelOpen = await page.locator('.voice-assistant').count()
      const hit = await page.evaluate(([px, py]) => { const el = document.elementFromPoint(px, py); return el ? `${el.tagName}.${(el.className || '').toString().slice(0, 40)}` : 'none' }, [x, y])
      console.log(`[DIZZY-DEBUG] ${label} t=${Date.now()} robot=${b ? `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}x${Math.round(b.height)}` : 'none'} panel=${panelOpen} hit=${hit} said=${await said.textContent()}`)
    }
    await probe('before')
    for (let i = 0; i < 5; i++) { await page.mouse.click(x, y); await probe(`after click ${i + 1}`) }
    await page.waitForTimeout(500)
    await probe('500ms later')
    await expect(card).toHaveAttribute('data-done', 'true', { timeout: 10_000 })
    await expect(card.locator('.play__sr')).toHaveText('done')
    await expect(said).toHaveText('Dizzy for 3 seconds')
    // After his three seconds the face, and so the readout, are back.
    await expect.poll(() => said.textContent(), { timeout: 15_000 }).toMatch(/back to himself/)
  })

  test('grabbing and dropping him ticks the card on the drop, then the readout goes quiet', async ({ page }) => {
    await open(page)
    await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 25_000 })
    await page.locator('#play').scrollIntoViewIfNeeded()
    const robot = await settled(page)
    const card = page.locator('.play__card[data-topic="carry"]')
    const said = page.locator('[data-play-said]')
    const box = (await robot.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(350) // held longer than 200 ms, so the drag is a carry
    await page.mouse.move(x + 40, y, { steps: 4 })
    await expect(said).toHaveText('He is being carried.', { timeout: 10_000 })
    await expect(card).not.toHaveAttribute('data-done', /.*/) // picking him up ticks nothing
    await page.waitForTimeout(1600) // carried a while: a drop straight after the pick-up is inside Otto's reaction cooldown and is honestly not claimed
    await page.mouse.up()
    await expect(said).toHaveText('He is back on the ground.', { timeout: 10_000 })
    await expect(card).toHaveAttribute('data-done', 'true')
    await expect.poll(() => said.textContent(), { timeout: 15_000 }).toMatch(/Touch him/)
  })

  const settled = async (page: Page) => {
    const robot = page.locator('.otto-dock .otto-robot').first()
    let last = ''
    await expect.poll(async () => {
      const box = await robot.boundingBox()
      const now = box ? `${Math.round(box.x)},${Math.round(box.y)}` : ''
      const still = now !== '' && now === last
      last = now
      return still
    }, { timeout: 30_000, intervals: [400] }).toBe(true)
    return robot
  }
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test.describe(`stands clear, motion ${reducedMotion}`, () => {
      test.use({ viewport: { width: 1280, height: 800 }, reducedMotion })
      test('Otto settles beside the cards and the readout, not on them', async ({ page }) => {
        await open(page)
        await expect(page.locator('.site-preloader')).toHaveCount(0, { timeout: 25_000 })
        await page.locator('#play').scrollIntoViewIfNeeded()
        await expect(page.locator('.play__cards')).toBeInViewport()
        const robot = await settled(page)
        const box = (await robot.boundingBox())!
        // The robot's element is wider than he is; his footprint is the middle 60% of it (stage.ts).
        const body = { x: box.x + box.width * 0.2, y: box.y, width: box.width * 0.6, height: box.height }
        for (const sel of ['.play__cards', '.play__said']) {
          const other = (await page.locator(sel).boundingBox())!
          expect(overlap(body, other), `${sel} ${JSON.stringify(other)} vs robot ${JSON.stringify(body)}`).toBe(false)
        }
      })
    })
  }
})
