// Otto as the Clay Robot (web/src/otto/robot/renderer/ClayRobot.tsx). Loaded on its own (OttoRobot
// lazy-loads it). The robot keeps its own life (follows the cursor, blinks, glances, hops when tapped); this file drives it
// from outside through its `control` hook, once per frame inside the robot's own loop:
//   pose        -> listening leans in; thinking holds the thinkingHand gesture (GESTURE_SETTINGS.whileThinking)
//   expression  -> eye shape, tilt, size, gaze, glow, colour, head pose and blink rate (FACES in robot.ts), all eased
//   mouth       -> five bars from the voice's speech bands (mouth.ts: the same analyzer for every voice source)
//   gestures    -> waves, nods... (gestures.ts), layered on top of all of the above; their starts and ends go back out on
//                  the same channel (channel.onEvent)
//   locomotion  -> the stage (movement/stage.ts) moves the robot's frame across the page; here the legs walk to match it,
//                  the body turns and leans the way it goes, the head leads, and cursor tracking fades out while walking
//                  and back in on arrival. A stage `gaze` aims the head and eyes at a point instead of the cursor.
//   asleep      -> slow breathing, chin down, no cursor tracking (the face itself is the `resting` expression)
//   sitting     -> he sits down: the body drops and the legs lie forward (eased; at once with reduced motion)
//   worn        -> what he wears, per slot: a change pops the old prop out, swaps it and pops the new one in (props.ts);
//                  at once under reduced motion. Nothing worn draws with the robot's cheapest program.

import { useEffect, useMemo, useRef } from 'react'
import ClayRobot, { type ClayControl } from './renderer/ClayRobot'
import { useOttoConfig } from '../useOttoConfig'
import { MOUTH_BARS, type MouthSource } from '../mouth'
import type { StageFrame } from '../movement/stage'
import { createGestureController, type GestureChannel } from './gestures'
import { useReducedMotion } from './environment'
import { FACES, NO_PROPS, glyphId, mouthId, type EyeGlyph, type FaceShape, type PropSet, type RobotExpression, type RobotPose } from './robot'
import { createPropEase, stepProps } from './props'
import { createActivateGate } from '../awareness/touch'

type Props = {
  pose: RobotPose
  expression: RobotExpression
  /** Otto's mouth (mouth.ts), read every frame while talking. */
  mouth?: MouthSource
  onActivate?: () => void
  /** Gesture requests (waves, nods...) from app code. */
  gestures?: GestureChannel
  /** The stage's frame (movement/stage.ts), read every frame while Otto walks. */
  locomotion?: StageFrame
  /** Dozing (idle.ts): slow breathing, head down, not following the cursor. */
  asleep?: boolean
  sitting?: boolean
  /** Turns him on the spot (rad) to show his side or back, on top of everything else (the lab's view control). */
  viewTurn?: number
  /** What he wears (robot.ts PropSet); each slot pops out, swaps and pops back in when it changes. */
  worn?: PropSet
  /** A local-only snapshot callback for optional spatial presentation. */
  onFrame?: (canvas: HTMLCanvasElement) => void
}

/** How far the body turns at full heading (rad), and how much further the head leads into the way it is going. */
const BODY_TURN = 0.62
const HEAD_LEAD = 0.24
/** Lean into the walk at top speed (rad). Clay's body roll: + tips the top toward the viewer's left. */
const LEAN = -0.07
/** Sleep: breaths a second (awake, the robot's own rhythm has none), head bowed (rad). */
const SLEEP_BREATH_HZ = 0.17
const SLEEP_BOW = 0.16
/** A glyph or resting mouth is switched, never morphed: faded out this fast (s), swapped, then faded back in. */
const GLYPH_OUT_S = 0.08
const GLYPH_IN_S = 0.12
/** Glyphs that move on the effect clock (they keep the robot drawing, and freeze under reduced motion). */
const ANIMATED_GLYPHS = new Set<number>((['spiral', 'battery', 'scramble', 'loadDots'] as EyeGlyph[]).map(glyphId))

/** Frame-rate independent easing: `speed` is the rate (1/s) of an exponential approach. */
const damp = (current: number, target: number, speed: number, dt: number) => current + (target - current) * (1 - Math.exp(-speed * dt))
/** How fast each face value eases toward a new face (1/s). Shape is quick, colour and glow slower, head pose slowest. */
const FACE_SPEED: { [K in Exclude<keyof FaceShape, 'color' | 'glyphL' | 'glyphR' | 'mouth'>]: number } = {
  open: 12, joy: 10, lookX: 8, lookY: 8, glow: 6, tilt: 9, scaleL: 9, scaleR: 9, roll: 5, pitch: 5, blink: 4,
  blush: 6, sweat: 6, tear: 6, warm: 4,
}
type FaceKey = keyof typeof FACE_SPEED
const FACE_KEYS = Object.keys(FACE_SPEED) as FaceKey[]

