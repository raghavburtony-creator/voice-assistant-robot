import { describe, expect, it } from 'vitest'
import { statusKind, visualStatus, type StatusKind, type TurnPhase } from './statusView'

describe('the status line for a visitor who cannot rely on sound (D-47: visual-status)', () => {
  const view = (status: Parameters<typeof visualStatus>[0], turn: TurnPhase, typing = false) => visualStatus(status, turn, { typing, fallback: `The panel says ${status}.` })

  it('every state has its own words and its own icon: listening, thinking, answering, done, error', () => {
    const states = [view('listening', 'idle'), view('listening', 'thinking'), view('speaking', 'answering'), view('listening', 'done'), view('error', 'idle')]
    expect(states.map(s => s.kind)).toEqual(['listening', 'thinking', 'answering', 'done', 'error'])
    expect(new Set(states.map(s => s.icon)).size).toBe(5) // never told apart by colour alone
    expect(new Set(states.map(s => s.text)).size).toBe(5)
    for (const s of states) expect(s.text.length).toBeGreaterThan(0)
  })

  it('the connection states keep the panel\'s own wording', () => {
    for (const status of ['idle', 'connecting', 'ended', 'error'] as const) expect(view(status, 'thinking').text).toBe(`The panel says ${status}.`)
  })

  it('a turn only matters while the conversation is open', () => {
    for (const turn of ['thinking', 'answering', 'done'] as const) expect(statusKind('connecting', turn)).toBe('connecting')
  })

  it('Otto speaking is answering, whatever the turn says', () => {
    for (const turn of ['idle', 'done'] as const) expect(statusKind('speaking', turn)).toBe('answering')
  })

  it('a typing visitor is told to type, not to speak', () => {
    expect(view('listening', 'idle', true).text).toMatch(/type/i)
    expect(view('listening', 'done', true).text).toMatch(/type/i)
    expect(view('listening', 'done', false).text).not.toMatch(/type/i)
  })

  it('has an icon for every kind', () => {
    const kinds: StatusKind[] = ['idle', 'connecting', 'listening', 'thinking', 'answering', 'done', 'ended', 'error']
    for (const kind of kinds) {
      const status = kind === 'answering' ? 'speaking' : kind === 'thinking' || kind === 'done' ? 'listening' : kind
      expect(visualStatus(status as Parameters<typeof visualStatus>[0], kind === 'thinking' ? 'thinking' : kind === 'done' ? 'done' : 'idle', { typing: false, fallback: 'x' }).icon).toBeTruthy()
    }
  })
})
