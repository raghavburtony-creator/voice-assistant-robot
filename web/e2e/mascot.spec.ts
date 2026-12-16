import { test, expect, hasWebGL2, liveContexts, createdContexts } from './helpers'
import type { Page } from '@playwright/test'

type Otto = HTMLElement & { playGesture(name: string, o?: { force?: boolean }): unknown }

// Resolves once the playground's own <otto-mascot> is upgraded and has fired otto:ready (or already did: the log shows it).
async function ready(page: Page) {
  await page.goto('/preview/')
  await expect(page.locator('#log')).toContainText('otto:ready')
  // Startup creates a context, then replaces it; wait until that has settled.
  await page.waitForTimeout(800)
  if (await hasWebGL2(page)) await expect.poll(() => liveContexts(page)).toBe(1)
}

test('<otto-mascot> mounts, fires otto:ready and draws in its shadow root', async ({ page }) => {
  await ready(page)
  if (await hasWebGL2(page)) {
    await expect.poll(() => page.evaluate(() => document.querySelector('otto-mascot')!.shadowRoot?.querySelectorAll('canvas').length)).toBe(1)
    expect(await liveContexts(page)).toBe(1)
  } else {
    // Documented fallback: no WebGL 2 means otto:error 'no-webgl' and the text still works.
    await expect(page.locator('#log')).toContainText('no-webgl')
  }
})

test('20 mount/unmount cycles leak no WebGL contexts and raise no errors', async ({ page }) => {
  // 40 WebGL mounts on software WebGL. Passing CI runs took 39 to 57 s against the old 60 s budget, so a busy runner
  // tipped it over. A real hang still fails: the playground's counter stops at "cycle n of 20", and our own loop names its cycle.
  test.setTimeout(120_000)
  await ready(page)
  const webgl = await hasWebGL2(page)
  const baseline = await liveContexts(page)
  expect(baseline).toBeLessThanOrEqual(1)

  // Count the programs built from the "faces" fragment source (#define OTTO_FACES 1), and every program made and deleted.
  await page.evaluate(() => {
    const w = window as unknown as { __prog: { created: number; deleted: number; faces: number } }
    w.__prog = { created: 0, deleted: 0, faces: 0 }
    const proto = WebGL2RenderingContext.prototype
    const create = proto.createProgram, del = proto.deleteProgram, source = proto.shaderSource
    proto.createProgram = function (this: WebGL2RenderingContext) { w.__prog.created++; return create.call(this) }
    proto.deleteProgram = function (this: WebGL2RenderingContext, p: WebGLProgram | null) { if (p) w.__prog.deleted++; return del.call(this, p) }
    proto.shaderSource = function (this: WebGL2RenderingContext, sh: WebGLShader, src: string) { if (src.includes('#define OTTO_FACES 1')) w.__prog.faces++; return source.call(this, sh, src) }
  })
  const programs = () => page.evaluate(() => (window as unknown as { __prog: { created: number; deleted: number; faces: number } }).__prog)

  // The playground's own cycle test.
  await page.getByRole('button', { name: 'Mount and unmount 20 times' }).click()
  await expect(page.locator('#cycle-out')).toHaveText('20 mount and unmount cycles done', { timeout: 50_000 })
  await expect.poll(() => liveContexts(page)).toBe(baseline)
  // Each of its 20 mounts wore a glyph face, so each built the faces program.
  const playground = await programs()
  if (webgl) expect(playground.faces, 'faces programs built by the playground cycle').toBeGreaterThanOrEqual(20)

  // Our own loop, checking the count after every cycle, not just at the end.
  // Each mount has its own 15 s bound, so a hang names its cycle instead of only hitting the test timeout, and the
  // time per cycle is kept, so a failure shows whether the runner was slow or each mount got slower.
  const { counts, ms } = await page.evaluate(async () => {
    const counts: number[] = []
    const ms: number[] = []
    for (let i = 0; i < 20; i++) {
      const start = performance.now()
      const el = document.createElement('otto-mascot')
      // Battery-eye face: needs the second ("faces") shader program, so every cycle builds and then releases both.
      el.setAttribute('face', 'lowBattery')
      document.body.append(el)
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`cycle ${i + 1} of 20: no otto:ready after 15 s; ms per cycle so far: ${ms}`)), 15_000)
        el.addEventListener('otto:ready', () => { clearTimeout(timer); resolve() }, { once: true })
      })
      await new Promise(r => setTimeout(r, 100))
      // At least one frame drawn with the face, so the faces program has really been built before the unmount.
      for (let f = 0; f < 3; f++) await new Promise(r => requestAnimationFrame(r))
      el.remove()
      await new Promise(r => setTimeout(r, 50))
      const w = window as unknown as { __gl: { ctx: WebGL2RenderingContext[] } }
      counts.push(w.__gl.ctx.filter(c => !c.isContextLost()).length)
      ms.push(Math.round(performance.now() - start))
    }
    return { counts, ms }
  })
  // Each count may include the one just removed while it is still being released, but must not climb.
  expect(Math.max(...counts), `live contexts after each cycle: ${counts}; ms per cycle: ${ms}`).toBeLessThanOrEqual(baseline + 1)
  await expect.poll(() => liveContexts(page)).toBe(baseline)
  if (webgl) expect(await createdContexts(page)).toBeGreaterThan(20) // the loop really did create contexts
  if (webgl) {
    const after = await programs()
    // Each of our 20 mounts built the faces program, and the programs were deleted again on unmount. The page's own
    // persistent mascot may still hold its programs (the backdrop, the plain and faces mesh programs, and the props
    // pass: D-42), so allow those four; a per-cycle leak would leave 20+.
    expect(after.faces - playground.faces, 'faces programs built by our loop').toBeGreaterThanOrEqual(20)
    expect(after.created - after.deleted, `programs created ${after.created}, deleted ${after.deleted}`).toBeLessThanOrEqual(4)
  }
})

