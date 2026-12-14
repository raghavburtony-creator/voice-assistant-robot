// The site's chapters. Each is a runtime destination Otto can navigate to (D-23), a place he walks to as it scrolls into
// view, and the face and gesture he shows on arrival. `label` is the spoken destination; `nav` is the short nav text.

import type { GestureName } from '../otto'
import type { RobotExpression } from '../otto/robot/robot'

export type Spot = 'left' | 'center' | 'right'
export type SiteSection = { id: string; label: string; nav?: string; spot: Spot; face: RobotExpression; gesture?: GestureName }

export const SECTIONS: readonly SiteSection[] = [
  { id: 'hero', label: 'The top of the page', spot: 'right', face: 'happy', gesture: 'welcomeWave' },
  { id: 'talk', label: 'Talk to Otto', nav: 'Demo', spot: 'left', face: 'excited' },
  { id: 'features', label: 'What Otto can do', nav: 'Features', spot: 'right', face: 'happy', gesture: 'pointLeft' },
  { id: 'how', label: 'How Otto works', nav: 'How it works', spot: 'left', face: 'focused', gesture: 'thinkingHand' },
  { id: 'faces', label: "Otto's faces", nav: 'Faces', spot: 'right', face: 'curious', gesture: 'lookAround' },
  { id: 'play', label: 'Play with Otto', nav: 'Play', spot: 'left', face: 'playful', gesture: 'wiggle' },
  { id: 'privacy', label: 'Private by design', nav: 'Privacy', spot: 'left', face: 'resting', gesture: 'nod' },
  { id: 'make', label: 'Make Otto yours', nav: 'Install', spot: 'center', face: 'excited', gesture: 'celebrate' },
]

export const findSection = (id: string) => SECTIONS.find(section => section.id === id) ?? null
