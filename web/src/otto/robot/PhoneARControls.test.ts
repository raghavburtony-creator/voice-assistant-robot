import { describe, expect, it } from 'vitest'
import { phoneARDepthDetail, phoneARPlacementStatus } from './PhoneARControls'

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

describe('phone AR placement status (D-06)', () => {
  const base = { placementMode: 'surface' as const, placed: false, placementNotice: null as string | null }

  it('shows a notice set while aiming, so a lost hit or a failed placement reaches the immersive overlay', () => {
    expect(phoneARPlacementStatus({ ...base, placementNotice: 'No valid surface or target pose was detected. Aim again and retry.' }))
      .toBe('No valid surface or target pose was detected. Aim again and retry.')
  })

  it('keeps showing a notice once placed, and falls back to the placed line without one', () => {
    expect(phoneARPlacementStatus({ ...base, placed: true, placementNotice: 'Otto is anchored to the surface you selected.' }))
      .toBe('Otto is anchored to the surface you selected.')
    expect(phoneARPlacementStatus({ ...base, placed: true })).toBe('Otto is placed at the pose you selected.')
  })

  it('keeps the restoring text unless a notice is set', () => {
    expect(phoneARPlacementStatus({ ...base, restoringPlacement: true })).toBe('Bringing Otto back to the spot you saved…')
    expect(phoneARPlacementStatus({ ...base, restoringPlacement: true, placementNotice: 'Otto is floating in front of you.' }))
      .toBe('Otto is floating in front of you.')
  })

  it('gives the plain aim hint for each mode when there is no notice', () => {
    expect(phoneARPlacementStatus(base)).toContain('until a surface is detected')
    expect(phoneARPlacementStatus({ ...base, placementMode: 'object' })).toContain('real-world target')
  })
})
