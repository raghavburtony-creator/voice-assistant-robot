import { describe, expect, it } from 'vitest'
import { contextualFace, contextualProp, layerContextual, layerProps, NO_SIGNALS } from './contextual'
import { NO_PROPS, wearing } from '../robot/robot'

describe('contextualProp', () => {
  it('has no props with no signals', () => expect(contextualProp(NO_SIGNALS)).toEqual({}))
  it('maps each signal to its slot prop', () => {
    expect(contextualProp({ dark: true })).toEqual({ eyes: 'sunglasses' })
    expect(contextualProp({ majorArrive: true })).toEqual({ head: 'partyHat' })
    expect(contextualProp({ guidedTask: true })).toEqual({ head: 'gradCap' })
    expect(contextualProp({ liveSession: true })).toEqual({ eyes: 'headsetMic' })
    expect(contextualProp({ fastScroll: true })).toEqual({ head: 'spaceHelmet' })
    expect(contextualProp({ taskFinished: true })).toEqual({ head: 'crown' })
  })
  it('lets sunglasses win the eyes over the headset', () => {
    expect(contextualProp({ dark: true, liveSession: true })).toEqual({ eyes: 'sunglasses' })
  })
  it('orders the head: crown > partyHat > spaceHelmet > gradCap', () => {
    expect(contextualProp({ taskFinished: true, majorArrive: true, fastScroll: true, guidedTask: true }).head).toBe('crown')
    expect(contextualProp({ majorArrive: true, fastScroll: true, guidedTask: true }).head).toBe('partyHat')
    expect(contextualProp({ fastScroll: true, guidedTask: true }).head).toBe('spaceHelmet')
  })
  it('fills eyes and head together', () => {
    expect(contextualProp({ dark: true, guidedTask: true })).toEqual({ eyes: 'sunglasses', head: 'gradCap' })
  })
  it('is empty when disabled', () => {
    expect(contextualProp({ dark: true, taskFinished: true, liveSession: true }, false)).toEqual({})
    expect(contextualFace({ taskFinished: true }, false)).toBeUndefined()
  })
})

describe('contextualFace', () => {
  it('suggests proud, then nervous, else nothing', () => {
    expect(contextualFace({ taskFinished: true, fastScroll: true })).toBe('proud')
    expect(contextualFace({ fastScroll: true })).toBe('nervous')
    expect(contextualFace({ dark: true, majorArrive: true })).toBeUndefined()
  })
})

describe('layerContextual', () => {
  it('uses the contextual prop where nothing was chosen', () => {
    expect(layerContextual({ eyes: 'sunglasses', head: 'crown' }, {})).toEqual({ eyes: 'sunglasses', head: 'crown' })
    expect(layerContextual({ head: 'crown' }, undefined)).toEqual({ head: 'crown' })
  })
  it('lets a chosen prop beat a contextual one in its own slot only', () => {
    const out = layerContextual({ eyes: 'sunglasses', head: 'crown' }, { head: 'topHat' })
    expect(out).toEqual({ eyes: 'sunglasses', head: 'topHat' })
  })
  it('keeps a slot taken off on purpose (null) bare', () => {
    const out = layerContextual({ eyes: 'sunglasses', head: 'crown' }, { eyes: null })
    expect(out).toEqual({ eyes: null, head: 'crown' })
    expect(wearing(NO_PROPS, out)).toEqual({ eyes: null, head: 'crown', neck: null })
  })
  it('leaves untouched slots untouched', () => {
    expect(layerContextual({}, { neck: 'bowTie' })).toEqual({ neck: 'bowTie' })
    expect(layerContextual(null, null)).toEqual({})
  })
})

describe('layerProps: host and avatar always beat the moment', () => {
  it('a host-filled slot keeps the host prop even when the moment suggests another', () => {
    const shown = layerProps(contextualProp({ dark: true, guidedTask: true }), { eyes: 'monocle', head: null, neck: null }, {})
    expect(shown).toEqual({ eyes: 'monocle', head: 'gradCap', neck: null })
  })
  it('an empty host slot takes the suggestion, and the avatar beats both', () => {
    expect(layerProps(contextualProp({ dark: true }), { eyes: null, head: null, neck: null }, {})).toMatchObject({ eyes: 'sunglasses' })
    expect(layerProps(contextualProp({ dark: true }), { eyes: 'monocle', head: null, neck: null }, { eyes: 'roundGlasses' })).toMatchObject({ eyes: 'roundGlasses' })
    expect(layerProps(contextualProp({ dark: true }), null, { eyes: null })).toMatchObject({ eyes: null })
  })
})
