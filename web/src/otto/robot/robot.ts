// Otto's robot: shared types, and how each face looks on the Clay Robot's screen
// (web/src/otto/robot/renderer/ClayRobot.tsx, driven by ClayScene.tsx).

export type RobotPose = 'idle' | 'listening' | 'talking' | 'thinking'
export type RobotExpression =
  | 'happy' | 'searching' | 'excited' | 'alert' | 'resting' | 'sad' | 'curious'
  | 'starry' | 'love' | 'wink' | 'sideEye' | 'skeptical' | 'frown' | 'angry' | 'crying' | 'thrilled' | 'dazed'
  | 'stunned' | 'scared' | 'dizzy' | 'smug' | 'bored' | 'deadpan' | 'shy' | 'playful' | 'lowBattery'
  | 'nervous' | 'confused' | 'proud' | 'focused' | 'glitch' | 'loading' | 'musical' | 'giggle'
export const ROBOT_EXPRESSIONS: readonly RobotExpression[] = ['happy', 'searching', 'excited', 'alert', 'resting', 'sad', 'curious', 'starry', 'love', 'wink', 'sideEye', 'skeptical', 'frown', 'angry', 'crying', 'thrilled', 'dazed', 'stunned', 'scared', 'dizzy', 'smug', 'bored', 'deadpan', 'shy', 'playful', 'lowBattery', 'nervous', 'confused', 'proud', 'focused', 'glitch', 'loading', 'musical', 'giggle']
export const isRobotExpression = (value: unknown): value is RobotExpression =>
  typeof value === 'string' && (ROBOT_EXPRESSIONS as readonly string[]).includes(value)

/** Characters a second for the speech bubble: about the pace of the Gemini voice. */
export const SPEAK_CPS = 16

/**
 * The shape drawn for each eye on the screen. The index in EYE_GLYPHS is the id the shader reads (uGlyph), so only
 * append. `pill` is the robot's own eye (a rounded rect that `joy` bends into an arc); every other glyph replaces it.
 * Glyphs are drawn for the viewer's left eye and mirrored for the right, so `chevron` (">" on the left, "<" on the
 * right) and `slant` ("\" left, "/" right) both point toward the middle of the face.
 */
export const EYE_GLYPHS = [
  'pill', 'heart', 'star', 'chevron', 'ring', 'spiral', 'dot', 'dash', 'tee', 'hook', 'battery', 'question', 'note',
  'scramble', 'loadDots', 'slant', 'arcDown', 'sparkle',
] as const
export type EyeGlyph = (typeof EYE_GLYPHS)[number]
export const glyphId = (g: EyeGlyph): number => EYE_GLYPHS.indexOf(g)

/** The mouth when Otto is not speaking (speaking always shows the five lip-sync bars). The index is the shader id. */
export const MOUTH_SHAPES = ['none', 'smile', 'flat', 'tongue', 'wobble', 'o'] as const
export type MouthShape = (typeof MOUTH_SHAPES)[number]
export const mouthId = (m: MouthShape): number => MOUTH_SHAPES.indexOf(m)

/**
 * How each face looks on the robot's screen, eased toward whenever the face changes (ClayScene):
 *   open      how open the eyes are (1 = the robot's own); blinks multiply on top
 *   joy       0..1, bends the eyes into happy arcs (pill glyph only)
 *   lookX/Y   where the eyes look on the screen (head units)
 *   glow      eye glow strength; color: eye colour, or null for ROBOT_COLORS.eyes
 *   tilt      radians each eye turns about its centre, mirrored: + drops the outer corners (sad)
 *   scaleL/R  each eye's height (viewer's left / right), for an asymmetric look (curious)
 *   roll      head tilt, + crown toward the viewer's left; pitch: + chin down
 *   blink     how far apart blinks are (1 = the robot's own rhythm, 2 = half as often)
 *   blush     0..1 pink stripes under the eyes; sweat: 0..1 a drop at the screen's corner; tear: 0..1 tear streaks
 *   warm      0..1 tints the black screen a warm dark brown (sad, as in Raghav's drawings)
 *   glyphL/R  the shape of each eye (viewer's left / right), EYE_GLYPHS; switched, never morphed (ClayScene fades)
 *   mouth     the resting mouth when not speaking, MOUTH_SHAPES
 */
export type FaceShape = {
  open: number; joy: number; lookX: number; lookY: number; glow: number; color: string | null
  tilt: number; scaleL: number; scaleR: number; roll: number; pitch: number; blink: number
  blush: number; sweat: number; tear: number; warm: number
  glyphL: EyeGlyph; glyphR: EyeGlyph; mouth: MouthShape
}

