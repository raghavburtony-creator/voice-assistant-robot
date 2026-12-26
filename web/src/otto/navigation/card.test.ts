// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toAssistantCard } from '../messages'
import { COPY_NOTES } from '../clipboard'
import { cardText, checkCard, type OttoCard } from './card'
import { createOttoCards, MAX_CARDS, type OttoCards } from './cards'

const HOSTILE = '<img src=x onerror=alert(1)>[go](javascript:alert(1))'

describe('checkCard: the same answer as the React kit gives (messages.ts), without zod', () => {
  const CASES: [string, unknown][] = [
    ['a plain card', { title: 'Steps', body: 'Do this.' }],
    ['everything', { title: 'Steps', body: 'Do this.', code: 'a\n\tb', follow_ups: ['Why?', 'How?'] }],
    ['markup, kept as text', { title: HOSTILE, body: HOSTILE, code: HOSTILE, follow_ups: [HOSTILE] }],
    ['control characters', { title: 'a\u0000b\u007f', body: '\u0007x\r\n\ty ', code: '\u0000a\r\n\tb\u001b[31m  \n\n', follow_ups: ['q\u0001?'] }],
    ['only control characters', { title: '\u0000\u0001', body: 'b' }],
    ['oversize', { title: 't'.repeat(500), body: 'x y '.repeat(900), code: 'z'.repeat(9000), follow_ups: ['f'.repeat(300)] }],
    ['a cut that ends on a space', { title: `${'t'.repeat(79)} tail`, body: `${'b'.repeat(599)} tail`, code: `${'c'.repeat(1999)} tail` }],
    ['a cut through an emoji', { title: `${'t'.repeat(79)}\u{1F600}`, body: 'b' }],
    ['spaces of other kinds', { title: '\u00a0\u2003a\u2028b\ufeff', body: '\u200b', code: '\u2028' }],
    ['a blank title', { title: ' \n ', body: 'b' }], ['a blank body', { title: 't', body: '\t' }],
    ['blank code', { title: 't', body: 'b', code: ' \n\t ' }], ['code undefined', { title: 't', body: 'b', code: undefined }],
    ['code null', { title: 't', body: 'b', code: null }], ['code a number', { title: 't', body: 'b', code: 5 }],
    ['title a number', { title: 5, body: 'b' }], ['body a list', { title: 't', body: ['b'] }], ['title an object', { title: { toString: () => 'x' }, body: 'b' }],
    ['no title', { body: 'b' }], ['no body', { title: 't' }],
    ['follow-ups of mixed types', { title: 't', body: 'b', follow_ups: ['', 3, null, {}, ' a ', ['b'], 'c', 'd', 'e'] }],
    ['no usable follow-ups', { title: 't', body: 'b', follow_ups: [1, ' '] }], ['ten follow-ups', { title: 't', body: 'b', follow_ups: Array(10).fill('q') }],
    ['eleven follow-ups', { title: 't', body: 'b', follow_ups: Array(11).fill('q') }], ['follow-ups a string', { title: 't', body: 'b', follow_ups: 'q' }],
    ['follow-ups null', { title: 't', body: 'b', follow_ups: null }], ['follow-ups an array-like', { title: 't', body: 'b', follow_ups: { length: 1, 0: 'q' } }],
    ['unknown keys, a link among them', { title: 't', body: 'b', href: 'javascript:alert(1)', html: '<b>', followUps: ['sneaky'] }],
    ['null', null], ['undefined', undefined], ['a string', 'card'], ['a number', 1], ['a list', []], ['a function', () => {}], ['empty', {}],
  ]
  it.each(CASES)('%s', (_, value) => expect(checkCard(value)).toEqual(toAssistantCard(value)))

  it('accepts and refuses what it should (so the two are not merely wrong together)', () => {
    expect(CASES.filter(([, value]) => !checkCard(value)).map(([name]) => name)).toEqual([
      'only control characters', 'a blank title', 'a blank body', 'code null', 'code a number', 'title a number', 'body a list', 'title an object',
      'no title', 'no body', 'eleven follow-ups', 'follow-ups a string', 'follow-ups null', 'follow-ups an array-like',
      'null', 'undefined', 'a string', 'a number', 'a list', 'a function', 'empty',
    ])
    expect(checkCard(CASES[1][1])).toEqual({ title: 'Steps', body: 'Do this.', code: 'a\n\tb', followUps: ['Why?', 'How?'] })
    const big = checkCard(CASES[5][1])!
    expect([big.title.length, big.body.length, big.code!.length, big.followUps![0].length]).toEqual([80, 600, 2000, 80])
    expect(checkCard(CASES.find(c => c[0].startsWith('unknown'))![1])).toEqual({ title: 't', body: 'b' })
  })

  it('reads as plain text', () => {
    expect(cardText({ title: 'T', body: 'b', code: 'x\ny', followUps: ['q'] })).toBe('T\n\nb\n\nx\ny')
    expect(cardText({ title: 'T', body: 'b' })).toBe('T\n\nb')
  })
})

