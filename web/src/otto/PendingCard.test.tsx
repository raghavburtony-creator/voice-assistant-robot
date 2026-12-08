// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PendingCardView } from './VoiceAssistant'
import type { PendingCard } from './useVoiceAssistant'

const NOW = 1_700_000_000
const card = (reason: PendingCard['reason'], over: Partial<PendingCard> = {}): PendingCard => ({
  kind: 'task', id: 'p-1', reason, action: 'Send the weekly report', risk: 'high', expires_at: NOW + 600, token: 'tok-tok-tok-tok-tok', ...over,
})
const html = (c: PendingCard, now = NOW) => renderToStaticMarkup(<PendingCardView card={c} now={now} onAnswer={() => true} onDismiss={() => {}} />)
const buttons = (markup: string) => [...markup.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m => m[1])

describe('a pending card is text with one button set per reason (D-06)', () => {
  it.each([
    ['approval', 'Needs your approval', ['Approve', 'Deny']],
    ['confirmation', 'Needs your confirmation', ['Confirm', 'Cancel']],
    ['retry', 'Something went wrong. Try again?', ['Try again', 'Give up']],
    ['input', 'Needs your answer', ['Send']],
  ] as const)('%s', (reason, heading, expected) => {
    const markup = html(card(reason))
    expect(markup).toContain(heading)
    expect(markup).toContain('Send the weekly report')  // the action, as text
    expect(markup).toContain('Risk: high.')
    expect(markup).toMatch(/Answer by /)
    expect(buttons(markup)).toEqual(expected)
    expect(markup).not.toContain('<a ')  // no links on a card (D-18)
  })

  it('a text field for an input, a label for it, and no secret token in the page text', () => {
    const markup = html(card('input'))
    expect(markup).toContain('<input')
    expect(markup).toContain('Your answer')
    expect(markup).not.toContain('tok-tok')
  })

  it('an expired card, by the clock or by the server, says Expired and can only be dismissed', () => {
    for (const markup of [html(card('approval'), NOW + 601), html(card('approval', { expired: true }))]) {
      expect(markup).toContain('Expired.')
      expect(buttons(markup)).toEqual(['Dismiss'])
    }
  })
})