/**
 * What Otto can wear, by slot. A slot holds one prop and the slots combine. The index in each list (+1; 0 is "nothing")
 * is the id the shader reads (ClayControl propEyes / propHead / propNeck), so only append.
 *   eyes  sits on the screen, over the eyes   head  on the crown   neck  at the base of the head
 */
export const PROP_SLOTS = ['eyes', 'head', 'neck'] as const
export type PropSlot = (typeof PROP_SLOTS)[number]
export const PROPS = {
  eyes: ['roundGlasses', 'sunglasses', 'glasses3d', 'monocle', 'heartGlasses', 'skiGoggles', 'headsetMic'],
  head: ['gradCap', 'spaceHelmet', 'partyHat', 'crown', 'topHat', 'beanie', 'chefHat', 'cowboyHat', 'halo', 'antennaBobble', 'flower'],
  neck: ['bowTie', 'scarf'],
} as const
export type EyesProp = (typeof PROPS.eyes)[number]
export type HeadProp = (typeof PROPS.head)[number]
export type NeckProp = (typeof PROPS.neck)[number]
export type PropName = EyesProp | HeadProp | NeckProp
/** What he wears now: one prop (or none) per slot. */
export type PropSet = { eyes: EyesProp | null; head: HeadProp | null; neck: NeckProp | null }
/** A change to what he wears: a slot left out is untouched, a slot set to null is taken off. */
export type PropOverlay = { [S in PropSlot]?: PropSet[S] }
export const NO_PROPS: PropSet = { eyes: null, head: null, neck: null }
export const isPropFor = (slot: unknown, value: unknown): boolean =>
  typeof slot === 'string' && (PROP_SLOTS as readonly string[]).includes(slot) && typeof value === 'string' &&
  (PROPS[slot as PropSlot] as readonly string[]).includes(value)
/** The shader id of a prop: its index in the slot's list + 1, or 0 for none. */
export const propId = (slot: PropSlot, name: PropName | null): number => (name === null ? 0 : (PROPS[slot] as readonly string[]).indexOf(name) + 1)
/** `base` with `overlay` laid over it, slot by slot. */
export const wearing = (base: PropSet, overlay: PropOverlay | null | undefined): PropSet => ({
  eyes: overlay && overlay.eyes !== undefined ? overlay.eyes : base.eyes,
  head: overlay && overlay.head !== undefined ? overlay.head : base.head,
  neck: overlay && overlay.neck !== undefined ? overlay.neck : base.neck,
})

/** Where a face sits on the site's mood map: valence -1 (gloomy) .. 1 (happy), energy -1 (calm) .. 1 (wired). */
export type FaceMood = { valence: number; energy: number }
/** Faces about Otto's state rather than a feeling; the mood map lists them apart. */
export const STATUS_FACES: readonly RobotExpression[] = ['searching', 'alert', 'resting', 'lowBattery', 'glitch', 'loading', 'musical']

const NEUTRAL = {
  tilt: 0, scaleL: 1, scaleR: 1, roll: 0, pitch: 0, blink: 1, blush: 0, sweat: 0, tear: 0, warm: 0,
  glyphL: 'pill', glyphR: 'pill', mouth: 'none',
} as const

