import { describe, expect, it } from 'vitest'
// The pure part of web/scripts/draft-site-content.mjs: what it makes of the text it saw, without a browser.
import { buildContentDraft, chunk, MAX_HEADING_CHARS, MAX_PASSAGES, MAX_TEXT_CHARS } from '../../../scripts/draft-site-content.mjs'

const site = {
  pages: {
    home: { title: 'Home', path: '/' },
    help: { title: 'Help', path: '/help', sections: { returns: { label: 'the returns policy', anchor: 'returns' } } },
  },
}

describe('chunk', () => {
  it('keeps whole lines together while they fit, then whole sentences', () => {
    expect(chunk(['one two', 'three'], 13)).toEqual(['one two\nthree'])
    expect(chunk(['one two', 'three'], 12)).toEqual(['one two', 'three'])
    expect(chunk(['First one. Second one. Third.'], 22)).toEqual(['First one. Second one.', 'Third.'])
    expect(chunk(['一二三。四五六。'], 5)).toEqual(['一二三。', '四五六。'])
    expect(chunk([], 10)).toEqual([])
  })

  it('cuts a sentence that is too long at a word, or anywhere when it has none, and loses nothing', () => {
    const text = 'word '.repeat(60).trim()
    const cut = chunk([text], 50)
    expect(cut.every(c => c.length <= 50 && !c.startsWith(' '))).toBe(true)
    expect(cut.join(' ')).toBe(text)
    expect(chunk(['x'.repeat(25)], 10)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'xxxxx'])
    // Never half an emoji: the server refuses a lone surrogate.
    const smiles = chunk(['😀'.repeat(20)], 9)
    expect(smiles.join('')).toBe('😀'.repeat(20))
    expect(smiles.every(c => !/\p{Surrogate}/u.test(c) && c.length <= 9)).toBe(true)
  })
})

describe('buildContentDraft', () => {
  it('files text under its page, its section and its heading', () => {
    const { draft, left } = buildContentDraft(site, [
      { page: 'home', parts: [{ heading: 'Welcome', lines: ['  We sell\n\tcoffee. ', ''] }] },
      { page: 'help', parts: [
        { heading: 'Returns', section: 'returns', headingSection: 'returns', lines: ['30 days.', 'Unused items only.'] },
        { heading: 'Help', section: 'returns', lines: ['Keep the receipt.'] }, // a marked paragraph under the page's heading
        { heading: '', lines: ['Loose words.'] },
        { heading: 'Odd', section: 'gone', lines: ['Not in the site map.'] },
      ] },
    ])
    expect(left).toBe(0)
    expect(draft).toEqual({ version: 1, passages: [
      { page: 'home', heading: 'Welcome', text: 'We sell coffee.' },
      { page: 'help', section: 'returns', heading: 'Returns', text: '30 days.\nUnused items only.' },
      { page: 'help', section: 'returns', heading: 'the returns policy', text: 'Keep the receipt.' },
      { page: 'help', heading: 'Help', text: 'Loose words.' },
      { page: 'help', heading: 'Odd', text: 'Not in the site map.' },
    ] })
  })

  it('drops what every page says and what one page says twice, and pages the site map does not have', () => {
    const banner = { heading: '', lines: ['Free delivery this week!'] }
    const { draft } = buildContentDraft(site, [
      { page: 'home', parts: [banner, { heading: 'A', lines: ['One.', 'One.'] }, { heading: 'B', lines: ['One.'] }] },
      { page: 'help', parts: [banner] },
      { page: 'admin', parts: [banner, { heading: 'Secret', lines: ['Hidden.'] }] },
    ])
    expect(draft.passages).toEqual([{ page: 'home', heading: 'A', text: 'One.' }])
    // On a one-page site nothing counts as the frame.
    expect(buildContentDraft(site, [{ page: 'home', parts: [banner] }]).draft.passages).toHaveLength(1)
  })

  it('stays inside the limits the server checks', () => {
    const long = { heading: `H${'h'.repeat(300)}`, lines: [`Bad\u0000\u0007 \uD800 ${'Many words here. '.repeat(300)}`] }
    const parts = Array.from({ length: MAX_PASSAGES + 20 }, (_, i) => ({ heading: `P${i}`, lines: [`Text ${i}.`] }))
    const { draft, left } = buildContentDraft(site, [{ page: 'home', parts: [long, ...parts] }])
    expect(draft.passages).toHaveLength(MAX_PASSAGES)
    expect(left).toBeGreaterThan(20)
    for (const p of draft.passages) {
      expect(p.heading.length).toBeLessThanOrEqual(MAX_HEADING_CHARS)
      expect(p.text.length).toBeLessThanOrEqual(MAX_TEXT_CHARS)
      expect(p.text).not.toMatch(/[\u0000-\u0009\u000B-\u001F\u007F]/)
      expect(p.text).not.toMatch(/\p{Surrogate}/u)
    }
    expect(draft.passages[1].heading).toMatch(/ \(part 2\)$/)
    // Hindi takes three bytes a letter, so the file's size runs out before the count does.
    const wide = Array.from({ length: MAX_PASSAGES }, (_, i) => ({ heading: `P${i}`, lines: [`${i} ${'क'.repeat(MAX_TEXT_CHARS - 5)}`] }))
    const big = buildContentDraft(site, [{ page: 'home', parts: wide }])
    expect(big.left).toBeGreaterThan(0)
    expect(new TextEncoder().encode(JSON.stringify(big.draft, null, 2)).length).toBeLessThan(1024 * 1024)
  })
})
