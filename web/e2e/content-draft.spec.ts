import { readFileSync } from 'node:fs'
import { test, expect } from './helpers'
import { buildContentDraft, crawlContent } from '../scripts/draft-site-content.mjs'

// The content crawler against the demos in this repo, and against a page made of everything it must leave out.
const read = (name: string) => JSON.parse(readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'))
const site = read('site.json')

for (const [name, base, says] of [['the React demo', '/', 'This app saves none of it.'], ['the plain page', '/embed.html', 'This site saves none of it.']] as const) {
  test(`drafting the content of ${name} files its text under pages and sections`, async ({ page, baseURL }) => {
    const { seen, missed } = await crawlContent(page, new URL(base, baseURL).href, site, { settleMs: 300 })
    expect(missed).toEqual([])
    const { draft } = buildContentDraft(site, seen)
    const about = draft.passages.filter(p => p.page === 'about')
    // The marked paragraph is its section's; the line after it belongs to the page alone.
    expect(about).toEqual([
      { page: 'about', section: 'privacy', heading: 'the privacy note', text: expect.stringContaining(says) },
      { page: 'about', heading: 'About', text: expect.stringContaining('To report a problem') },
    ])
    expect(new Set(draft.passages.map(p => p.page))).toEqual(new Set(['home', 'features', 'about']))
    // No menu, no buttons, no status line, nothing of Otto's own panel.
    const all = JSON.stringify(draft)
    for (const left of ['Show me around', 'Show a message"', 'Talk to Otto"', 'Not connected', 'Otto voice kit"', 'Send']) expect(all).not.toContain(left)
  })
}

test('the shipped content is what the demo pages say, word for word', async ({ page, baseURL }) => {
  const { seen } = await crawlContent(page, new URL('/', baseURL).href, site, { settleMs: 300 })
  for (const passage of read('site.content.json').passages as { page: string; text: string }[]) {
    const said = seen.find(s => s.page === passage.page)!.parts.flatMap(p => p.lines).join('\n')
    for (const line of passage.text.split('\n')) expect(said).toContain(line)
  }
})

const TRICKY = `<!doctype html><title>Shop</title><style>.gone { display: none } td { padding: 2px }</style>
<header><h1>Header brand</h1></header><nav>Menu words</nav>
<main>
  <header><h1>Help <em>centre</em></h1></header>
  <p>Welcome<br>to help. <b>Bold</b>ly plain.</p>
  <h2 id="returns">Returns</h2><p>Send it back in 30 days.</p>
  <h3>Exceptions</h3><ul><li>Food</li><li>Gift cards</li></ul>
  <h2>Prices</h2><table><tr><th>Plan</th><th>Price</th></tr><tr><td>Basic</td><td>5 euros</td></tr></table>
  <h2><button>Is it safe?</button></h2><div>Yes, it is.</div>
  <h2>Account</h2>
  <div data-otto-private>Balance 1234 <p>IBAN DE00</p></div>
  <form><label>Card <input value="4111 typed"></label><textarea>typed note</textarea><select><option selected>picked option</option></select>
    <div contenteditable="true">typed draft</div><button>Pay now</button><p>We never store cards.</p></form>
  <p class="gone">Hidden words</p><p style="visibility:hidden">Unseen words</p><p aria-hidden="true">Decoration</p>
  <div role="status">Saved just now</div><dialog open>Cookie dialog</dialog><script>var scripted = 1</script>
  <div class="voice-assistant">Panel words</div><otto-mascot>Mascot words</otto-mascot>
</main><footer>Footer words</footer>`

test('private parts, form values, hidden text and the page\'s frame never reach the draft', async ({ page, baseURL, errors }) => {
  await page.route('**/tricky', route => route.fulfill({ contentType: 'text/html', body: TRICKY }))
  await page.route('**/broken', route => route.fulfill({ status: 404, contentType: 'text/html', body: '<main>Not found words</main>' }))
  await page.route('**/moved', route => route.fulfill({ contentType: 'text/html', body: '<main>Sign in words</main><script>history.replaceState(null, "", "/sign-in")</script>' }))
  const shop = { pages: {
    help: { title: 'Help', path: '/tricky', sections: { returns: { label: 'returns', anchor: 'returns' } } },
    broken: { title: 'Broken', path: '/broken' }, moved: { title: 'Moved', path: '/moved' },
  } }
  const { seen, missed } = await crawlContent(page, baseURL!, shop, { settleMs: 50 })
  expect(missed.map(m => m.page)).toEqual(['broken', 'moved'])
  // The one page error here is the 404 this test asked for.
  expect(errors.splice(0)).toEqual([expect.stringContaining('status of 404')])
  expect(buildContentDraft(shop, seen).draft.passages).toEqual([
    { page: 'help', heading: 'Help centre', text: 'Welcome\nto help. Boldly plain.' },
    { page: 'help', section: 'returns', heading: 'Returns', text: 'Send it back in 30 days.' },
    { page: 'help', section: 'returns', heading: 'Exceptions', text: 'Food\nGift cards' }, // still under the marked heading
    { page: 'help', heading: 'Prices', text: 'Plan, Price\nBasic, 5 euros' },
    { page: 'help', heading: 'Is it safe?', text: 'Yes, it is.' },
    { page: 'help', heading: 'Account', text: 'We never store cards.' },
  ])
})