export const FACES: Record<RobotExpression, FaceShape> = {
  // His own face from Raghav's drawings: round eyes and a small smile.
  happy: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null, mouth: 'smile' },
  searching: { ...NEUTRAL, open: 0.7, joy: 0, lookX: 0.25, lookY: 0.18, glow: 0.6, color: '#8fc7ff', blink: 1.4 },
  excited: { ...NEUTRAL, open: 1, joy: 0.85, lookX: 0, lookY: 0.04, glow: 1, color: null, blink: 0.7, mouth: 'smile' },
  alert: { ...NEUTRAL, open: 1.1, joy: 0, lookX: 0, lookY: 0, glow: 0.9, color: '#ff5a4f', blink: 2.2 },
  resting: { ...NEUTRAL, open: 0.12, joy: 0, lookX: 0, lookY: -0.12, glow: 0.25, color: null, blink: 3 },
  // Drooping: outer corners down, lids lower, eyes cast down, glow muted, a flat mouth, the screen gone a warm brown,
  // head bowed a little.
  sad: { ...NEUTRAL, open: 0.5, joy: 0, lookX: 0, lookY: -0.2, glow: 0.28, color: null, tilt: 0.3, pitch: 0.1, blink: 1.6, mouth: 'flat', warm: 1 },
  // Asymmetric: one eye wider than the other, a slight head tilt and a glance up and aside.
  curious: { ...NEUTRAL, open: 1, joy: 0, lookX: 0.14, lookY: 0.1, glow: 0.7, color: null, scaleL: 1.2, scaleR: 0.8, roll: 0.12, blink: 1.25 },
  // Star eyes, bright gold, a pleased smile.
  starry: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0.05, glow: 1, color: '#ffd84a', glyphL: 'star', glyphR: 'star', mouth: 'smile', blink: 0.8 },
  // Heart eyes, pink, a blush on the cheeks.
  love: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.8, color: '#ff6b9a', glyphL: 'heart', glyphR: 'heart', mouth: 'smile', blush: 0.4 },
  // Left eye open, right a '<' squeeze, head tipped a touch.
  wink: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.7, color: null, glyphL: 'pill', glyphR: 'chevron', mouth: 'smile', roll: 0.08 },
  // Hooked eyes glancing hard to one side, mouth flat.
  sideEye: { ...NEUTRAL, open: 0.85, joy: 0, lookX: 0.3, lookY: 0, glow: 0.5, color: null, glyphL: 'hook', glyphR: 'hook', mouth: 'flat', blink: 1.5 },
  // Doubt: both eyes squinted under flat lids, one a little smaller, head tilted, a flat mouth.
  skeptical: { ...NEUTRAL, open: 0.42, joy: 0, lookX: 0.05, lookY: 0.02, glow: 0.5, color: null, scaleR: 0.8, roll: 0.06, mouth: 'flat', blink: 1.4 },
  // Furrowed: inner corners down, lids lowered.
  frown: { ...NEUTRAL, open: 0.6, joy: 0, lookX: 0, lookY: -0.05, glow: 0.5, color: null, tilt: -0.28, mouth: 'flat' },
  // Slanted glare, hot orange, head dipped.
  angry: { ...NEUTRAL, open: 0.9, joy: 0, lookX: 0, lookY: 0, glow: 0.9, color: '#ff6a3d', glyphL: 'slant', glyphR: 'slant', pitch: 0.08, mouth: 'flat', blink: 2 },
  // Tee eyes with tear streaks, cool blue, head bowed.
  crying: { ...NEUTRAL, open: 0.8, joy: 0, lookX: 0, lookY: -0.12, glow: 0.45, color: '#a9c8ff', glyphL: 'tee', glyphR: 'tee', tear: 1, pitch: 0.12, mouth: 'wobble', blink: 1.6 },
  // Chevron grins, full glow.
  thrilled: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0.05, glow: 1, color: null, glyphL: 'chevron', glyphR: 'chevron', mouth: 'smile', blink: 0.7 },
  // Mismatched sizes, half-lidded, head lolling, eyes drifting down, slow blinks, small round mouth.
  dazed: { ...NEUTRAL, open: 0.55, joy: 0, lookX: 0, lookY: -0.15, glow: 0.4, color: null, scaleL: 0.6, scaleR: 1.1, roll: -0.12, mouth: 'o', blink: 2.4 },
  // Sparkle eyes stretched wide, mouth a round O.
  stunned: { ...NEUTRAL, open: 1.2, joy: 0, lookX: 0, lookY: 0.05, glow: 0.9, color: null, glyphL: 'sparkle', glyphR: 'sparkle', mouth: 'o', blink: 2.5 },
  // Small rings, a sweat drop, a shaky mouth.
  scared: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0.05, glow: 0.6, color: null, glyphL: 'ring', glyphR: 'ring', scaleL: 0.7, scaleR: 0.7, sweat: 0.6, mouth: 'wobble', blink: 2 },
  // Spirals with a small head wobble.
  dizzy: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null, glyphL: 'spiral', glyphR: 'spiral', roll: 0.1, mouth: 'wobble' },
  // Lazy half-moon eyes, chin up, head tipped.
  smug: { ...NEUTRAL, open: 0.9, joy: 0, lookX: 0.05, lookY: 0, glow: 0.6, color: null, glyphL: 'arcDown', glyphR: 'arcDown', roll: 0.08, pitch: -0.06, mouth: 'smile', blink: 1.3 },
  // Heavy lids: low pill slits, eyes sunk, head drooped to one side, slow blinks.
  bored: { ...NEUTRAL, open: 0.35, joy: 0, lookX: 0, lookY: -0.3, glow: 0.3, color: null, roll: 0.1, mouth: 'flat', blink: 2.6 },
  // Plain dots, low glow, nothing on the mouth.
  deadpan: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.5, color: null, glyphL: 'dot', glyphR: 'dot', mouth: 'flat', blink: 2 },
  // A downcast glance: lids low, eyes down and aside, blushing.
  shy: { ...NEUTRAL, open: 0.55, joy: 0, lookX: -0.3, lookY: -0.25, glow: 0.6, color: null, blush: 1, mouth: 'smile', pitch: 0.06 },
  // One chevron grin, one plain eye, tongue out.
  playful: { ...NEUTRAL, open: 1, joy: 0, lookX: 0.05, lookY: 0.05, glow: 0.8, color: null, glyphL: 'chevron', glyphR: 'pill', mouth: 'tongue', roll: -0.06 },
  // One battery lying across the screen, full at first and running down bar by bar, dim; no mouth.
  lowBattery: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.4, color: null, glyphL: 'battery', glyphR: 'battery', mouth: 'none', blink: 3 },
  // Small eyes darting hard aside, a sweat drop, a shaky mouth.
  nervous: { ...NEUTRAL, open: 0.8, joy: 0, lookX: -0.35, lookY: 0.05, glow: 0.6, color: null, scaleL: 0.75, scaleR: 0.75, sweat: 1, mouth: 'wobble', blink: 0.6 },
  // A question mark on one side, a head tilt.
  confused: { ...NEUTRAL, open: 1, joy: 0, lookX: 0.08, lookY: 0.08, glow: 0.6, color: null, glyphL: 'pill', glyphR: 'question', scaleL: 0.85, roll: 0.15, mouth: 'flat', blink: 1.3 },
  // Small happy arcs, chin clearly up, bright.
  proud: { ...NEUTRAL, open: 1, joy: 1, lookX: 0, lookY: 0.06, glow: 0.9, color: null, scaleL: 0.75, scaleR: 0.75, pitch: -0.2, mouth: 'smile', blink: 1.2 },
  // Flat, narrowed eyes looking down at the work, steady bright glow.
  focused: { ...NEUTRAL, open: 0.45, joy: 0, lookX: 0, lookY: -0.1, glow: 0.9, color: null, tilt: 0, mouth: 'flat', blink: 2.2 },
  // Scrambled green eyes, like a corrupted screen.
  glitch: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.8, color: '#7dffb0', glyphL: 'scramble', glyphR: 'scramble', mouth: 'flat', blink: 0.8 },
  // Three loading dots, pale blue.
  loading: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: '#8fc7ff', glyphL: 'loadDots', glyphR: 'loadDots', mouth: 'none' },
  // Music notes, lilac, a content smile.
  musical: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0.04, glow: 0.7, color: '#c59bff', glyphL: 'note', glyphR: 'note', mouth: 'smile' },
  // Happy arcs, blushing, a small laughing O, head rocking.
  giggle: { ...NEUTRAL, open: 1, joy: 1, lookX: 0, lookY: 0.02, glow: 0.8, color: null, blush: 0.5, mouth: 'o', roll: 0.07, blink: 0.8 },
}

