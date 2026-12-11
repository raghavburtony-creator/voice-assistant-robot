// Props that fit the situation (issue: contextual props). Pure rules: signals in, a prop overlay out. useAwareness keeps
// the result as state and lays it under whatever was chosen, so this is not a new channel (D-19): the same `PropOverlay`
// that avatar `prop` events build (avatar.ts applyPropEvent) is what these rules return.
//
//   signal          slot  prop            note
//   dark            eyes  sunglasses      the page or OS prefers a dark colour scheme
//   liveSession     eyes  headsetMic      only when `dark` is not set: sunglasses win the eyes slot
//   majorArrive     head  partyHat        something big happened (a major event arrived)
//   guidedTask      head  gradCap         a guided task is running
//   fastScroll      head  spaceHelmet     the visitor is scrolling fast
//   taskFinished    head  crown           a task just finished
//
// Priority within a slot, highest first: head = taskFinished > majorArrive > fastScroll > guidedTask;
// eyes = dark > liveSession. Faces: taskFinished -> proud, then fastScroll -> nervous.
// Precedence across sources: a prop the host or an avatar prop event chose always beats a contextual one (`layerContextual`).
// Nothing here is read from the model (D-16): the signals come from the page, the browser and the orchestrator.

import { isRobotExpression, NO_PROPS, wearing, type PropOverlay, type PropSet, type RobotExpression } from '../robot/robot'

export type ContextSignals = {
  dark: boolean
  majorArrive: boolean
  guidedTask: boolean
  liveSession: boolean
  fastScroll: boolean
  taskFinished: boolean
}

export const NO_SIGNALS: ContextSignals = {
  dark: false, majorArrive: false, guidedTask: false, liveSession: false, fastScroll: false, taskFinished: false,
}

/** The empty overlay: no slot touched. */
const NOTHING: PropOverlay = {}

/**
 * The contextual overlay for these signals. Only slots with a matching signal appear; a slot left out is untouched, so the
 * result never takes off something he is wearing. `enabled` is `awareness.contextualProps`; false gives `{}`.
 */
export function contextualProp(signals: Partial<ContextSignals>, enabled = true): PropOverlay {
  if (!enabled) return NOTHING
  const s = { ...NO_SIGNALS, ...signals }
  const overlay: PropOverlay = {}
  if (s.dark) overlay.eyes = 'sunglasses'
  else if (s.liveSession) overlay.eyes = 'headsetMic'
  if (s.taskFinished) overlay.head = 'crown'
  else if (s.majorArrive) overlay.head = 'partyHat'
  else if (s.fastScroll) overlay.head = 'spaceHelmet'
  else if (s.guidedTask) overlay.head = 'gradCap'
  return overlay
}

/** The face the situation suggests, if any: proud after a finished task, nervous while the page is whipping past. */
export function contextualFace(signals: Partial<ContextSignals>, enabled = true): RobotExpression | undefined {
  if (!enabled) return undefined
  const face: RobotExpression | undefined = signals.taskFinished ? 'proud' : signals.fastScroll ? 'nervous' : undefined
  return face && isRobotExpression(face) ? face : undefined
}

/**
 * Contextual props under chosen ones, slot by slot. `chosen` is what the host or a prop event set. A slot the chosen overlay
 * names (a prop, or null for "taken off on purpose") is the chosen one's; only a slot it leaves out (undefined) takes the
 * contextual prop. Same slot semantics as `wearing` in robot.ts.
 */
export function layerContextual(contextual: PropOverlay | null | undefined, chosen: PropOverlay | null | undefined): PropOverlay {
  // `wearing(base, overlay)` lets overlay win per slot; here chosen is the overlay over the contextual base.
  const base: PropSet = { eyes: contextual?.eyes ?? null, head: contextual?.head ?? null, neck: contextual?.neck ?? null }
  const merged = wearing(base, chosen)
  const out: PropOverlay = {}
  if (merged.eyes !== null || chosen?.eyes === null) out.eyes = merged.eyes
  if (merged.head !== null || chosen?.head === null) out.head = merged.head
  if (merged.neck !== null || chosen?.neck === null) out.neck = merged.neck
  return out
}

/** The slots a host fills (`worn` on the stage): a slot left null is open to the moment's suggestion; a filled one is the host's choice. */
export const hostChoice = (worn: Partial<Record<keyof PropOverlay, string | null | undefined>> | null | undefined): PropOverlay =>
  Object.fromEntries(Object.entries(worn ?? {}).filter(([, v]) => v)) as PropOverlay

/** What he shows: the moment's suggestion under the host's choice under the avatar's, slot by slot. */
export const layerProps = (contextual: PropOverlay, host: Parameters<typeof hostChoice>[0], avatar: PropOverlay | null | undefined): PropSet =>
  wearing(wearing(wearing(NO_PROPS, contextual), hostChoice(host)), avatar)