const rgbCache = new Map<string, [number, number, number]>()
function hexToRGB(hex: string): [number, number, number] {
  const hit = rgbCache.get(hex)
  if (hit) return [...hit]
  const rgb = parseHex(hex)
  rgbCache.set(hex, rgb)
  return [...rgb]
}
function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export default function ClayScene({ pose, expression, mouth, onActivate, gestures, locomotion, asleep = false, sitting = false, viewTurn = 0, worn, onFrame }: Props) {
  const calm = useReducedMotion()
  const config = useOttoConfig()
  const { colors, background } = config
  // Gesture starts and ends go out through whichever channel this robot is given.
  const channel = useRef(gestures)
  useEffect(() => { channel.current = gestures }, [gestures])
  const controller = useMemo(() => createGestureController({
    onEvent: event => channel.current?.emit(event),
    intensity: config.gestures.enabled ? config.gestures.intensity : 0,
    reducedIntensity: config.gestures.reducedIntensity, cooldown: config.gestures.cooldown,
  }), []) // eslint-disable-line react-hooks/exhaustive-deps
  // A new theme or config changes how big gestures are, without rebuilding anything.
  useEffect(() => { controller.setIntensity(config.gestures.enabled ? config.gestures.intensity : 0) }, [controller, config.gestures.enabled, config.gestures.intensity])

  // What the per-frame update reads; refreshed every render, never rebuilds the robot.
  const live = useRef({ pose, expression, mouth, calm, locomotion, asleep, sitting, viewTurn, worn, glow: config.glow, eyes: colors.eyes })
  useEffect(() => { live.current = { pose, expression, mouth, calm, locomotion, asleep, sitting, viewTurn, worn, glow: config.glow, eyes: colors.eyes } })

  useEffect(() => { controller.setReducedMotion(calm) }, [controller, calm])
  // The pose layer: thinking holds a gesture (hand on the chin) until the pose changes.
  const whileThinking = config.gestures.whileThinking
  useEffect(() => { controller.hold(pose === 'thinking' ? whileThinking : null) }, [controller, pose, whileThinking])
  // Gestures requested from outside.
  useEffect(() => gestures?.subscribe(command => {
    if (command.type === 'play') controller.play(command.name, command.options)
    else if (command.type === 'hold') controller.hold(command.name, command.options)
    else controller.stop()
  }), [controller, gestures])

  const control = useMemo<ClayControl>(() => {
    const eyeColor: [number, number, number] = hexToRGB(live.current.eyes)
    // The eased base layer: every face value, the lean and the voice level.
    const face: Record<FaceKey, number> = Object.fromEntries(FACE_KEYS.map(k => [k, FACES.happy[k]])) as Record<FaceKey, number>
    const base = { lean: 0, level: 0, sleep: 0, breath: 0, sit: 0 }
    const bars = new Float32Array(MOUTH_BARS)
    const aim = { x: 0, y: 0 }
    let settled = false
    let breathTick = 0
    // The glyph and resting mouth being drawn now (ids), and where the effect clock stands.
    const shown = { l: 0, r: 0, mouth: 0, mouthFade: 1, fx: 0 }
    // What he wears now (ids and pops per slot); on from the first frame, without popping.
    const dressed = createPropEase(live.current.worn)
    const propPop = { eyes: dressed.eyes.pop, head: dressed.head.pop, neck: dressed.neck.pop }

    const ctl: ClayControl = {
      look: 1, yaw: 0, pitch: 0, roll: 0, lift: 0, squash: 0,
      armL: { raise: 0, swing: 0, ext: 0 }, armR: { raise: 0, swing: 0, ext: 0 }, baseL: 1, baseR: 1,
      eyeOpen: 1, joy: 0, eyeX: 0, eyeY: 0, eyeTilt: 0, eyeScaleL: 1, eyeScaleR: 1, blinkInterval: 1,
      glyphL: 0, glyphR: 0, glyphFade: 1, blush: 0, sweat: 0, tear: 0, warm: 0, sit: 0, mouthShape: 0, mouthFade: 1, fxTime: 0,
      propEyes: dressed.eyes.id, propHead: dressed.head.id, propNeck: dressed.neck.id, propPop,
      glow: face.glow, eyeColor, mouth: bars, mouthOn: 0, travel: 0, turn: 0, lean: 0, aim: null,
      update(dt) {
        const { pose: p, expression: e, mouth: source, calm: still, locomotion: loco, asleep: dozing, sitting: seated, viewTurn: view, worn: wearing, glow, eyes } = live.current
        const defaultEyes = hexToRGB(eyes)
        const g = controller.update(dt)
        const target = FACES[e]
        let moved = 0

        // The face, eased value by value so a change of mood never snaps (the robot's blinks multiply on top).
        // Reduced motion (D-07): the head's roll and pitch snap to the new face instead of easing; the eyes still ease.
        for (const k of FACE_KEYS) {
          const was = face[k]
          face[k] = still && (k === 'roll' || k === 'pitch') ? target[k] : damp(was, target[k], FACE_SPEED[k], dt)
          moved += Math.abs(face[k] - was)
        }
        const rgb = target.color ? hexToRGB(target.color) : defaultEyes
        for (let i = 0; i < 3; i++) { const was = eyeColor[i]; eyeColor[i] = damp(was, rgb[i], 6, dt); moved += Math.abs(eyeColor[i] - was) }
        const lean = damp(base.lean, p === 'listening' ? 0.08 : 0, 6, dt)
        moved += Math.abs(lean - base.lean)
        base.lean = lean

        // Mouth: the analyzer's bars while talking (already gated and smoothed); otherwise they ease shut.
        const read = p === 'talking' ? source?.() ?? null : null
        let sum = 0
        for (let i = 0; i < MOUTH_BARS; i++) {
          const was = bars[i]
          bars[i] = read ? read[i] : damp(was, 0, 12, dt)
          if (!read && bars[i] < 1e-3) bars[i] = 0
          moved += Math.abs(bars[i] - was)
          sum += bars[i]
        }
        base.level = sum / MOUTH_BARS
        const mouthOn = damp(ctl.mouthOn, p === 'talking' ? 1 : 0, 8, dt)
        moved += Math.abs(mouthOn - ctl.mouthOn)
        ctl.mouthOn = mouthOn

        // Sleep: eases in and out over a second or two; breathing only without reduced motion.
        const sleep = damp(base.sleep, dozing ? 1 : 0, 1.2, dt)
        moved += Math.abs(sleep - base.sleep)
        base.sleep = sleep < 1e-3 && !dozing ? 0 : sleep
        base.breath = (base.breath + dt * Math.PI * 2 * SLEEP_BREATH_HZ) % (Math.PI * 2)
        const breath = still ? 0 : base.sleep * (0.5 - 0.5 * Math.cos(base.breath))

        // Sitting: eases down and up again (at once with reduced motion).
        const sit = still ? (seated ? 1 : 0) : damp(base.sit, seated ? 1 : 0, 3, dt)
        moved += Math.abs(sit - base.sit)
        base.sit = sit < 1e-3 && !seated ? 0 : sit > 0.999 && seated ? 1 : sit
        ctl.sit = base.sit

        // Walking: the stage moves the frame; the legs match its speed, the body turns its way and leans into it.
        const heading = loco && !loco.hidden ? loco.heading : 0
        ctl.travel = loco && !still ? loco.v : 0
        const turn = heading * BODY_TURN + view
        moved += Math.abs(turn - ctl.turn)
        ctl.turn = turn
        ctl.lean = loco ? LEAN * Math.sign(loco.v) * loco.speed : 0
        const walking = Math.abs(heading)
        moved += Math.abs(ctl.travel) + walking
        if (loco?.gaze) { aim.x = loco.gaze.x; aim.y = loco.gaze.y; ctl.aim = aim } else ctl.aim = null

        // Head: the cursor (less while a gesture plays or walking; none with reduced motion or asleep), the lean, the
        // face's pose, the gesture, the lead into a walk, the sleepy bow. Clay's +pitch looks up and our +rx dips the
        // face, hence the minus.
        ctl.look = still ? 0 : g.look * (1 - 0.75 * walking) * (1 - base.sleep)
        ctl.pitch = -(base.lean + face.pitch + g.head.rx + SLEEP_BOW * base.sleep + 0.03 * breath)
        ctl.yaw = g.head.ry + HEAD_LEAD * heading
        ctl.roll = -(face.roll + g.head.rz)
        ctl.lift = g.head.lift + 0.05 * breath
        // Body motion from the voice is off with reduced motion; the mouth keeps moving either way.
        ctl.squash = still ? 0 : base.level * 0.05 - 0.03 * breath
        ctl.armL.raise = g.handL.raise; ctl.armL.swing = g.handL.swing; ctl.armL.ext = g.handL.ext
        ctl.armR.raise = g.handR.raise; ctl.armR.swing = g.handR.swing; ctl.armR.ext = g.handR.ext
        ctl.baseL = g.baseL
        ctl.baseR = g.baseR
        ctl.eyeOpen = face.open
        ctl.joy = Math.max(face.joy, g.face.joy)
        ctl.eyeX = face.lookX + g.face.lookX
        ctl.eyeY = face.lookY + g.face.lookY
        ctl.eyeTilt = face.tilt
        ctl.eyeScaleL = face.scaleL
        ctl.eyeScaleR = face.scaleR
        ctl.blinkInterval = face.blink
        ctl.glow = (face.glow + base.level * 0.6) * glow

        // Glyphs and the resting mouth switch, never morph: fade out, swap, fade back in (at once with reduced motion).
        const wantL = glyphId(target.glyphL), wantR = glyphId(target.glyphR), wantMouth = mouthId(target.mouth)
        const fade = ctl.glyphFade
        if (wantL !== shown.l || wantR !== shown.r) {
          ctl.glyphFade = still ? 0 : Math.max(0, fade - dt / GLYPH_OUT_S)
          if (ctl.glyphFade === 0) { shown.l = wantL; shown.r = wantR; if (still) ctl.glyphFade = 1 }
        } else ctl.glyphFade = still ? 1 : Math.min(1, fade + dt / GLYPH_IN_S)
        moved += Math.abs(ctl.glyphFade - fade)
        ctl.glyphL = shown.l
        ctl.glyphR = shown.r
        const mouthFade = shown.mouthFade
        if (wantMouth !== shown.mouth) {
          shown.mouthFade = still ? 0 : Math.max(0, mouthFade - dt / GLYPH_OUT_S)
          if (shown.mouthFade === 0) { shown.mouth = wantMouth; if (still) shown.mouthFade = 1 }
        } else shown.mouthFade = still ? 1 : Math.min(1, mouthFade + dt / GLYPH_IN_S)
        moved += Math.abs(shown.mouthFade - mouthFade)
        ctl.mouthShape = shown.mouth
        ctl.mouthFade = shown.mouthFade
        // Snap the tail of the ease to zero, so a tiny leftover never keeps the faces program in use.
        const snap = (v: number) => (v < 1e-3 ? 0 : v)
        ctl.blush = snap(face.blush)
        ctl.sweat = snap(face.sweat)
        ctl.tear = snap(face.tear)
        ctl.warm = snap(face.warm)
        // The effect clock only runs without reduced motion, so spinning, blinking and falling things freeze.
        const animated = !still && (ANIMATED_GLYPHS.has(shown.l) || ANIMATED_GLYPHS.has(shown.r) || face.tear > 0.01)
        if (animated) shown.fx = (shown.fx + dt) % 3600
        ctl.fxTime = shown.fx

        // What he wears: each changed slot pops out, swaps and pops back in (at once with reduced motion).
        const popping = stepProps(dressed, wearing ?? NO_PROPS, dt, still)
        ctl.propEyes = dressed.eyes.id
        ctl.propHead = dressed.head.id
        ctl.propNeck = dressed.neck.id
        propPop.eyes = dressed.eyes.pop
        propPop.head = dressed.head.pop
        propPop.neck = dressed.neck.pop

        // Keep the robot drawing while anything here moves; let it rest once everything has settled. Breathing alone is
        // slow: a third of the frames is plenty, and saves the GPU while Otto sleeps.
        const moving = controller.busy() || read !== null || moved > 1e-4 || animated || popping
        if (moving) { settled = false; return true }
        if (breath > 0 || (base.sleep > 0 && !still)) { settled = false; return ++breathTick % 3 === 0 }
        if (!settled) { settled = true; return true } // one last frame at rest
        return false
      },
    }
    return ctl
  }, [controller])

  // A click opens the panel once the clicks stop, so five quick ones make him dizzy instead (touch.ts, createActivateGate).
  const activate = useRef(onActivate)
  useEffect(() => { activate.current = onActivate }, [onActivate])
  const gate = useMemo(() => createActivateGate(() => activate.current?.(), {
    set: (fn, ms) => window.setTimeout(fn, ms), clear: id => window.clearTimeout(id as number),
  }), [])
  useEffect(() => () => gate.cancel(), [gate])

  return (
    <div onClick={onActivate ? gate.click : undefined} style={{ inlineSize: '100%', blockSize: '100%' }}>
      <ClayRobot
        control={control}
        colors={colors}
        transparent={background.transparent}
        onFrame={onFrame}
        blink={!asleep}
        sleeping={asleep && !calm}
        background={{ top: background.top, bottom: background.bottom, shadow: background.shadow, shadowDepth: background.transparent ? 40 : 24 }}
        // Otto's own gestures do the waving; walking about would leave the dock.
        wave={false}
        walk={false}
        animate={false}
        glance={calm ? 0 : 4}
        response={{ track: 'page', headTurn: 7, eyeTravel: 6, followSpeed: 6, hop: calm ? 0 : 4 }}
        style={{ borderRadius: 'inherit' }}
      />
    </div>
  )
}
