import { describe, expect, it } from 'vitest'
import * as hook from './usePhoneAR'
import * as core from './phoneAR'

describe('usePhoneAR re-exports', () => {
  it('keeps the pure phone AR rules importable from the hook module', () => {
    expect(hook.phoneARPlacementMatrix).toBe(core.phoneARPlacementMatrix)
    expect(hook.phoneARTouchActions).toBe(core.phoneARTouchActions)
    expect(hook.phoneARSessionInit).toBe(core.phoneARSessionInit)
    expect(hook.supportsPhoneAR).toBe(core.supportsPhoneAR)
    expect(typeof hook.usePhoneAR).toBe('function')
  })
})
