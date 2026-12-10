// @vitest-environment happy-dom
// What he wears, from the element's attributes: valid names reach the controller's setProp, anything else takes the slot off.
import { describe, expect, it, vi } from 'vitest'
import { NO_PROPS, type PropSet } from '../robot/robot'

const calls: [string, string | null][] = []
vi.mock('./createOtto', () => ({
  createOtto: () => {
    let worn: PropSet = { ...NO_PROPS }
    return {
      disposed: false, state: 'idle', dispose() {}, setState() {}, setFace() {}, replaceConfig() {},
      setProp(slot: keyof PropSet, name: string | null) { calls.push([slot, name]); worn = { ...worn, [slot]: name } },
      getProps: () => ({ ...worn }),
    }
  },
}))

const { defineOttoMascot } = await import('./element')
defineOttoMascot()

const make = (attrs: Record<string, string> = {}) => {
  const el = document.createElement('otto-mascot')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.append(el)
  return el
}

describe('<otto-mascot> props', () => {
  it('applies the three attributes when it connects, and when they change', () => {
    calls.length = 0
    const el = make({ 'eyes-prop': 'sunglasses', 'head-prop': 'gradCap', 'neck-prop': 'bowTie' })
    expect(calls).toEqual([['eyes', 'sunglasses'], ['head', 'gradCap'], ['neck', 'bowTie']])
    calls.length = 0
    el.setAttribute('head-prop', 'crown')
    expect(calls).toEqual([['head', 'crown']])
    el.remove()
  })

  it('ignores a name that is not for the slot, and an empty or removed attribute takes it off', () => {
    const el = make({ 'eyes-prop': 'gradCap' }) // a head prop in the eyes slot
    calls.length = 0
    el.setAttribute('neck-prop', 'nonsense')
    el.setAttribute('head-prop', 'topHat')
    el.setAttribute('head-prop', '')
    el.removeAttribute('head-prop')
    expect(calls).toEqual([['neck', null], ['head', 'topHat'], ['head', null], ['head', null]])
    el.remove()
  })

  it('setProp and getProps mirror the attributes, and refuse invalid names', () => {
    const el = make()
    el.setProp('eyes', 'monocle')
    el.setProp('head', 'bowTie' as never)
    el.setProp('bogus' as never, 'crown' as never)
    expect(el.getAttribute('eyes-prop')).toBe('monocle')
    expect(el.hasAttribute('head-prop')).toBe(false)
    expect(el.getProps()).toEqual({ eyes: 'monocle', head: null, neck: null })
    el.setProp('eyes', null)
    expect(el.getProps()).toEqual(NO_PROPS)
    el.remove()
  })
})