/** Mood-map coordinates for every face not in STATUS_FACES (valence: gloomy..happy, energy: calm..wired). */
export const FACE_MOOD: Partial<Record<RobotExpression, FaceMood>> = {
  happy: { valence: 0.7, energy: 0.2 },
  excited: { valence: 0.8, energy: 0.75 },
  sad: { valence: -0.6, energy: -0.5 },
  curious: { valence: 0.25, energy: 0.35 },
  starry: { valence: 0.85, energy: 0.5 },
  love: { valence: 0.95, energy: 0 },
  wink: { valence: 0.45, energy: 0.3 },
  sideEye: { valence: -0.2, energy: -0.1 },
  skeptical: { valence: -0.3, energy: 0.1 },
  frown: { valence: -0.55, energy: 0.1 },
  angry: { valence: -0.8, energy: 0.8 },
  crying: { valence: -0.9, energy: -0.2 },
  thrilled: { valence: 0.95, energy: 0.95 },
  dazed: { valence: -0.1, energy: -0.6 },
  stunned: { valence: 0.1, energy: 0.9 },
  scared: { valence: -0.7, energy: 0.6 },
  dizzy: { valence: -0.3, energy: 0.5 },
  smug: { valence: 0.4, energy: -0.2 },
  bored: { valence: -0.35, energy: -0.85 },
  deadpan: { valence: -0.05, energy: -0.3 },
  shy: { valence: 0.3, energy: -0.55 },
  playful: { valence: 0.6, energy: 0.7 },
  nervous: { valence: -0.5, energy: 0.35 },
  confused: { valence: -0.1, energy: 0.2 },
  proud: { valence: 0.75, energy: -0.1 },
  focused: { valence: 0.1, energy: 0.05 },
  giggle: { valence: 0.65, energy: 0.5 },
}

/** What is left to say: the new part when the line carries on from what was said, otherwise the whole line. */
export function nextLine(said: string, text: string): string {
  if (!text) return ''
  return said && text.startsWith(said) ? text.slice(said.length).trim() : text.trim()
}