test('playGesture fires otto:gesturestart then otto:gestureend with the name', async ({ page }) => {
  await ready(page)
  const events = page.evaluate(() => new Promise<string[]>(resolve => {
    const el = document.querySelector('otto-mascot') as Otto
    const seen: string[] = []
    for (const type of ['otto:gesturestart', 'otto:gestureend'])
      el.addEventListener(type, e => {
        seen.push(`${type}:${(e as CustomEvent).detail?.name}`)
        if (type === 'otto:gestureend') resolve(seen)
      })
    el.playGesture('celebrate', { force: true })
  }))
  expect(await events).toEqual(['otto:gesturestart:celebrate', 'otto:gestureend:celebrate'])
})

test('every theme applies live without errors or a new WebGL context', async ({ page }) => {
  await ready(page)
  const created = await createdContexts(page)
  const live = await liveContexts(page)
  for (const theme of ['midnight', 'cyber', 'minimal', 'default']) {
    await page.evaluate(t => document.querySelector('otto-mascot')!.setAttribute('theme', t), theme)
    await page.waitForTimeout(150) // let a few frames render under the new theme
    expect(await createdContexts(page), theme).toBe(created)
    expect(await liveContexts(page), theme).toBe(live)
  }
})

test('eyes-prop, head-prop and neck-prop round-trip, and bad values are refused, without errors', async ({ page }) => {
  await ready(page)
  const result = await page.evaluate(async () => {
    const el = document.querySelector('otto-mascot') as HTMLElement & {
      setProp(slot: string, name: string | null): void
      getProps(): Record<string, string | null>
    }
    el.setAttribute('eyes-prop', 'sunglasses')
    el.setAttribute('head-prop', 'gradCap')
    el.setAttribute('neck-prop', 'bowTie')
    await new Promise(r => setTimeout(r, 150))
    const worn = el.getProps()
    el.setProp('head', 'crown')
    el.setProp('neck', 'gradCap') // a head prop in the neck slot: refused
    const after = { head: el.getAttribute('head-prop'), neck: el.getAttribute('neck-prop') }
    el.setProp('eyes', null)
    el.removeAttribute('head-prop')
    el.removeAttribute('neck-prop')
    await new Promise(r => setTimeout(r, 150))
    return { worn, after, off: el.getProps() }
  })
  expect(result.worn).toEqual({ eyes: 'sunglasses', head: 'gradCap', neck: 'bowTie' })
  expect(result.after).toEqual({ head: 'crown', neck: 'bowTie' })
  expect(result.off).toEqual({ eyes: null, head: null, neck: null })
}) 
