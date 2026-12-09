// The site's chapters. Each is a runtime destination Otto can navigate to (D-23), a place he walks to as it scrolls into
// view, and the face and gesture he shows on arrival.

import type { GestureName } from '../otto'
import type { RobotExpression } from '../otto/robot/robot'

export type Spot = 'left' | 'center' | 'right'
export type SiteSection = { id: string; label: string; spot: Spot; face: RobotExpression; gesture?: GestureName }

export const SECTIONS: readonly SiteSection[] = [
  { id: 'hero', label: 'The top of the page', spot: 'right', face: 'happy', gesture: 'welcomeWave' },
  { id: 'talk', label: 'Talk to Otto', spot: 'left', face: 'excited' },
  { id: 'faces', label: "Otto's faces", spot: 'right', face: 'curious', gesture: 'lookAround' },
  { id: 'features', label: 'What Otto can do', spot: 'left', face: 'happy', gesture: 'pointRight' },
  { id: 'privacy', label: 'Private by design', spot: 'right', face: 'resting', gesture: 'nod' },
  { id: 'make', label: 'Make Otto yours', spot: 'center', face: 'excited', gesture: 'celebrate' },
]

export const findSection = (id: string) => SECTIONS.find(section => section.id === id) ?? null
