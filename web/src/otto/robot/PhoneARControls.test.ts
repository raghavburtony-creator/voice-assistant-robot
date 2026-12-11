import { describe, expect, it } from 'vitest'
import { phoneARDepthDetail } from './PhoneARControls'

describe('phone AR depth detail (#219)', () => {
  it('says nothing until Otto is placed, or when depth is unavailable', () => {
    expect(phoneARDepthDetail({ placed: false, depthOcclusion: 'active' })).toBe('')
    expect(phoneARDepthDetail({ placed: true, depthOcclusion: 'unavailable' })).toBe('')
  })

  it('tells the visitor in text whether real objects can hide a placed Otto', () => {
    expect(phoneARDepthDetail({ placed: true, depthOcclusion: 'active' })).toContain('real objects in front of Otto can hide him')
    expect(phoneARDepthDetail({ placed: true, depthOcclusion: 'paused' })).toContain('drawn in front of everything')
  })
})
