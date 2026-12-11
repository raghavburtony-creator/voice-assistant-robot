import { describe, expect, it } from 'vitest'
import { FACE_MOOD, type RobotExpression } from '../otto/robot/robot'
import { MOOD_FACE_COUNT, MOOD_ORDER, moodPoint, nextFace } from './MoodMap'
import { nextTab } from './Faces'

const y = (f: RobotExpression) => moodPoint(f)!.y
const x = (f: RobotExpression) => moodPoint(f)!.x
const mostWired = MOOD_ORDER.reduce((a, b) => (y(b) < y(a) ? b : a))
const calmest = MOOD_ORDER.reduce((a, b) => (y(b) > y(a) ? b : a))

describe('mood map keys', () => {
  it('maps every feeling face', () => expect(MOOD_FACE_COUNT).toBe(Object.keys(FACE_MOOD).length))

  it('moves up and down on screen, and stays put at the edge', () => {
    expect(nextFace(mostWired, mostWired, 'ArrowUp')).toBe(mostWired)
    expect(nextFace(calmest, calmest, 'ArrowDown')).toBe(calmest)
    const up = nextFace('focused', 'focused', 'ArrowUp')!
    expect(y(up)).toBeLessThan(y('focused'))
    const down = nextFace('focused', 'focused', 'ArrowDown')!
    expect(y(down)).toBeGreaterThan(y('focused'))
  })

  it('moves left and right on screen', () => {
    expect(x(nextFace('focused', 'focused', 'ArrowRight')!)).toBeGreaterThan(x('focused'))
    expect(x(nextFace('focused', 'focused', 'ArrowLeft')!)).toBeLessThan(x('focused'))
  })

  it('keeps feeling order for Home and End', () => {
    expect(nextFace('happy', 'happy', 'Home')).toBe('crying')
    expect(nextFace('happy', 'happy', 'End')).toBe(MOOD_ORDER[MOOD_ORDER.length - 1])
  })

  it('selects first when nothing is selected, and ignores other keys', () => {
    // A status face (not on the map) is selected: the first arrow only selects the tabbable face.
    expect(nextFace('searching', 'curious', 'ArrowRight')).toBe('curious')
    expect(nextFace(null, 'curious', 'ArrowDown')).toBe('curious')
    expect(nextFace('happy', 'happy', 'Enter')).toBe('happy')
    expect(nextFace('happy', 'happy', 'a')).toBeNull()
  })
})

describe('mood map keys from the focused option', () => {
  it('moves from the focused face, not the selected one', () => {
    // Selected is the cycled face; focus is elsewhere. The arrow must act from the focus.
    const fromSelected = nextFace('happy', 'happy', 'ArrowRight')
    const fromFocus = nextFace('happy', 'happy', 'ArrowRight', 'sad')
    expect(fromFocus).toBe(nextFace('sad', 'sad', 'ArrowRight'))
    expect(fromFocus).not.toBe(fromSelected)
  })
  it('a focused option steps even when nothing on the map is selected', () => {
    expect(nextFace('searching', 'curious', 'ArrowRight', 'sad')).toBe(nextFace('sad', 'sad', 'ArrowRight'))
  })
  it('Enter and Space pick the focused face; Home and End ignore focus', () => {
    expect(nextFace('happy', 'happy', 'Enter', 'sad')).toBe('sad')
    expect(nextFace('happy', 'happy', ' ', 'sad')).toBe('sad')
    expect(nextFace('happy', 'happy', 'Home', 'sad')).toBe('crying')
  })
})

describe('faces tabs', () => {
  it('wraps both ways and jumps with Home and End', () => {
    expect(nextTab(2, 'ArrowRight', 3)).toBe(0)
    expect(nextTab(0, 'ArrowLeft', 3)).toBe(2)
    expect(nextTab(1, 'Home', 3)).toBe(0)
    expect(nextTab(0, 'End', 3)).toBe(2)
    expect(nextTab(0, 'ArrowDown', 3)).toBeNull()
  })
})
