// Otto's robot: shared types, and how each face looks on the Clay Robot's screen
// (web/src/components/originkit/ui/clay-robot.tsx, driven by ClayScene.tsx).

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
 *   glyphL/R  the shape of each eye (viewer's left / right), EYE_GLYPHS; switched, never morphed (ClayScene fades)
 *   mouth     the resting mouth when not speaking, MOUTH_SHAPES
 */
export type FaceShape = {
  open: number; joy: number; lookX: number; lookY: number; glow: number; color: string | null
  tilt: number; scaleL: number; scaleR: number; roll: number; pitch: number; blink: number
  blush: number; sweat: number; tear: number
  glyphL: EyeGlyph; glyphR: EyeGlyph; mouth: MouthShape
}

/** Where a face sits on the site's mood map: valence -1 (gloomy) .. 1 (happy), energy -1 (calm) .. 1 (wired). */
export type FaceMood = { valence: number; energy: number }
/** Faces about Otto's state rather than a feeling; the mood map lists them apart. */
export const STATUS_FACES: readonly RobotExpression[] = ['searching', 'alert', 'resting', 'lowBattery', 'glitch', 'loading', 'musical']

const NEUTRAL = {
  tilt: 0, scaleL: 1, scaleR: 1, roll: 0, pitch: 0, blink: 1, blush: 0, sweat: 0, tear: 0,
  glyphL: 'pill', glyphR: 'pill', mouth: 'none',
} as const

export const FACES: Record<RobotExpression, FaceShape> = {
  happy: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  searching: { ...NEUTRAL, open: 0.7, joy: 0, lookX: 0.25, lookY: 0.18, glow: 0.6, color: '#8fc7ff', blink: 1.4 },
  excited: { ...NEUTRAL, open: 1, joy: 0.85, lookX: 0, lookY: 0.04, glow: 1, color: null, blink: 0.7 },
  alert: { ...NEUTRAL, open: 1.1, joy: 0, lookX: 0, lookY: 0, glow: 0.9, color: '#ff5a4f', blink: 2.2 },
  resting: { ...NEUTRAL, open: 0.12, joy: 0, lookX: 0, lookY: -0.12, glow: 0.25, color: null, blink: 3 },
  // Drooping: outer corners down, lids lower, eyes cast down, glow muted toward a grey-blue, head bowed a little.
  sad: { ...NEUTRAL, open: 0.62, joy: 0, lookX: 0, lookY: -0.2, glow: 0.28, color: '#a9b8d6', tilt: 0.3, pitch: 0.1, blink: 1.6 },
  // Asymmetric: one eye wider than the other, a slight head tilt and a glance up and aside.
  curious: { ...NEUTRAL, open: 1, joy: 0, lookX: 0.14, lookY: 0.1, glow: 0.7, color: null, scaleL: 1.2, scaleR: 0.8, roll: 0.12, blink: 1.25 },
  // CONTRACT STUB (wave 0): unit B replaces these placeholders with the real shapes.
  starry: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  love: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  wink: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  sideEye: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  skeptical: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  frown: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  angry: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  crying: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  thrilled: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  dazed: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  stunned: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  scared: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  dizzy: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  smug: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  bored: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  deadpan: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  shy: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  playful: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  lowBattery: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  nervous: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  confused: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  proud: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  focused: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  glitch: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  loading: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  musical: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
  giggle: { ...NEUTRAL, open: 1, joy: 0, lookX: 0, lookY: 0, glow: 0.6, color: null },
}

/** Mood-map coordinates for every face not in STATUS_FACES. CONTRACT STUB: unit B fills it. */
export const FACE_MOOD: Partial<Record<RobotExpression, FaceMood>> = {}

/** What is left to say: the new part when the line carries on from what was said, otherwise the whole line. */
export function nextLine(said: string, text: string): string {
  if (!text) return ''
  return said && text.startsWith(said) ? text.slice(said.length).trim() : text.trim()
}