describe('createOttoCards', () => {
  let place: HTMLElement
  let cards: OttoCards
  const root = () => place.firstElementChild!.shadowRoot!
  const articles = () => [...root().querySelectorAll('article')]
  const status = () => root().querySelector('[role=status]')!.textContent
  const press = (name: string) => {
    const found = [...root().querySelectorAll('button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name)
    if (!found) throw new Error(`no button "${name}"`)
    found.focus(); found.click()
  }
  const card = (over: Partial<OttoCard> = {}): OttoCard => ({ title: 'Install', body: 'Run this.', code: 'npm ci', followUps: ['Why?'], ...over })

  beforeEach(() => { place = document.body.appendChild(document.createElement('div')) })
  afterEach(() => { cards.dispose(); place.remove(); Reflect.deleteProperty(navigator, 'clipboard') })

  it('shows hostile text as text: no element, no link comes of it', () => {
    cards = createOttoCards(place, { onAsk: () => {} })
    cards.show(card({ title: HOSTILE, body: HOSTILE, code: HOSTILE, followUps: [HOSTILE] }))
    expect(root().querySelectorAll('img, a, script, iframe')).toHaveLength(0)
    expect(articles()[0].querySelector('p')!.textContent).toBe(HOSTILE)
    expect(articles()[0].querySelector('code')!.textContent).toBe(HOSTILE)
  })

  it('asks a follow-up only when it is pressed, and says when it could not be sent', () => {
    let open = true
    const onAsk = vi.fn(() => open)
    cards = createOttoCards(place, { onAsk })
    cards.show(card())
    expect(onAsk).not.toHaveBeenCalled()
    press('Why?')
    expect(onAsk.mock.calls).toEqual([['Why?']])
    expect(status()).toBe('Asked: Why?')
    open = false
    press('Why?')
    expect(status()).toMatch(/^Not sent/)
  })

  it('shows no follow-ups when there is nowhere to send them', () => {
    cards = createOttoCards(place)
    cards.show(card())
    expect(articles()[0].textContent).not.toContain('Why?')
  })

  it('announces a card politely, and copies it or its code on a press', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    cards = createOttoCards(place)
    cards.show(card())
    expect(status()).toBe('New card: Install')
    expect(writeText).not.toHaveBeenCalled()
    press('Copy code: Install')
    await vi.waitFor(() => expect(status()).toBe(COPY_NOTES.done))
    press('Copy card: Install')
    expect(writeText.mock.calls).toEqual([['npm ci'], ['Install\n\nRun this.\n\nnpm ci']])
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    press('Copy card: Install')
    await vi.waitFor(() => expect(status()).toBe(COPY_NOTES.failed))
  })

  it('keeps the newest few, newest first; dismissing one keeps focus with the cards', () => {
    cards = createOttoCards(place)
    for (let i = 0; i < MAX_CARDS + 2; i++) cards.show(card({ title: `Card ${i}` }))
    expect(articles().map(a => a.getAttribute('aria-label'))).toEqual([6, 5, 4, 3, 2].map(i => `Card: Card ${i}`))
    press('Dismiss: Card 6')
    expect(articles()).toHaveLength(4)
    expect(root().activeElement).toBe(root().querySelector('section'))
    for (const i of [5, 4, 3, 2]) press(`Dismiss: Card ${i}`)
    expect(root().querySelector('section')!.hidden).toBe(true)
    expect(root().activeElement).toBe(root().querySelector('[role=status]'))
  })

  it('adds nothing to the page but its own private element, and takes that away', () => {
    place.innerHTML = '<p>mine</p>'
    const styles = document.querySelectorAll('style').length
    cards = createOttoCards(place)
    cards.show(card())
    expect(document.querySelectorAll('style')).toHaveLength(styles)
    expect(place.lastElementChild!.hasAttribute('data-otto-private')).toBe(true)
    cards.dispose()
    expect(place.innerHTML).toBe('<p>mine</p>')
    cards.dispose()
  })
})
