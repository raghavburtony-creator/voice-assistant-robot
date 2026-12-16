// Checks that src/site.json still matches the site (D-45): every page opens and every section on it can be found and is
// drawn. Run it against a running copy of your site before you deploy:
//
//   npm run check:site-map -- --base http://localhost:5173
//
// It exits 1 when a section is missing, and warns when a section can only be found by a CSS selector (selectors break
// when the markup changes; prefer an element id as `anchor`, or a data-otto-target as `target`). A target registered in
// code with registerGuideTarget can't be seen from outside the app: give such a section an `anchor` too, or ignore the
// line for it. Set PLAYWRIGHT_CHROMIUM to use a Chromium already on the machine.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const at = args.indexOf('--base')
const base = at >= 0 ? args[at + 1] : process.env.SITE_BASE_URL
const file = args.includes('--file') ? args[args.indexOf('--file') + 1] : resolve(dirname(fileURLToPath(import.meta.url)), '../src/site.json')
if (!base) {
  console.error('Usage: npm run check:site-map -- --base http://localhost:5173 [--file path/to/site.json]')
  process.exit(2)
}

const site = JSON.parse(readFileSync(file, 'utf8'))
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {})
const page = await browser.newPage()
let missing = 0
let warnings = 0

for (const [pageId, spec] of Object.entries(site.pages)) {
  const url = new URL(spec.path, base).href
  try {
    await page.goto(url, { waitUntil: 'load' })
  } catch (error) {
    console.log(`✗ ${pageId}: could not open ${url} (${error.message.split('\n')[0]})`)
    missing += Object.keys(spec.sections ?? {}).length || 1
    continue
  }
  console.log(`  ${pageId} (${url})`)
  for (const [sectionId, section] of Object.entries(spec.sections ?? {})) {
    // The same order as findSection in src/otto/guidance/lead.ts: anchor, then target, then selector. Waits a little,
    // like Otto does, for content that is drawn late.
    const found = await page.waitForFunction(({ anchor, target, selector }) => {
      const drawn = e => e && e.getClientRects().length > 0 && !e.closest('[data-otto-private]')
      if (anchor && drawn(document.getElementById(anchor))) return 'anchor'
      if (target && drawn(document.querySelector(`[data-otto-target="${CSS.escape(target)}"]`))) return 'target'
      try { if (selector && drawn(document.querySelector(selector))) return 'selector' } catch { /* bad selector */ }
      return false
    }, section, { timeout: 3000 }).then(handle => handle.jsonValue()).catch(() => null)
    const id = `${pageId}.${sectionId}`
    if (!found) { missing++; console.log(`  ✗ ${id}: not found (${section.label})`) }
    else if (found === 'selector') { warnings++; console.log(`  ! ${id}: found only by its selector; add an anchor or a target`) }
    else console.log(`  ✓ ${id}: found by ${found}`)
  }
}

await browser.close()
console.log(`\n${missing ? `${missing} missing` : 'Every section was found'}${warnings ? `, ${warnings} found only by a selector` : ''}.`)
process.exit(missing ? 1 : 0)
