import { useEffect, useRef } from 'react'
import { phoneARFrameLine, phoneARTouchActions, type PhoneARControls as PhoneARState, type PhoneARTouchActionId } from './usePhoneAR'

type Props = { ar: PhoneARState }

/**
 * The announced status. It changes only when the stage changes (aiming, then placed or a notice), never on every
 * hit-test flicker, so a screen reader is not interrupted as the phone moves.
 */
export function phoneARPlacementStatus(
  ar: Pick<PhoneARState, 'placementMode' | 'placed' | 'placementNotice'> & Partial<Pick<PhoneARState, 'restoringPlacement'>>,
): string {
  // A notice is the newest thing the hook told the visitor (a lost hit, a fallback, a save result), so it wins over
  // every stage line. It is set and cleared only by stage changes in usePhoneAR, never by hit-test flicker.
  if (ar.placementNotice) return ar.placementNotice
  if (ar.placed) return 'Otto is placed at the pose you selected.'
  if (ar.restoringPlacement) return 'Bringing Otto back to the spot you saved…'
  return ar.placementMode === 'surface'
    ? 'Move your phone slowly until a surface is detected, then place Otto.'
    : 'Aim at the real-world target you want Otto attached to, then place Otto.'
}

/** Quiet, non-live detail: whether a hit is ready and whether a pinch is on offer. Hand input only ever adds a shortcut. */
export function phoneARPlacementDetail(ar: Pick<PhoneARState, 'placed' | 'hasPlacementHit' | 'handInput'>): string {
  if (ar.handInput === 'available') {
    return ar.placed
      ? 'Hand tracking is on. The buttons always work.'
      : (ar.hasPlacementHit ? 'Target found. ' : '') + 'Hand tracking is on: pinch confirms a placement. The buttons always work.'
  }
  return ar.placed ? '' : (ar.hasPlacementHit ? 'Target found. ' : '') + 'Use the buttons to place Otto.'
}

/**
 * Quiet, non-live detail about depth occlusion (#219), shown once Otto is placed. Silent when depth is unavailable:
 * Otto is then drawn exactly as before, so there is nothing for the visitor to act on.
 */
export function phoneARDepthDetail(ar: Pick<PhoneARState, 'placed' | 'depthOcclusion'>): string {
  if (!ar.placed) return ''
  if (ar.depthOcclusion === 'active') return 'Depth is on: real objects in front of Otto can hide him.'
  if (ar.depthOcclusion === 'paused') return 'Depth is not ready, so Otto is drawn in front of everything.'
  return ''
}

/**
 * The AR session's DOM overlay: large touch targets for place, reposition, return to floating and exit. Rendered inside
 * the XR DOM-overlay root, so it works in an immersive session without any hand or controller input.
 */
export default function PhoneARControls({ ar }: Props) {
  const active = ar.phase === 'active'
  const placing = active && ar.placementMode !== 'floating'
  const actions = phoneARTouchActions({ mode: ar.placementMode, placed: ar.placed, hasHit: ar.hasPlacementHit })
  const groupRef = useRef<HTMLDivElement>(null)
  const exitRef = useRef<HTMLButtonElement>(null)
  const forgetRef = useRef<HTMLButtonElement>(null)
  const lastSave = useRef(ar.placementSave)
  const wasPlacing = useRef(false)
  const groupKey = placing ? (ar.placed ? 'placed' : 'choosing') : 'none'

  // The button that was pressed unmounts when the group switches; send focus to the new group so keyboard and
  // switch-access users are not dropped back to the page behind the overlay.
  useEffect(() => {
    if (groupKey !== 'none') groupRef.current?.focus({ preventScroll: true })
    // Returning to floating removes the group while the session continues: land on Exit, the one control left.
    else if (wasPlacing.current && active) exitRef.current?.focus({ preventScroll: true })
    wasPlacing.current = groupKey !== 'none'
  }, [groupKey, active])

  // Saving swaps "Remember this spot" for "Forget this spot", and forgetting removes it: keep focus on the controls.
  useEffect(() => {
    const before = lastSave.current
    lastSave.current = ar.placementSave
    if (ar.placementSave === 'saved' && before === 'saving') forgetRef.current?.focus({ preventScroll: true })
    else if (before === 'saved' && ar.placementSave !== 'saved') groupRef.current?.focus({ preventScroll: true })
  }, [ar.placementSave])

  const run: Record<PhoneARTouchActionId, () => void> = {
    place: ar.confirmPlacement,
    reposition: ar.reposition,
    floating: ar.returnToFloating,
    exit: ar.exit,
  }
  const button = (id: PhoneARTouchActionId) => {
    const action = actions.find(item => item.id === id)
    return action
      ? <button key={id} type="button" disabled={action.disabled} onClick={run[id]}>{action.label}</button>
      : null
  }

  return <>
    {placing && (
      <div ref={groupRef} tabIndex={-1} role="group" className="otto-ar-overlay__placement"
        aria-label={ar.placed ? 'Otto placement controls' : 'Choose where Otto should appear'}
        data-hand={ar.handInput}>
        {!ar.placed && !ar.restoringPlacement &&
          <span className="otto-ar-overlay__reticle" data-hit={ar.hasPlacementHit} aria-hidden="true" />}
        <p role="status">{phoneARPlacementStatus(ar)}</p>
        {phoneARPlacementDetail(ar) !== '' && (
          <p className="otto-ar-overlay__input" data-hand={ar.handInput}>{phoneARPlacementDetail(ar)}</p>
        )}
        {phoneARDepthDetail(ar) !== '' && (
          <p className="otto-ar-overlay__depth" data-depth={ar.depthOcclusion}>{phoneARDepthDetail(ar)}</p>
        )}
        <div className="otto-ar-overlay__actions">
          {button(ar.placed ? 'reposition' : 'place')}
          {button('floating')}
          {ar.placed && ar.placementSave === 'saved' && (
            <button ref={forgetRef} type="button" onClick={ar.forgetSavedPlacement}>Forget this spot</button>
          )}
          {ar.placed && (ar.placementSave === 'available' || ar.placementSave === 'saving') && (
            <button type="button" disabled={ar.placementSave === 'saving'} onClick={ar.savePlacement}>
              {ar.placementSave === 'saving' ? 'Saving this spot…' : 'Remember this spot'}
            </button>
          )}
        </div>
      </div>
    )}
    {/* Floating mode has no placement group, so a notice (the fallback, "Otto is floating") gets its own quiet status. */}
    {active && !placing && ar.placementNotice && (
      <div className="otto-ar-overlay__notice"><p role="status">{ar.placementNotice}</p></div>
    )}
    {/* Lab only (#221): frame timing for measuring a device. The app never turns it on, so frameSummary stays null there. */}
    {active && ar.frameTiming && (
      <p className="otto-ar-overlay__frames" data-testid="otto-ar-frames">{phoneARFrameLine(ar.frameSummary)}</p>
    )}
    <button ref={exitRef} type="button" className="otto-ar-overlay__exit" onClick={ar.exit}>Exit AR</button>
  </>
}
