import { useEffect, useRef } from 'react'
import { phoneARTouchActions, type PhoneARControls as PhoneARState, type PhoneARTouchActionId } from './usePhoneAR'

type Props = { ar: PhoneARState }

/** One status line says what Otto is waiting for; hand input never replaces a button, it only adds a shortcut. */
export function phoneARPlacementStatus(
  ar: Pick<PhoneARState, 'placementMode' | 'hasPlacementHit' | 'placed' | 'placementNotice' | 'handInput'>,
): string {
  if (ar.placed) return ar.placementNotice ?? 'Otto is placed at the pose you selected.'
  const hint = ar.handInput === 'available' ? ' You can also pinch to place him.' : ''
  if (ar.hasPlacementHit) return 'Target found. Confirm this exact pose to place Otto.' + hint
  return ar.placementMode === 'surface'
    ? 'Move your phone slowly until a surface is detected.'
    : 'Aim at the real-world target you want Otto attached to.'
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
  const groupKey = placing ? (ar.placed ? 'placed' : 'choosing') : 'none'

  // The button that was pressed unmounts when the group switches; send focus to the new group so keyboard and
  // switch-access users are not dropped back to the page behind the overlay.
  useEffect(() => {
    if (groupKey !== 'none') groupRef.current?.focus({ preventScroll: true })
  }, [groupKey])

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
      <div ref={groupRef} tabIndex={-1} role="group" key={groupKey} className="otto-ar-overlay__placement"
        aria-label={ar.placed ? 'Otto placement controls' : 'Choose where Otto should appear'}
        data-hand={ar.handInput}>
        {!ar.placed && <span className="otto-ar-overlay__reticle" data-hit={ar.hasPlacementHit} aria-hidden="true" />}
        <p role="status">{phoneARPlacementStatus(ar)}</p>
        <p className="otto-ar-overlay__input" data-hand={ar.handInput}>
          {ar.handInput === 'available'
            ? 'Hand tracking is on. Pinch confirms a placement; the buttons always work.'
            : 'Hand tracking is not available here. Use the buttons.'}
        </p>
        <div className="otto-ar-overlay__actions">
          {button(ar.placed ? 'reposition' : 'place')}
          {button('floating')}
        </div>
      </div>
    )}
    <button type="button" className="otto-ar-overlay__exit" onClick={ar.exit}>Exit AR</button>
  </>
}
