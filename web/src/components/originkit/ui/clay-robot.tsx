/* eslint-disable */
"use client"

import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"

/* ------------------------------------------------------------------ *
 *  ClayRobot
 *
 *  Built after a still the user supplied: a small matte clay robot in a
 *  studio render, standing on a blue-grey cyclorama with a long cool
 *  shadow raked out to the left by a low sun. The light, the clay, the
 *  body and the floor follow that still; the helmet has since been made
 *  round and the robot recoloured so it is its own character, and the
 *  still's toy scenery is gone. Our component is called ClayRobot.
 *
 *  THE FORM IS ONE SIGNED DISTANCE FIELD
 *    Helmet   a slightly wide ellipse from the front, extruded and rolled
 *             almost to its full depth so it reads as a soft pillow.
 *    Visor    a round bed carved with a smooth subtraction, which rolls
 *             the rim into the groove, and a domed round screen sitting
 *             a hair inside it so the gap reads as a dark crease.
 *    Eyes     not geometry: a 2-D signed distance drawn on the screen in
 *             head space, anti-aliased over the pixel, so blinking, looking
 *             and the happy "^ ^" are all one shape morphing.
 *    Body     rounded box + arch between the feet + two ellipsoid arms
 *             hinged at the shoulder, all smooth-unioned. A step lifts
 *             the lower body on one side; a wave stretches one arm.
 *  Units are the still's pixels / 100 at the robot's depth, origin
 *  between the feet.
 *
 *  LIGHT
 *    A blue-grey sky dome (stronger from above and from the sun side) and
 *    one low warm sun from the right, with a soft shadow traced through
 *    the field, fitted per pixel against the still. The floor is not lit;
 *    its shadow is a mix from the Background toward the Shadow colour.
 *
 *  WHAT IT DOES
 *    Head, eyes and body follow the cursor (page-wide or within the
 *    frame) on critically damped springs; eyes lead, body lags. It walks
 *    along the floor to stand under the cursor -- a waddle whose steps
 *    advance with distance, so the feet never slide -- and home again
 *    once the cursor has gone. It waves hello when it lands and when the
 *    cursor arrives, stopping to face you first. When no one is pointing
 *    it glances about and blinks. A tap makes it hop. It can drop in.
 *
 *  COST
 *    Rays are clipped to the head's and body's boxes before marching;
 *    floor pixels trace a shadow ray only when it can meet the robot;
 *    parts are skipped inside the field by their boxes. Only edge pixels
 *    are supersampled. Frames are drawn only while something moves,
 *    vsync-locked, and the buffer steps down when the GPU runs late.
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------ defaults */

const REF_W = 1200
const REF_H = 900
const REF_ASPECT = REF_W / REF_H

const DEFAULT_BACKGROUND = {
    top: "#909EA9",
    bottom: "#CCD0D3",
    shadow: "#2E4D6A",
    shadowDepth: 100,
}

const DEFAULT_COLORS = {
    clay: "#FFC2A1",
    visor: "#2E3747",
    eyes: "#C4F7EC",
}

const DEFAULT_PLACEMENT = { x: 0, y: 0, angle: 0, tilt: 0 }

const DEFAULT_RESPONSE = {
    track: "page" as "page" | "frame",
    headTurn: 7,
    eyeTravel: 6,
    followSpeed: 6,
    hop: 6,
}

const DEFAULT_ADVANCED = {
    cameraDistance: 30,
    sunAngle: 90,
    sunElevation: 25,
    sunStrength: 1,
    skyStrength: 1,
    shadowSoftness: 6,
    occlusion: 1,
    eyeGlow: 0.6,
    gradientCurve: 1.3,
}

const DEFAULTS = {
    walk: true,
    walkSpeed: 5,
    wave: true,
    scale: 100,
    animate: false,
    delay: 0.2,
    glance: 5,
    blink: true,
}

/* -------------------------------------------------------- fixed values */

// Camera height above the floor: the still's frame centre (y 450) sits
// 3.33 units above the feet (y 783).
const CAM_Y = 3.33
// Reference frame height in world units at the robot's depth.
const FRAME_UNITS = REF_H / 100
// Roll turns the composition about its own middle, not the camera axis:
// the robot spans 0..5.9 units, the axis sits at 3.33.
const ROLL_CY = 2.95 - CAM_Y
// Head centre and the point it turns about (just above the neck).
const HEAD_Y = 4.08
const PIVOT_Y = 2.55
// The look target is the cursor's ray met at this depth -- between the
// robot (z 0) and the lens -- so the head turns toward the point on the
// glass the cursor is on, at any Placement or Scale.
const LOOK_Z = 7
// The body turns this share of the head's yaw; the head rolls this much
// per radian of yaw, which is the "curious tilt".
const BODY_SHARE = 0.28
const HEAD_ROLL = -0.16
// Eye travel on the screen, head-space units.
const EYE_X = 0.62
const EYE_UP = 0.46
const EYE_DOWN = 0.2
// Timings.
const BLINK_S = 0.17
const HOP_CROUCH = 0.09
const HOP_AIR = 0.46
const LAND_S = 0.55
const JOY_S = 0.95
const DROP_S = 0.62
const DROP_FROM = 9.5
// Walking: scene units per step, foot lift, side-to-side roll, bob, arm
// swing, and how far the body turns toward where it is going.
const STRIDE = 0.62
const STEP_LIFT = 0.17
const WADDLE = 0.075
const BOB = 0.05
const ARM_SWING = 0.5
const WALK_TURN = 0.5
// Keeps the whole robot (helmet and ears) inside the frame while walking.
const WALK_MARGIN = 3.05
// Begin a walk only for a gap worth crossing; settle once this close.
const WALK_START = 0.6
// Waving: raise, wave, lower (s); the arm's hanging and raised angles,
// and the waves themselves.
const ARM_REST = 0.28
const WAVE_UP = 0.35
const WAVE_HOLD = 1.5
const WAVE_DOWN = 0.4
const WAVE_RAISE = 2.0
const WAVE_SWAY = 0.3
const WAVE_HZ = 2.3

// Light, linear, fitted per pixel against the still (least squares over
// the robot's surface with this file's own normals, occlusion and
// shadow as the basis). The clay's albedo is folded in, so the Clay
// colour acts as a tint relative to its default.
const SKY = [0.456, 0.52, 0.541]
const SKY_UP = [0.03, 0.019, 0.011]
const SKY_SIDE = [0.01, 0.052, 0.081]
const SKY_AWAY = [-0.151, -0.124, -0.087]
const SUN = [0.293, 0.227, 0.17]

// Pixel budget and the buffer steps the quality ladder can take.
const DPR_CAP = 2
const PIXEL_BUDGET = 2.6e6
const LEVELS = [1, 0.85, 0.72, 0.6]
// Otto: a closed mouth, when no control drives it.
const NO_MOUTH = new Float32Array(5)

/* --------------------------------------------------------------- types */

export interface ClayRobotBackground {
    /** Top of the cyclorama gradient. */
    top?: string
    /** Bottom of the cyclorama gradient (the floor). */
    bottom?: string
    /** Colour of the floor at the heart of the robot's shadow. */
    shadow?: string
    /** How dark the shadows are, % (0 = none, 100 = the reference). */
    shadowDepth?: number
}

export interface ClayRobotColors {
    /** Helmet, ears and body. */
    clay?: string
    /** The screen inside the visor. */
    visor?: string
    /** The two eyes shown on the screen. */
    eyes?: string
}

export interface ClayRobotPlacement {
    x?: number
    y?: number
    angle?: number
    tilt?: number
}

export interface ClayRobotResponse {
    /** Follow the cursor anywhere on the page, or only over the frame. */
    track?: "page" | "frame"
    /** How far the head turns toward the cursor (0 keeps it still). */
    headTurn?: number
    /** How far the eyes slide across the screen. */
    eyeTravel?: number
    /** How quickly it catches up with the cursor. */
    followSpeed?: number
    /** Height of the hop on tap (0 turns tapping off). */
    hop?: number
}

export interface ClayRobotAdvanced {
    cameraDistance?: number
    sunAngle?: number
    sunElevation?: number
    sunStrength?: number
    skyStrength?: number
    shadowSoftness?: number
    occlusion?: number
    eyeGlow?: number
    gradientCurve?: number
}

/** Otto: one arm's pose, added to the robot's own (radians; ext 0..1 stretches the clay arm). */
export interface ClayArm {
    raise: number
    swing: number
    ext: number
}

/**
 * Otto: lets the host drive the robot every frame (voice states, gestures, lip-sync) on top of its own motion.
 * Angles are added to the robot's own (radians, the robot's conventions: +pitch looks up, +yaw turns to the viewer's
 * right). `update` runs once per animation tick; return true while something is moving so the loop keeps drawing.
 */
export interface ClayControl {
    update(dt: number): boolean
    /** 0..1: how much of the cursor-following head turn survives. */
    look: number
    yaw: number
    pitch: number
    roll: number
    /** Whole-robot lift (scene units) and squash (+ squashes, - stretches). */
    lift: number
    squash: number
    armL: ClayArm
    armR: ClayArm
    /** 0..1 per arm: how much of the robot's own arm motion (walk swing, its own wave) survives. */
    baseL: number
    baseR: number
    /** Multiplies how open the eyes are; joy (0..1) bends them into happy arcs; eyeX/eyeY shift the gaze. */
    eyeOpen: number
    joy: number
    eyeX: number
    eyeY: number
    /** Each eye's tilt (rad, mirrored: + drops the outer corners) and height (viewer's left, right; 1 = the robot's own). */
    eyeTilt: number
    eyeScaleL: number
    eyeScaleR: number
    /** Multiplies the time between blinks (1 = the robot's own rhythm). */
    blinkInterval: number
    /**
     * Otto: the glyph id for each eye (viewer's left, right; EYE_GLYPHS in otto/robot/robot.ts, 0 = the robot's own eye),
     * and glyphFade 0..1, how much of the eyes shows (the host fades out, swaps the glyph, fades back in).
     */
    glyphL: number
    glyphR: number
    glyphFade: number
    /** Otto: 0..1 each: blush stripes under the eyes, a sweat drop, tear streaks. */
    blush: number
    sweat: number
    tear: number
    /** Otto: the resting mouth id when not speaking (MOUTH_SHAPES in otto/robot/robot.ts, 0 = none). */
    mouthShape: number
    /** Otto: 0..1, how much of the resting mouth shows (the host fades it out, swaps the shape, fades it back in). */
    mouthFade?: number
    /**
     * Otto: the effect clock (seconds) for animated glyphs and tears: spiral spin, battery blink, scramble flicker,
     * loading dots, falling tears. The host stops it under reduced motion, which freezes them.
     */
    fxTime?: number
    /**
     * Otto: what he wears, as shader ids (PROPS in otto/robot/robot.ts; 0 = nothing) for the eyes, head and neck slots,
     * and propPop 0..1 per slot, how much of it shows (the host pops it in and out, swapping the prop between).
     */
    propEyes: number
    propHead: number
    propNeck: number
    propPop?: { eyes: number; head: number; neck: number }
    /** Eye glow, or null for the `advanced.eyeGlow` prop; eye colour (sRGB 0..1), or null for `colors.eyes`. */
    glow: number | null
    eyeColor: [number, number, number] | null
    /** Five mouth bars, 0..1 each, and how much of the mouth shows (0 hides it). */
    mouth: Float32Array
    mouthOn: number
    /**
     * Otto: the robot's frame itself travels across the page at this speed (CSS px/s, + to the viewer's right). The legs
     * walk to match it, feet planted, while the robot stays centred in its frame.
     */
    travel: number
    /** Otto: body turn (rad, + toward the viewer's right), not scaled by `look`; the head turns with it. */
    turn: number
    /** Otto: body lean (rad, + tips the top toward the viewer's right). */
    lean: number
    /** Otto: a point on the page (client px) to look at instead of the cursor, or null. */
    aim: { x: number; y: number } | null
}

export interface ClayRobotProps {
    background?: ClayRobotBackground
    colors?: ClayRobotColors
    /** How big the robot draws in its frame, 100% = the reference. */
    scale?: number
    placement?: ClayRobotPlacement
    /** Drop in from above when it first appears. */
    animate?: boolean
    /** Seconds before the drop-in starts. */
    delay?: number
    response?: ClayRobotResponse
    /** How often it glances about when no one is pointing (0 = never). */
    glance?: number
    /** Walk along the floor to stand under the cursor. */
    walk?: boolean
    /** How fast it walks. */
    walkSpeed?: number
    /** Wave hello when it lands and when the cursor arrives. */
    wave?: boolean
    /** Blink now and then. */
    blink?: boolean
    advanced?: ClayRobotAdvanced
    style?: CSSProperties
    /** Otto: drive the robot from outside (see ClayControl). */
    control?: ClayControl
    /** Otto: no backdrop -- only the robot and its floor shadow, over whatever is behind (read once, when the robot starts). */
    transparent?: boolean
    /** Otto: expose a just-drawn local canvas frame to an optional presentation adapter. */
    onFrame?: (canvas: HTMLCanvasElement) => void
}

/* ------------------------------------------------------------- colours */

const colorCache = new Map<string, [number, number, number]>()

/** sRGB 0..1 from hex / rgb() / rgba() / var(--x, fallback). */
function toRGB(input: string | undefined, fallback: string): [number, number, number] {
    const key = input || fallback
    const hit = colorCache.get(key)
    if (hit) return hit
    let s = key.trim()
    const v = /^var\([^,]+,\s*(.+)\)$/.exec(s)
    if (v) s = v[1].trim()
    let out: [number, number, number] | null = null
    const hex = /^#([0-9a-f]{3,8})$/i.exec(s)
    if (hex) {
        let h = hex[1]
        if (h.length === 3 || h.length === 4)
            h = h
                .slice(0, 3)
                .split("")
                .map((c) => c + c)
                .join("")
        out = [
            parseInt(h.slice(0, 2), 16) / 255,
            parseInt(h.slice(2, 4), 16) / 255,
            parseInt(h.slice(4, 6), 16) / 255,
        ]
    } else {
        const m = /rgba?\(([^)]+)\)/i.exec(s)
        if (m) {
            const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat)
            if (p.length >= 3) out = [p[0] / 255, p[1] / 255, p[2] / 255]
        }
    }
    if (!out) out = key === fallback ? [0.5, 0.5, 0.5] : toRGB(fallback, fallback)
    colorCache.set(key, out)
    return out
}

const lin = (c: number) => Math.pow(c, 2.2)
// The clay the light was fitted under; colours apply relative to it.
const CLAY_LIN = [0xee, 0xef, 0xeb].map((c) => lin(c / 255))

/* ------------------------------------------------------------- shaders */

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uRes;      // buffer px
uniform float uS;       // reference frame height, buffer px
uniform vec2 uOff;      // placement offset, buffer px (GL y-up)
uniform vec2 uRoll;     // cos, sin of Angle
uniform float uD;       // camera distance
uniform mat3 uW2S;      // world -> scene (tilt, scale)
uniform float uScale;   // scene -> world distance
uniform float uHop;     // robot lift, scene units
uniform vec2 uSq;       // squash: x/z scale, y scale
uniform mat3 uBody;     // world-from-body inverse (yaw)
uniform mat3 uHead;     // body-from-head inverse (yaw, pitch, roll)
uniform vec4 uEye;      // eye offset x, y, open 0..1, joy 0..1
uniform vec3 uBoxMin;   // scene-space bounds of everything drawn
uniform vec3 uBoxMax;
uniform vec3 uSun;      // world direction toward the sun
uniform vec3 uSunCol;   // linear
uniform vec3 uSky;      // linear, flat fill
uniform vec3 uSkyUp;    // linear, per unit of n.y
uniform vec3 uSkySide;  // linear, per unit facing the sun
uniform vec3 uSkyAway;  // linear, per unit facing away from it
uniform float uSoft;
uniform float uAO;
uniform vec3 uBgTop;    // sRGB
uniform vec3 uBgBot;
uniform float uCurve;
uniform vec3 uShadowCol;
uniform float uShDepth; // 0 no shadow .. 1 full shadow
uniform vec3 uClay;     // linear albedo
uniform vec3 uVisor;
uniform vec3 uEyeCol;   // sRGB, emissive
uniform float uGlow;
uniform float uWalkX;   // robot's walk along the floor, scene units
uniform vec2 uFeet;     // lift of the left and right foot
uniform vec4 uArms;     // left (raise, swing), right (raise, swing)
uniform vec2 uArmExt;   // how far each arm is stretched out, 0..1
uniform vec4 uBodyBox;  // body box: centre y, half size xyz
uniform int uSamples;
// Otto: a five-bar mouth under the eyes, driven by the voice (0..1 per bar), and how much of it shows.
uniform float uMouth[5];
uniform float uMouthOn;
// Otto: 1 draws no backdrop: only the robot and its floor shadow, with alpha, over the page.
uniform float uClear;
// Otto: eye shape per face -- tilt (rad, mirrored: + drops the outer corners), height of the left and right eye.
uniform vec3 uEyeShape;
// Otto: eye glyph id of the left and right eye (EYE_GLYPHS in otto/robot/robot.ts) and how much of the eyes shows.
uniform vec3 uGlyph;
// Otto: resting mouth id (MOUTH_SHAPES in otto/robot/robot.ts) and how much of it shows.
uniform vec2 uRest;
// Otto: blush, sweat and tear amounts (0..1) and the effect clock (s), which stops under reduced motion.
uniform vec4 uFx;

out vec4 fragColor;

#define CAM_Y ${CAM_Y.toFixed(3)}
#define FRAME_UNITS ${FRAME_UNITS.toFixed(3)}
#define ROLL_CY ${ROLL_CY.toFixed(3)}
#define HEAD_C vec3(0.0, ${HEAD_Y.toFixed(3)}, 0.0)
#define PIVOT vec3(0.0, ${PIVOT_Y.toFixed(3)}, 0.0)

float smin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

float sdRR(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// Rounded rectangle (half size b, corner rc) extruded to half depth hz,
// every depth edge rounded by re.
float sdSlab(vec3 p, vec2 b, float rc, float hz, float re) {
    float d = sdRR(p.xy, b, rc);
    vec2 w = vec2(d + re, abs(p.z) - hz + re);
    return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - re;
}
float sdBox(vec3 p, vec3 b) {
    vec3 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float sdRBox(vec3 p, vec3 b, float r) {
    vec3 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdEll(vec3 p, vec3 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / k1;
}
float sdCap(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
}
// Arc about +y, half-aperture given as (sin, cos), radius ra, thickness rb.
float sdArc(vec2 p, vec2 sc, float ra, float rb) {
    p.x = abs(p.x);
    return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * ra) : abs(length(p) - ra)) - rb;
}

// 2-D ellipse distance (iq's bound: exact on the outline, safe off it).
float sdEll2(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = max(length(p / (r * r)), 1e-4);
    return k0 * (k0 - 1.0) / k1;
}
// An outline (2-D distance d2) extruded to half depth hz, every depth
// edge rounded by re.
float extrude(float d2, float z, float hz, float re) {
    vec2 w = vec2(d2 + re, abs(z) - hz + re);
    return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - re;
}

/* head space: origin at the helmet's centre, +z toward the lens.
   The helmet is round -- a slightly wide ellipse from the front, rolled
   into a deep pillow -- with a round domed screen set in it. Coarse
   leaves out the screen: shadow and sky probes only need the shell, and
   the screen sits inside the shell's open bed. */
vec2 head(vec3 p, bool fine) {
    float sh = extrude(sdEll2(p.xy, vec2(2.5, 2.3)), p.z, 0.95, 0.8);
    // A soft-walled round bed for the screen: the rim rolls into it.
    vec2 v = p.xy - vec2(0.0, -0.1);
    sh = smax(sh, -extrude(sdEll2(v, vec2(2.02, 1.8)), p.z - 0.95, 0.3, 0.05), 0.16);

    vec3 e = vec3(abs(p.x) - 2.6, p.y, p.z + 0.05);
    vec2 we = vec2(length(e.yz) - 0.42, abs(e.x) - 0.06);
    float ear = min(max(we.x, we.y), 0.0) + length(max(we, 0.0)) - 0.2;
    sh = smin(sh, ear, 0.05);
    if (!fine) return vec2(sh, 1.0);

    // The screen: a domed round pillow sitting proud in that bed.
    vec2 n = v / vec2(1.98, 1.76);
    float sz = p.z - 0.62 + 0.12 * dot(n, n);
    float scr = extrude(sdEll2(v, vec2(1.98, 1.76)), sz, 0.34, 0.17) * 0.9;
    return sh < scr ? vec2(sh, 1.0) : vec2(scr, 2.0);
}

/* body space: origin between the feet */
#define SHOULDER vec3(1.017, 1.62, 0.05)

float body(vec3 p) {
    // Walking lifts one foot: the lower body on that side rises, fading
    // out by the waist, so the step reads without separate legs.
    float lift = mix(uFeet.x, uFeet.y, smoothstep(-0.3, 0.3, p.x));
    vec3 q = p;
    q.y -= lift * (1.0 - smoothstep(0.0, 1.0, q.y));
    float d = sdRBox(q - vec3(0.0, 1.05, 0.0), vec3(0.99, 1.05, 0.72), 0.5);
    // Arch between the feet: a low triangle, blended wide, so the flanks
    // flare into the feet and the peak rounds over.
    vec2 ta = vec2(abs(q.x), q.y + 0.06);
    float tri = max(dot(ta, vec2(0.33, 0.944)) - 0.3 * 0.944, -ta.y);
    d = smax(d, -max(tri, abs(q.z) - 1.4), 0.17);
    // The squeeze above stretches distances by up to lift / waist.
    d *= 1.0 - 1.1 * max(uFeet.x, uFeet.y);

    // Arms hinge at the shoulder: swing forward/back, then raise outward.
    // At (0.28, 0) this is exactly the hanging nub of the still.
    vec2 arm = p.x > 0.0 ? uArms.zw : uArms.xy;
    // A waving arm stretches like soft clay, so the hand clears the helmet.
    float ext = p.x > 0.0 ? uArmExt.y : uArmExt.x;
    vec3 a = p;
    a.x = abs(a.x);
    a -= SHOULDER;
    float c1 = cos(arm.y), s1 = sin(arm.y);
    a.yz = mat2(c1, s1, -s1, c1) * a.yz;
    float c2 = cos(arm.x), s2 = sin(arm.x);
    a.xy = vec2(a.x * c2 + a.y * s2, -a.x * s2 + a.y * c2);
    a.y += 0.3 + 0.5 * ext;
    return smin(d, sdEll(a, vec3(0.24 - 0.03 * ext, 0.37 + 0.5 * ext, 0.25 - 0.03 * ext)), 0.06);
}

vec3 toBody(vec3 ps) {
    vec3 pr = ps;
    pr.x -= uWalkX;
    pr.y -= uHop;
    pr /= vec3(uSq.x, uSq.y, uSq.x);
    return uBody * pr;
}
vec3 toHead(vec3 pr) { return uHead * (pr - PIVOT) + PIVOT - HEAD_C; }

#define HEAD_B vec3(2.9, 2.32, 1.0)
#define BODY_C vec3(0.0, uBodyBox.x, 0.0)
#define BODY_B uBodyBox.yzw
// Beyond this, no probe (occlusion, sky, normal) can tell the box from
// the part, so the box distance may stand in for it.
#define REACH 1.5

/* Scene distance (scene units) and material id. A part is evaluated
   only if its box is nearer than the best distance so far, which leaves
   the union exact; boxes stand in only when everything is out of reach. */
vec2 sceneD(vec3 ps, bool fine) {
    float kq = min(uSq.x, uSq.y);
    vec3 pr = toBody(ps);
    vec3 ph = toHead(pr);
    float bh = sdBox(ph, HEAD_B) * kq;
    float bb = sdBox(pr - BODY_C, BODY_B) * kq;
    float far = min(bh, bb);
    if (far > REACH) return vec2(far, 1.0);
    vec2 res = vec2(1e5, 1.0);
    if (bh < bb) {
        res = head(ph, fine);
        res.x *= kq;
        if (bb < res.x) {
            float d = body(pr) * kq;
            if (d < res.x) res = vec2(d, 1.0);
        }
    } else {
        res = vec2(body(pr) * kq, 1.0);
        if (bh < res.x) {
            vec2 h = head(ph, fine);
            h.x *= kq;
            if (h.x < res.x) res = h;
        }
    }
    return res;
}

float mapD(vec3 p) { return sceneD(uW2S * p, true).x * uScale; }
float mapC(vec3 p) { return sceneD(uW2S * p, false).x * uScale; }

// Forward differences against the distance the march already has.
vec3 calcN(vec3 p, float d0, float e) {
    return normalize(vec3(
        mapD(p + vec3(e, 0.0, 0.0)),
        mapD(p + vec3(0.0, e, 0.0)),
        mapD(p + vec3(0.0, 0.0, e))) - d0);
}

// Ray against the scene box, in world t. Scene space is a linear map of
// world space, so the same t serves both.
vec2 boxT(vec3 ro, vec3 rd) {
    vec3 o = uW2S * ro;
    vec3 d = uW2S * rd;
    vec3 inv = 1.0 / d;
    vec3 t0 = (uBoxMin - o) * inv;
    vec3 t1 = (uBoxMax - o) * inv;
    vec3 lo = min(t0, t1), hi = max(t0, t1);
    return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}

// Ray against a box (centre c, half size b) in whatever space o, d are.
vec2 slab(vec3 o, vec3 d, vec3 c, vec3 b) {
    vec3 inv = 1.0 / d;
    vec3 t0 = (c - b - o) * inv;
    vec3 t1 = (c + b - o) * inv;
    vec3 lo = min(t0, t1), hi = max(t0, t1);
    return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}
vec2 spanWith(vec2 s, vec2 b) {
    return b.y > max(b.x, 0.0) ? vec2(min(s.x, b.x), max(s.y, b.y)) : s;
}

float softShadow(vec3 ro, vec3 rd) {
    vec2 bt = boxT(ro, rd);
    if (bt.y <= max(bt.x, 0.0)) return 1.0;
    // Classic k*h/t penumbra. The "improved" variant speckles on rays
    // that graze the blended (inexact) parts of this field.
    float t = max(bt.x, 0.03 * uScale);
    float res = 1.0;
    for (int i = 0; i < 20; i++) {
        float h = mapC(ro + rd * t);
        res = min(res, uSoft * h / t);
        t += clamp(h, 0.04 * uScale, 0.8 * uScale);
        if (res < 0.003 || t > bt.y) break;
    }
    res = clamp(res, 0.0, 1.0);
    return res * res * (3.0 - 2.0 * res);
}

float calcAO(vec3 p, vec3 n) {
    float occ = 0.0, sc = 1.0;
    for (int i = 0; i < 5; i++) {
        float h = (0.03 + 0.14 * float(i)) * uScale;
        occ += (h - mapD(p + n * h)) * sc;
        sc *= 0.72;
    }
    // Floored: a crease reads as a soft line, not a black cut.
    return mix(0.3, 1.0, clamp(1.0 - uAO * 1.5 * occ / uScale, 0.0, 1.0));
}

// Large-scale sky occlusion: three long probes up and out along the
// normal. This is what darkens the body under the overhanging helmet.
float skyVis(vec3 p, vec3 n) {
    vec3 dir = normalize(n + vec3(0.0, 1.0, 0.0));
    float occ = 0.0;
    for (int i = 0; i < 3; i++) {
        float h = (0.4 + 0.5 * float(i)) * uScale;
        occ += clamp(1.0 - mapC(p + dir * h) / h, 0.0, 1.0);
    }
    return 1.0 - uAO * 0.5 * occ / 3.0;
}

/* Otto: everything below that draws glyphs, resting mouths and screen effects is compiled only into the faces
   variant of this shader (OTTO_FACES 1), built the first time a face needs it; the default variant is the robot's
   own pill-eyed shader, so mounting costs no more to compile than before. */
#if OTTO_FACES // Otto: faces variant only
// Otto: 2-D shapes for the eye glyphs, the resting mouths and the screen effects (head units, screen space).
float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float glyphHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Otto: iq's heart, tip at the origin, about 1.1 tall.
float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
    vec2 a = p - vec2(0.0, 1.0), b = p - 0.5 * max(p.x + p.y, 0.0);
    return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}
// Otto: iq's five-point star, outer radius r, inner ratio rf.
float sdStar5(vec2 p, float r, float rf) {
    const vec2 k1 = vec2(0.809016994375, -0.587785252292);
    const vec2 k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
// Otto: a drop: round bottom r1 at the origin, point r2 at height h.
float sdDrop(vec2 p, float r1, float r2, float h) {
    p.x = abs(p.x);
    float b = (r1 - r2) / h;
    float a = sqrt(1.0 - b * b);
    float k = dot(p, vec2(-b, a));
    if (k < 0.0) return length(p) - r1;
    if (k > a * h) return length(p - vec2(0.0, h)) - r2;
    return dot(p, vec2(a, b)) - r1;
}
// Otto: a battery outline (half size b) with its nub on the viewer's right, n cell slots: the first cell lit, the
// second blinking on the effect clock (low charge).
float batterySD(vec2 p, vec2 b, float n) {
    float d = abs(sdRR(p, b, 0.06)) - 0.035;
    d = min(d, sdRR(p - vec2(b.x + 0.06, 0.0), vec2(0.04, b.y * 0.45), 0.02));
    float inner = b.x - 0.08;
    float cw = 2.0 * inner / n;
    for (int i = 0; i < 2; i++) {
        float cx = -inner + cw * (float(i) + 0.5);
        float c = sdRR(p - vec2(cx, 0.0), vec2(cw * 0.5 - 0.035, b.y - 0.085), 0.02);
        if (i == 1 && fract(uFx.w * 1.1) > 0.55) c = 1e3;
        d = min(d, c);
    }
    return d;
}

/* Otto: one eye glyph (ids are the indices of EYE_GLYPHS in otto/robot/robot.ts; 0, the robot's own pill, is drawn
   by eyeSD). g is eye-local space as the viewer's left eye sees it, mirrored for the right eye (+x toward the middle
   of the face), so chevron and slant point inward; r is the eye's own unmirrored space, for glyphs that must read the
   same way in both eyes (question, note, battery, hook, sparkle's glint, loading dots). seed: 0 left eye, 1 right. */
float glyphSD(vec2 g, vec2 r, int id, float seed) {
    float t = uFx.w;
    if (id == 1) return sdHeart(g / 0.72 + vec2(0.0, 0.56)) * 0.72; // heart
    if (id == 2) return sdStar5(g + vec2(0.0, 0.03), 0.47, 0.47) - 0.025; // star
    if (id == 3) { vec2 a = vec2(g.x, abs(g.y)); return sdSeg(a, vec2(-0.2, 0.3), vec2(0.2, 0.0)) - 0.085; } // chevron >
    if (id == 4) return abs(length(g) - 0.27) - 0.08; // ring
    if (id == 5) { // spiral, turning on the effect clock
        float rr = length(g);
        float k = 0.12 / 6.2831853;
        float a = mod(atan(g.y, g.x) + t * 3.0, 6.2831853);
        float n = floor((rr / k - a) / 6.2831853 + 0.5);
        float d = abs(rr - k * (a + 6.2831853 * n)) - 0.035;
        return max(d, rr - 0.42);
    }
    if (id == 6) return length(g) - 0.14; // dot
    if (id == 7) return sdRR(g, vec2(0.33, 0.075), 0.075); // dash
    if (id == 8) return min(sdRR(g - vec2(0.0, 0.27), vec2(0.36, 0.075), 0.06), sdRR(g - vec2(0.0, -0.06), vec2(0.075, 0.3), 0.06)); // tee
    if (id == 9) { // hook: a half-lidded eye (lid cut flat across the top), its dark pupil to the viewer's right in both
        vec2 c = r - vec2(0.0, -0.1);
        float shell = max(sdRR(c, vec2(0.39, 0.3), 0.2), c.y - 0.14);
        return max(shell, -(length(c - vec2(0.2, -0.04)) - 0.12));
    }
    if (id == 10) return batterySD(r, vec2(0.3, 0.2), 3.0); // battery (one per eye)
    if (id == 11) { // question mark
        float arc = sdArc(rot2(0.5236) * (r - vec2(0.0, 0.14)), vec2(0.819, -0.574), 0.17, 0.06);
        float stem = sdSeg(r, vec2(0.065, -0.02), vec2(0.0, -0.15)) - 0.06;
        return min(min(arc, stem), length(r - vec2(0.0, -0.33)) - 0.075);
    }
    if (id == 12) { // eighth note
        float head = sdEll2(rot2(0.45) * (r - vec2(-0.1, -0.24)), vec2(0.14, 0.1));
        float stem = sdSeg(r, vec2(0.03, -0.22), vec2(0.03, 0.32)) - 0.035;
        float flag = sdSeg(r, vec2(0.03, 0.32), vec2(0.2, 0.12)) - 0.04;
        return min(head, min(stem, flag));
    }
    if (id == 13) { // scramble: bars jumping about, flickering on the effect clock
        float d = 1e3;
        float f = floor(t * 14.0);
        for (int i = 0; i < 4; i++) {
            float fi = float(i) + seed * 5.0;
            if (glyphHash(vec2(fi + 13.0, f)) > 0.85) continue;
            vec2 c = r - vec2((glyphHash(vec2(fi, f)) - 0.5) * 0.24, 0.27 - float(i) * 0.18);
            d = min(d, sdRR(c, vec2(0.13 + 0.16 * glyphHash(vec2(fi + 7.0, f)), 0.05), 0.03));
        }
        return d;
    }
    if (id == 14) { // loading dots, pulsing left to right across both eyes
        float d = 1e3;
        for (int i = 0; i < 3; i++) {
            float fi = float(i) + seed * 3.0;
            float pulse = 0.5 + 0.5 * sin(t * 5.0 - fi * 0.9);
            d = min(d, length(r - vec2((float(i) - 1.0) * 0.27, 0.0)) - (0.075 + 0.05 * pulse));
        }
        return d;
    }
    if (id == 15) return sdSeg(g, vec2(-0.3, 0.2), vec2(0.3, -0.1)) - 0.11; // slant: a backslash left, a slash right
    if (id == 16) return sdArc(vec2(g.x, 0.1 - g.y), vec2(0.906, 0.423), 0.3, 0.075); // arcDown: a U
    if (id == 17) { // sparkle: a big eye with glints cut in its upper left
        float d = sdRR(r, vec2(0.39, 0.44), 0.16);
        d = max(d, -(length(r - vec2(-0.14, 0.2)) - 0.1));
        return max(d, -(length(r - vec2(0.04, 0.05)) - 0.045));
    }
    return 1e3;
}
#endif // Otto

float eyeSD(vec2 p) {
    vec2 q = p - vec2(uEye.x, -0.5 + uEye.y);
#if OTTO_FACES // Otto: faces variant only
    // Otto: both eyes a battery: one wide battery across the middle of the screen.
    if (abs(uGlyph.x - 10.0) < 0.5 && abs(uGlyph.y - 10.0) < 0.5) {
        float sb = clamp(uEye.z, 0.06, 1.2);
        return batterySD(vec2(q.x, q.y / sb), vec2(0.85, 0.3), 4.0) * min(sb, 1.0);
    }
#endif // Otto
    bool left = q.x < 0.0; // Otto
    float side = left ? uEyeShape.y : uEyeShape.z; // Otto: each eye's own height
    q.x = abs(q.x) - 0.5;
    // Otto: tilt each eye about its centre; in the mirrored half-space one angle tilts both eyes symmetrically.
    float ct = cos(uEyeShape.x), st = sin(uEyeShape.x);
    q = vec2(ct * q.x - st * q.y, st * q.x + ct * q.y);
#if OTTO_FACES // Otto: faces variant only
    // Otto: any glyph but the pill: scaled by the eye's size, squashed by how open it is (and so by blinks).
    float id = left ? uGlyph.x : uGlyph.y;
    if (id > 0.5) {
        float sy = max(uEye.z, 0.06);
        vec2 s = q / side;
        s.y /= sy;
        return glyphSD(vec2(-s.x, s.y), vec2(left ? -s.x : s.x, s.y), int(id + 0.5), left ? 0.0 : 1.0) * side * min(sy, 1.0);
    }
#endif // Otto
    float hy = max(0.4 * uEye.z * side, 0.03);
    float rect = sdRR(q, vec2(0.39, hy), min(0.13, hy));
    float arc = sdArc(q + vec2(0.0, 0.15), vec2(0.906, 0.423), 0.28, 0.07);
    return mix(rect, arc, uEye.w);
}

// Otto: the mouth, in the same screen space as the eyes, following their gaze a little.
float mouthSD(vec2 p) {
    if (uMouthOn < 0.01) return 1e3;
    vec2 c = p - vec2(uEye.x * 0.6, -1.22 + uEye.y * 0.6);
    float d = 1e3;
    for (int i = 0; i < 5; i++) {
        vec2 q = c - vec2(float(i - 2) * 0.2, 0.0);
        float hy = (0.045 + 0.34 * uMouth[i]) * uMouthOn;
        d = min(d, sdRR(q, vec2(0.055 * uMouthOn, hy), 0.045 * uMouthOn));
    }
    return d;
}

#if OTTO_FACES // Otto: faces variant only
// Otto: the resting mouth (MOUTH_SHAPES ids), thinning away as the talking bars come in.
float restMouthSD(vec2 p) {
    if (uRest.x < 0.5 || uRest.y < 0.01 || uMouthOn > 0.99) return 1e3;
    vec2 c = p - vec2(uEye.x * 0.6, -1.22 + uEye.y * 0.6);
    int id = int(uRest.x + 0.5);
    float d = 1e3;
    if (id == 1 || id == 3) d = sdArc(vec2(c.x, 0.1 - c.y), vec2(0.866, 0.5), 0.22, 0.04); // smile
    if (id == 3) d = min(d, max(length(c - vec2(0.07, -0.17)) - 0.1, c.y + 0.14)); // + tongue, hanging below the lip
    if (id == 2) d = sdRR(c, vec2(0.17, 0.035), 0.035); // flat
    if (id == 4) { // wobble: the wave flattens away from the line, so its glow below stays smooth
        float w = 0.035 * sin(c.x * 30.0) * (1.0 - smoothstep(0.05, 0.16, abs(c.y)));
        d = max(abs(c.y - w) * 0.75 - 0.03, abs(c.x) - 0.22);
    }
    if (id == 5) d = abs(length(c) - 0.09) - 0.035; // o
    return d + 0.08 * uMouthOn;
}

/* Otto: the screen effects: x blush stripes under the eyes, y a sweat drop at the upper right, z tear streaks from
   under each eye with a drop falling on the effect clock. */
vec3 effectsSD(vec2 p) {
    vec3 d = vec3(1e3);
    if (uFx.x > 0.001) {
        vec2 w = p - vec2(uEye.x, uEye.y) * 0.6 - vec2(0.0, -1.0);
        vec2 b = vec2(abs(w.x) - 1.2, w.y);
        float u = (w.x - w.y) * 0.7071;
        d.x = max(sdEll2(b, vec2(0.3, 0.16)), abs(fract(u / 0.11) - 0.5) * 0.11 - 0.022);
    }
    if (uFx.y > 0.001) d.y = sdDrop(p - vec2(1.36, 0.42), 0.11, 0.02, 0.22);
    if (uFx.z > 0.001) {
        vec2 tq = p - vec2(uEye.x, uEye.y);
        tq.x = abs(tq.x) - 0.78;
        float streak = sdSeg(tq, vec2(0.0, -0.82), vec2(0.0, -1.6)) - 0.028;
        float dy = -0.82 - fract(uFx.w * 0.6) * 0.72;
        d.z = min(streak, sdDrop(tq - vec2(0.0, dy), 0.065, 0.015, 0.14));
    }
    return d;
}
#endif // Otto

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
    vec3 ro = vec3(0.0, CAM_Y, uD);
    // world units per buffer pixel, per unit of distance
    float pxk = FRAME_UNITS / (uS * uD);
    vec3 os = uW2S * ro;
    vec3 sqv = vec3(uSq.x, uSq.y, uSq.x);
    vec3 ob = uBody * ((os - vec3(uWalkX, uHop, 0.0)) / sqv);
    vec3 ohd = uHead * (ob - PIVOT) + PIVOT - HEAD_C;
    float kq = min(uSq.x, uSq.y);

    // Cyc gradient lives on the frame, so Placement never moves it.
    float v = 1.0 - gl_FragCoord.y / uRes.y;
    vec3 bg = mix(uBgTop, uBgBot, 1.0 - pow(1.0 - v, uCurve));

    // Edge-adaptive supersampling. Every pixel traces and shades its
    // centre. A pixel that turns out to sit on an edge -- a near miss, a
    // grazing hit, or a hit that brushed past something nearer on the way
    // -- traces four more rays on a rotated grid. Those only decide
    // coverage: one landing on the centre's surface reuses its colour, and
    // at most one other colour is shaded per pixel. They also start where
    // the centre ray first came within 1.5 px of anything (nothing nearer
    // can lie 0.4 px to the side) and stop early, because grazing rays
    // crawl and every lane in the warp waits on them. One loop, one march,
    // one shading block, no derivatives (ANGLE zeroes them in such loops).
    vec3 acc = vec3(0.0);
    float cnt = 0.0;
    float aAcc = 0.0; // Otto: coverage, for uClear
    bool edge = false;
    vec3 colC = bg, colO = bg;
    float aC = 1.0, aO = 1.0; // Otto
    bool hitC = false, haveO = false;
    float idC = 0.0, tWarm = 0.0;
    // The bound is a uniform (always 5) so the compiler cannot unroll
    // five copies of the march.
    for (int s = 0; s < uSamples; s++) {
        if (s > 0 && !edge) break;
        float a = 0.4636 + float(s - 1) * 1.5708;
        vec2 off = s == 0 ? vec2(0.0) : 0.395 * vec2(cos(a), sin(a));
        vec2 fc = gl_FragCoord.xy + off - 0.5 * uRes - uOff;
        vec2 q = fc / uS * FRAME_UNITS - vec2(0.0, ROLL_CY);
        q = mat2(uRoll.x, uRoll.y, -uRoll.y, uRoll.x) * q + vec2(0.0, ROLL_CY);
        vec3 rd = normalize(vec3(q, -uD));
        float tf = rd.y < 0.0 ? -ro.y / rd.y : 1e9;

        // March only where the ray crosses a part's box: head (in head
        // space, so it turns with it) and body.
        vec3 ds = uW2S * rd;
        vec3 db = uBody * (ds / sqv);
        vec2 span = vec2(1e9, -1e9);
        span = spanWith(span, slab(ohd, uHead * db, vec3(0.0), HEAD_B + 0.02));
        span = spanWith(span, slab(ob, db, BODY_C, BODY_B + 0.02));
        bool hit = false;
        float t = max(max(span.x, 0.0), tWarm);
        float tEnd = min(span.y, tf);
        float hitAt = s == 0 ? 0.25 : 0.4;
        int steps = s == 0 ? 96 : 40;
        // rmin: closest approach of a miss. near: a closest approach the
        // ray then pulled away from -- something it brushed past.
        float rmin = 1e9, near = 1e9, prevR = 1e9;
        vec2 hitD = vec2(0.0, 1.0);
        if (tEnd > t) {
            // Over-relaxed sphere tracing (Keinert et al. 2014): step 1.4x
            // the distance while successive spheres overlap, else step
            // back and continue plainly.
            float w = 1.4, lastD = 0.0, step = 0.0;
            for (int i = 0; i < 96; i++) {
                if (i >= steps) break;
                vec2 dd = sceneD(uW2S * (ro + rd * t), true);
                float d = dd.x * uScale;
                bool fail = w > 1.0 && d + lastD < step;
                if (fail) {
                    step -= w * step;
                    w = 1.0;
                } else {
                    float fp = pxk * t;
                    if (d < hitAt * fp) { hit = true; hitD = vec2(d, dd.y); break; }
                    float r = d / fp;
                    if (s == 0 && r < 1.5 && rmin >= 1.5) tWarm = t;
                    rmin = min(rmin, r);
                    if (r > prevR) near = min(near, prevR);
                    prevR = r;
                    step = d * w;
                }
                lastD = d;
                t += step;
                if (t > tEnd) break;
            }
            if (s == 0 && hit && rmin >= 1.5) tWarm = t;
        }

        bool same = s > 0 && hit == hitC && (!hit || abs(hitD.y - idC) < 0.5);
        vec3 col = same ? colC : colO;
        float al = same ? aC : aO; // Otto
        if (s == 0 || (!same && !haveO)) {
            col = bg;
            al = 1.0; // Otto
            vec3 n = vec3(0.0, 1.0, 0.0);
            vec3 p = ro + rd * t;
            vec3 pf = ro + rd * min(tf, 1e4);
            float ao = 1.0;
            float ndl = 0.0;
            if (hit) {
                n = calcN(p, hitD.x, max(pxk * t * 0.5, 0.0015 * uScale));
                ao = calcAO(p, n) * skyVis(p, n);
                ndl = dot(n, uSun);
            }
            // One shadow trace: from the surface if there is one, else
            // from the floor behind it.
            bool wantSh = hit ? ndl > 0.03 : tf < 1e8;
            float sh = wantSh ? softShadow(hit ? p + n * 0.01 * uScale : pf, uSun) : (hit ? 0.0 : 1.0);
            // Shadow depth lightens the sun's shadow on the robot itself.
            if (hit) sh = mix(1.0, sh, uShDepth);

            if (hit) {
                float id = hitD.y;
                vec3 alb = id > 1.5 ? uVisor : uClay;
                vec2 sxz = normalize(uSun.xz + 1e-5);
                // Sky dome as a linear fit in the normal: a flat fill, a
                // share from above and a share from each side of the sun.
                float side = dot(n.xz, sxz);
                vec3 lit = (uSky + uSkyUp * n.y + uSkySide * max(side, 0.0) + uSkyAway * max(-side, 0.0)) * ao
                         + uSunCol * max(ndl, 0.0) * sh;
                col = pow(max(alb * lit, 0.0), vec3(1.0 / 2.2));
                if (id > 1.5 && id < 2.5) {
                    // Eyes: a 2-D shape on the screen, anti-aliased over
                    // the pixel's footprint in head units.
                    vec3 ph = toHead(toBody(uW2S * p));
#if OTTO_FACES // Otto: faces variant only
                    // Otto: eyes (faded by uGlyph.z while a glyph is swapped), talking bars and resting mouth (faded
                    // by uRest.y), each its own layer; with both fades at 1 this is the robot's min(eye, mouth).
                    float eD = eyeSD(ph.xy);
                    float mD = mouthSD(ph.xy);
                    float rD = restMouthSD(ph.xy);
                    float eW = 0.75 * pxk * t / (uScale * kq);
                    float eye = max((1.0 - smoothstep(-eW, eW, eD)) * uGlyph.z,
                                    max(1.0 - smoothstep(-eW, eW, mD), (1.0 - smoothstep(-eW, eW, rD)) * uRest.y));
                    float front = smoothstep(0.3, 0.5, ph.z);
                    // Otto: blush (pink) and sweat or tears (light blue), glowing like the eyes, under them.
                    if (uFx.x + uFx.y + uFx.z > 0.002) {
                        vec3 fD = effectsSD(ph.xy);
                        float aB = (1.0 - smoothstep(-eW, eW, fD.x)) * uFx.x;
                        float aW = max((1.0 - smoothstep(-eW, eW, fD.y)) * uFx.y, (1.0 - smoothstep(-eW, eW, fD.z)) * uFx.z);
                        float hB = uGlow * exp(-max(fD.x, 0.0) * 7.0) * uFx.x * (1.0 - aB);
                        float hW = uGlow * exp(-max(min(fD.y, fD.z), 0.0) * 7.0) * max(uFx.y, uFx.z) * (1.0 - aW);
                        const vec3 BLUSH = vec3(1.0, 0.478, 0.659);
                        const vec3 DROP = vec3(0.561, 0.816, 1.0);
                        col += (BLUSH * hB + DROP * hW) * 0.35 * front;
                        col = mix(col, BLUSH, aB * front);
                        col = mix(col, DROP, aW * front);
                    }
                    float halo = uGlow * max(exp(-max(eD, 0.0) * 7.0) * uGlyph.z,
                                             max(exp(-max(mD, 0.0) * 7.0), exp(-max(rD, 0.0) * 7.0) * uRest.y)) * (1.0 - eye);
#else // Otto: the default variant, as the robot draws its own eyes
                    float eD = min(eyeSD(ph.xy), mouthSD(ph.xy)); // Otto: + mouth
                    float eW = 0.75 * pxk * t / (uScale * kq);
                    float eye = 1.0 - smoothstep(-eW, eW, eD);
                    float front = smoothstep(0.3, 0.5, ph.z);
                    float halo = uGlow * exp(-max(eD, 0.0) * 7.0) * (1.0 - eye);
#endif // Otto
                    col += uEyeCol * halo * 0.35 * front;
                    col = mix(col, uEyeCol, eye * front);
                }
                if (s == 0) edge = near < 1.5 || dot(n, -rd) < 0.3;
            } else {
                if (tf < 1e8) {
                    vec3 fs = uW2S * pf;
                    vec3 m = clamp(fs, uBoxMin, uBoxMax);
                    if (distance(fs.xz, m.xz) < 0.6) {
                        float h = 0.3 * uScale;
                        sh *= mix(0.55, 1.0, clamp(mapD(pf + vec3(0.0, h, 0.0)) / h, 0.0, 1.0));
                    }
                    col = mix(uShadowCol, bg, 1.0 - (1.0 - sh) * uShDepth);
                    // Otto: without a backdrop the floor is only its shadow, as see-through shade.
                    if (uClear > 0.5) {
                        // ...fading out with distance from the feet, so the frame's edge never cuts it.
                        float fd = length(fs.xz - vec2(uWalkX, 0.0));
                        col = uShadowCol;
                        al = (1.0 - sh) * uShDepth * (1.0 - smoothstep(1.6, 3.4, fd));
                    }
                } else if (uClear > 0.5) {
                    al = 0.0; // Otto: open sky
                }
                // A ray stopped by the floor inside a part's box never
                // reaches its closest approach; measure it where it lands.
                if (s == 0) {
                    if (tf <= span.y) rmin = min(rmin, mapD(pf) / (pxk * tf));
                    edge = rmin < 1.5;
                }
            }
            if (s == 0) {
                colC = col;
                aC = al; // Otto
                hitC = hit;
                idC = hitD.y;
            } else {
                colO = col;
                aO = al; // Otto
                haveO = true;
            }
        }
        acc += col * (uClear > 0.5 ? al : 1.0); // Otto: premultiplied when clear
        aAcc += al;
        cnt += 1.0;
    }
    if (uClear > 0.5) {
        // Otto: premultiplied colour and coverage over the page.
        float a = aAcc / cnt;
        vec3 c = acc / cnt + a * (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        fragColor = vec4(c, a);
        return;
    }
    vec3 col = acc / cnt;

    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    fragColor = vec4(col, 1.0);
}
`

/* Otto: the props variant's shader code (OTTO_PROPS): what Otto wears, as parts of the robot's field, their paints and
   the overlays. It is spliced into FRAG only when that variant is built (PROPS_PATCHES), so the default and faces
   variants compile exactly the robot's own source text, at the robot's own cost. */
const PROPS_GLSL = `/* Otto: what Otto wears. Each prop is clay in its own field (propsD), in head space (eyes and head slots, so it turns,
   tips and squashes with the head) or body space (neck slot), scaled by its slot's pop about the slot's anchor. It is
   marched on its own, after the robot (propsMarch), and never enters the robot's field (sceneD): the robot's shadows,
   occlusion and normals cost what they always did, and the props code is compiled into two places only (the march and
   propN), not into every probe. Props are lit, shaded and occluded by the robot, and cast no shadow of their own.
   Paints are material ids from 3 up (propPaint). Lenses, the helmet's glass and the halo's glow are not in the field:
   they are laid over the finished pixel (propOverlay). Ids are the indices of PROPS in otto/robot/robot.ts + 1. */
#define PM_DARK 3.0
#define PM_GOLD 4.0
#define PM_RED 5.0
#define PM_WHITE 6.0
#define PM_PINK 7.0
#define PM_PARTY 8.0
#define PM_KNIT 9.0
#define PM_TOPHAT 10.0
#define PM_LEATHER 11.0
#define PM_SCARF 12.0
#define PM_HALO 13.0
#define PM_YELLOW 14.0
#define PM_GREY 15.0
#define PM_STRAP 16.0
#define EYES_A vec3(0.0, -0.45, 1.1)
#define NECK_A vec3(0.0, 1.7, 0.8)
#define NECK_C vec3(0.0, 1.45, 0.2)
#define NECK_B vec3(1.3, 0.72, 0.9)
#define HALO_C vec3(0.0, 2.95, 0.0)
#define HALO_TILT 0.3
#define DOME_C vec3(0.0, 0.15, 0.05)
#define DOME_R 2.95
#define DOME_CUT -2.6

vec2 pU(vec2 a, float d, float m) { return d < a.x ? vec2(d, m) : a; }
mat2 pRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float ringY(vec3 p, float R, float r) { return length(vec2(length(p.xz) - R, p.y)) - r; }
// Otto: iq's capped cone about +y, half height h, radius r1 at the bottom and r2 at the top.
float coneY(vec3 p, float h, float r1, float r2) {
    vec2 q = vec2(length(p.xz), p.y);
    vec2 k1 = vec2(r2, h);
    vec2 k2 = vec2(r2 - r1, 2.0 * h);
    vec2 ca = vec2(q.x - min(q.x, (q.y < 0.0) ? r1 : r2), abs(q.y) - h);
    vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
    float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
    return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
// Otto: iq's heart, tip at the origin, about 1.1 tall (the faces variant's sdHeart, which this variant may not have).
float pHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
    vec2 a = p - vec2(0.0, 1.0), b = p - 0.5 * max(p.x + p.y, 0.0);
    return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}
// Otto: the turned-up halo's own space: its ring lies in y = 0, the front edge tipped up toward the viewer.
vec3 haloSpace(vec3 p) { vec3 v = p - HALO_C; v.yz = pRot(HALO_TILT) * v.yz; return v; }

/* Otto: the lens outline (2-D, head xy) of an eyes prop: the frames are drawn round it, the tint inside it. Both eyes
   share it, mirrored; the monocle has only the viewer's right one. 1e3 where there is none. */
float lensSD(vec2 q, int id) {
    vec2 e = vec2(abs(q.x) - 0.6, q.y + 0.45);
    if (id == 1) return length(e) - 0.5; // roundGlasses
    if (id == 2) return sdRR(e - vec2(0.02, 0.03), vec2(0.5, 0.36), 0.22); // sunglasses
    if (id == 3) return sdRR(e, vec2(0.46, 0.33), 0.1); // glasses3d
    if (id == 4) return q.x > 0.0 ? length(e) - 0.47 : 1e3; // monocle
    if (id == 5) return pHeart((e - vec2(0.0, -0.4)) / 0.74) * 0.74; // heartGlasses
    if (id == 6) { // skiGoggles: one wide lens, notched for the nose
        vec2 g = q - vec2(0.0, -0.42);
        return max(sdRR(g, vec2(1.42, 0.52), 0.42), -(length(g - vec2(0.0, -0.64)) - 0.3));
    }
    return 1e3;
}

// Otto: the eyes slot, in head space: frames over the screen, goggles and their strap, a headset.
vec2 eyesProp(vec3 p, int id) {
    vec2 r = vec2(1e5, PM_DARK);
    vec3 m = vec3(abs(p.x), p.y, p.z);
    float zf = p.z - 1.12;
    if (id <= 5) {
        float bd = sdBox(p - vec3(0.0, -0.6, 0.95), vec3(2.2, 0.95, 0.35));
        if (bd > 0.3) return vec2(bd, PM_DARK);
        float l = lensSD(p.xy, id);
        if (id == 3) { // one cardboard piece with two holes
            float card = max(sdRR(p.xy - vec2(0.0, -0.43), vec2(1.3, 0.5), 0.16), -l);
            r = pU(r, extrude(card, zf, 0.04, 0.03), PM_WHITE);
        } else {
            float w = id == 2 ? 0.09 : 0.07;
            float paint = id == 2 ? PM_DARK : id == 5 ? PM_PINK : PM_GOLD;
            r = pU(r, extrude(abs(l) - w, zf, 0.055, 0.05), paint);
            if (id != 4) r = pU(r, sdCap(p, vec3(-0.16, -0.27, 1.13), vec3(0.16, -0.27, 1.13), 0.05), paint); // bridge
            else { // the monocle's chain, hanging to the rim
                float c = sdCap(p, vec3(1.0, -0.82, 1.12), vec3(1.32, -1.32, 1.05), 0.04);
                c = min(c, sdCap(p, vec3(1.32, -1.32, 1.05), vec3(1.78, -1.42, 0.92), 0.04));
                c = min(c, sdCap(p, vec3(1.78, -1.42, 0.92), vec3(2.06, -1.15, 0.72), 0.04));
                r = pU(r, c, PM_GOLD);
            }
            if (id != 4) { // temples, back into the rim
                float x0 = id == 2 ? 1.2 : 1.1;
                r = pU(r, sdCap(m, vec3(x0, -0.36, 1.1), vec3(2.05, -0.26, 0.72), 0.055), paint);
            }
        }
        return r;
    }
    if (id == 6) { // skiGoggles
        float bd = sdBox(p - vec3(0.0, -0.42, 0.15), vec3(2.75, 0.75, 1.3));
        if (bd > 0.3) return vec2(bd, PM_DARK);
        r = pU(r, extrude(abs(lensSD(p.xy, 6)) - 0.1, zf, 0.09, 0.08), PM_WHITE);
        r = pU(r, sdCap(m, vec3(1.45, -0.42, 1.08), vec3(2.05, -0.42, 0.8), 0.12), PM_WHITE);
        // The strap: a band round the helmet, just proud of it, outside the screen's bed.
        float shell = extrude(sdEll2(p.xy, vec2(2.5, 2.3)), p.z, 0.95, 0.8) - 0.07;
        float bed = sdEll2(p.xy - vec2(0.0, -0.1), vec2(2.02, 1.8));
        r = pU(r, max(max(shell, abs(p.y + 0.42) - 0.2), 0.04 - bed), PM_STRAP);
        return r;
    }
    if (id == 7) { // headsetMic
        float bd = sdBox(p - vec3(0.0, 0.2, 0.1), vec3(3.15, 2.75, 1.3));
        if (bd > 0.3) return vec2(bd, PM_DARK);
        float band = abs(sdEll2(p.xy - vec2(0.0, 0.05), vec2(2.8, 2.62))) - 0.09;
        r = pU(r, max(extrude(band, p.z + 0.05, 0.2, 0.08), 0.25 - p.y), PM_GREY);
        vec3 e = vec3(m.x - 2.93, p.y, p.z + 0.05);
        r = pU(r, extrude(length(e.yz) - 0.56, e.x, 0.15, 0.1), PM_GREY); // ear cups over the pods
        r = pU(r, extrude(length(e.yz) - 0.3, e.x - 0.13, 0.05, 0.04), PM_RED); // a dot of colour on each
        float b = min(sdCap(p, vec3(-2.9, -0.2, 0.35), vec3(-2.05, -1.3, 0.98), 0.065),
                      sdCap(p, vec3(-2.05, -1.3, 0.98), vec3(-0.85, -1.45, 1.12), 0.065));
        r = pU(r, b, PM_GREY);
        r = pU(r, length(p - vec3(-0.68, -1.45, 1.14)) - 0.17, PM_DARK); // the mic
        return r;
    }
    return r;
}

// Otto: where a head prop pops from: the crown of the head, or the middle of what it is.
vec3 headAnchor(int id) {
    if (id == 2) return DOME_C;
    if (id == 9) return HALO_C;
    if (id == 11) return vec3(1.62, 1.5, 0.75);
    return vec3(0.0, 2.2, 0.0);
}

// Otto: the head slot, in head space: hats and the like on the crown of the head (top below y 3.55, in frame).
vec2 headProp(vec3 p, int id) {
    vec2 r = vec2(1e5, PM_DARK);
    if (id == 2) { // spaceHelmet: the collar ring (the glass is an overlay)
        float bd = sdBox(p - vec3(0.0, DOME_CUT, 0.05), vec3(1.4, 0.25, 1.4));
        if (bd > 0.3) return vec2(bd, PM_WHITE);
        return vec2(ringY(p - vec3(0.0, DOME_CUT, 0.05), 1.08, 0.15), PM_WHITE); // round the shoulders
    }
    if (id == 11) { // flower: a daisy tucked at the side of the rim, facing out and forward
        vec3 v = p - vec3(1.62, 1.5, 0.75);
        float bd = length(v) - 0.72;
        if (bd > 0.3) return vec2(bd, PM_WHITE);
        const vec3 N = vec3(0.42, 0.38, 0.823);
        vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
        vec3 B = cross(N, T);
        vec3 q = vec3(dot(v, T), dot(v, B), dot(v, N));
        float a = atan(q.y, q.x);
        float sec = 0.7853982;
        a = mod(a + 0.5 * sec, sec) - 0.5 * sec;
        vec3 pq = vec3(length(q.xy) * vec2(cos(a), sin(a)), q.z);
        r = pU(r, sdEll(pq - vec3(0.36, 0.0, 0.0), vec3(0.25, 0.12, 0.06)), PM_WHITE);
        r = pU(r, sdEll(q - vec3(0.0, 0.0, 0.04), vec3(0.19, 0.19, 0.1)), PM_YELLOW);
        return r;
    }
    float bd = sdBox(p - vec3(0.0, 2.75, 0.0), vec3(2.3, 0.85, 1.75));
    if (bd > 0.3) return vec2(bd, PM_DARK);
    if (id == 1) { // gradCap: skull cap, a board tipped toward the viewer, a tassel off its right corner
        r = pU(r, extrude(sdEll2(p.xz, vec2(1.12, 0.92)), p.y - 2.25, 0.35, 0.12), PM_DARK);
        vec3 b = p - vec3(0.0, 2.65, 0.0);
        b.yz = pRot(-0.3) * b.yz;
        vec3 bq = b;
        bq.xz = pRot(0.7853982) * bq.xz;
        r = pU(r, sdBox(bq, vec3(1.2, 0.045, 1.2)) - 0.02, PM_DARK);
        float t = min(length(b - vec3(0.0, 0.07, 0.0)) - 0.08, sdCap(b, vec3(0.0, 0.07, 0.0), vec3(1.62, 0.07, 0.0), 0.035));
        t = min(t, sdCap(p, vec3(1.66, 2.64, 0.0), vec3(1.68, 2.1, 0.08), 0.04));
        t = min(t, sdEll(p - vec3(1.68, 1.95, 0.08), vec3(0.11, 0.2, 0.11)));
        return pU(r, t, PM_GOLD);
    }
    if (id == 3) { // partyHat: a striped cone, leaning a little, with a pom
        vec3 c = p - vec3(0.12, 1.95, 0.0);
        c.xy = pRot(0.15) * c.xy;
        r = pU(r, coneY(c - vec3(0.0, 0.65, 0.0), 0.65, 0.86, 0.05) - 0.03, PM_PARTY);
        return pU(r, length(c - vec3(0.0, 1.36, 0.0)) - 0.2, PM_YELLOW);
    }
    if (id == 4) { // crown: a gold band with seven points, a ball on each, gems at the front
        float band = abs(sdEll2(p.xz, vec2(1.12, 0.9))) - 0.07;
        const float SEC = 0.8975979; // 2 pi / 7
        float a = atan(p.z, p.x) - 1.5707963;
        float f = fract(a / SEC + 0.5);
        float top = 2.42 + 0.5 * (1.0 - abs(2.0 * f - 1.0));
        float d = max(band, max(p.y - top, 1.98 - p.y)) * 0.8 - 0.015;
        r = pU(r, d, PM_GOLD);
        float ap = 1.5707963 + (floor(a / SEC + 0.5)) * SEC;
        r = pU(r, length(p - vec3(1.12 * cos(ap), 2.95, 0.9 * sin(ap))) - 0.09, PM_GOLD);
        float gem = sdEll(p - vec3(0.0, 2.2, 0.98), vec3(0.14, 0.12, 0.07));
        vec3 g2 = vec3(abs(p.x), p.y, p.z) - vec3(0.64, 2.2, 0.8);
        gem = min(gem, sdEll(g2, vec3(0.09, 0.08, 0.06)));
        return pU(r, gem, PM_RED);
    }
    if (id == 5) { // topHat: brim and a crown that flares a touch, tipped to the viewer's left
        vec3 c = p - vec3(0.0, 2.1, 0.0);
        c.xy = pRot(-0.1) * c.xy;
        float brim = extrude(sdEll2(c.xz, vec2(1.55, 1.2)), c.y, 0.045, 0.04);
        float k = 1.0 + 0.07 * c.y;
        float crown = extrude(sdEll2(c.xz / k, vec2(0.92, 0.76)) * k, c.y - 0.64, 0.62, 0.1);
        return pU(r, min(brim, crown), PM_TOPHAT);
    }
    if (id == 6) { // beanie: a knit dome, a rolled cuff and a pom
        float dome = max(sdEll(p - vec3(0.0, 2.05, 0.0), vec3(1.28, 0.92, 1.0)), 2.05 - p.y);
        r = pU(r, min(dome, extrude(sdEll2(p.xz, vec2(1.36, 1.06)), p.y - 2.16, 0.17, 0.12)), PM_KNIT);
        return pU(r, length(p - vec3(0.0, 3.05, 0.0)) - 0.32, PM_WHITE);
    }
    if (id == 7) { // chefHat: a band and a puffy top
        r = pU(r, extrude(sdEll2(p.xz, vec2(1.05, 0.85)), p.y - 2.25, 0.25, 0.08), PM_WHITE);
        float puff = length(p - vec3(0.0, 2.88, 0.0)) - 0.62;
        puff = smin(puff, length(p - vec3(-0.62, 2.78, 0.05)) - 0.5, 0.25);
        puff = smin(puff, length(p - vec3(0.62, 2.78, 0.05)) - 0.5, 0.25);
        puff = smin(puff, length(p - vec3(0.0, 2.75, -0.42)) - 0.5, 0.25);
        puff = smin(puff, length(p - vec3(0.0, 2.72, 0.42)) - 0.45, 0.25);
        return pU(r, puff, PM_WHITE);
    }
    if (id == 8) { // cowboyHat: a wide brim curling up at the sides, a creased crown
        float xx = p.x / 2.2, zz = p.z / 1.55;
        float brim = extrude(sdEll2(p.xz, vec2(2.2, 1.55)), p.y - (2.05 + 0.38 * xx * xx * xx * xx - 0.06 * zz), 0.05, 0.04) * 0.8;
        float crown = extrude(sdEll2(p.xz, vec2(1.0, 0.82)), p.y - 2.55, 0.48, 0.25);
        crown = smax(crown, -sdEll(p - vec3(0.0, 3.12, 0.0), vec3(0.3, 0.22, 0.7)), 0.1);
        return pU(r, min(brim, crown), PM_LEATHER);
    }
    if (id == 9) { // halo: a glowing ring floating above, turned up toward the viewer
        return pU(r, ringY(haloSpace(p), 1.0, 0.1), PM_HALO);
    }
    if (id == 10) { // antennaBobble: a base, a spring and a ball
        r = pU(r, sdEll(p - vec3(0.0, 2.25, 0.0), vec3(0.3, 0.14, 0.3)), PM_GREY);
        vec3 s = p - vec3(0.0, 2.32, 0.0);
        float turn = atan(s.z, s.x) / 6.2831853;
        float k = (fract(s.y / 0.17 - turn + 0.5) - 0.5) * 0.17;
        float coil = max(length(vec2(length(s.xz) - 0.13, k)) - 0.055, abs(s.y - 0.34) - 0.34) * 0.7;
        r = pU(r, coil, PM_GREY);
        return pU(r, length(p - vec3(0.0, 3.13, 0.0)) - 0.3, PM_RED);
    }
    return r;
}

// Otto: the eyes and head slots, popped, in head space.
vec2 propsHead(vec3 p) {
    vec2 r = vec2(1e5, PM_DARK);
    if (uProp.x > 0.5 && uPop.x > 0.01) {
        vec2 e = eyesProp((p - EYES_A) / uPop.x + EYES_A, int(uProp.x + 0.5));
        r = pU(r, e.x * uPop.x, e.y);
    }
    if (uProp.y > 0.5 && uPop.y > 0.01) {
        int id = int(uProp.y + 0.5);
        vec3 a = headAnchor(id);
        vec2 h = headProp((p - a) / uPop.y + a, id);
        r = pU(r, h.x * uPop.y, h.y);
    }
    return r;
}

// Otto: the neck slot, in body space (origin between the feet), popped.
vec2 neckProp(vec3 p) {
    if (uProp.z < 0.5 || uPop.z < 0.01) return vec2(1e5, PM_RED);
    int id = int(uProp.z + 0.5);
    vec3 q = (p - NECK_A) / uPop.z + NECK_A;
    vec2 r = vec2(1e5, PM_RED);
    if (id == 1) { // bowTie: two wings fanning out from a knot, under the chin
        vec3 c = q - vec3(0.0, 1.58, 0.84);
        vec3 w = vec3(abs(c.x), c.y, c.z);
        float fan = 0.55 + 0.45 * smoothstep(0.0, 0.54, w.x);
        float wing = sdEll(vec3(w.x - 0.32, w.y / fan, w.z), vec3(0.34, 0.32, 0.09)) * 0.55;
        r = pU(r, smin(wing, sdEll(c, vec3(0.14, 0.16, 0.11)), 0.05), PM_RED);
    }
    if (id == 2) { // scarf: a chunky wrap round the neck and a tail down the front
        float wrap = length(vec2(sdEll2(q.xz, vec2(1.0, 0.78)), q.y - 1.85)) - 0.21;
        vec3 t = q - vec3(-0.42, 1.28, 0.9);
        t.xy = pRot(0.12) * t.xy;
        r = pU(r, smin(wrap, sdRBox(t, vec3(0.2, 0.48, 0.06), 0.05), 0.08), PM_SCARF);
    }
    return vec2(r.x * uPop.z, r.y);
}

// Otto: a prop's paint (linear albedo, as the clay), its gloss and how much it glows. ph: head space, pb: body space.
vec3 propPaint(float id, vec3 ph, vec3 pb, out float spec, out float emit) {
    spec = 0.2;
    emit = 0.0;
    if (id < 3.5) { spec = 1.0; return vec3(0.03, 0.03, 0.045); }
    if (id < 4.5) { spec = 1.2; return vec3(1.0, 0.58, 0.12); }
    if (id < 5.5) { spec = 0.5; return vec3(0.9, 0.06, 0.08); }
    if (id < 6.5) { spec = 0.15; return vec3(1.3, 1.28, 1.22); }
    if (id < 7.5) { spec = 0.6; return vec3(1.0, 0.22, 0.55); }
    if (id < 8.5) { // party stripes
        float s = smoothstep(0.42, 0.5, abs(fract((ph.y - ph.x * 0.35) * 2.6) - 0.5) + 0.25);
        return mix(vec3(1.0, 0.22, 0.5), vec3(0.08, 0.68, 0.8), s);
    }
    if (id < 9.5) { // knit: ribs round the head
        float rib = 0.78 + 0.22 * abs(sin(atan(ph.z, ph.x) * 16.0));
        return vec3(0.85, 0.16, 0.12) * rib;
    }
    if (id < 10.5) { // top hat: black, a red band at the brim
        float y = ph.y - 2.1 - 0.1 * ph.x;
        spec = 0.6;
        return mix(vec3(0.035, 0.035, 0.05), vec3(0.8, 0.07, 0.1), smoothstep(0.09, 0.12, y) * (1.0 - smoothstep(0.3, 0.33, y)));
    }
    if (id < 11.5) { // leather, a darker band round the crown
        float y = ph.y - 2.17;
        return mix(vec3(0.5, 0.25, 0.09), vec3(0.16, 0.07, 0.03), smoothstep(0.02, 0.05, y) * (1.0 - smoothstep(0.17, 0.2, y)));
    }
    if (id < 12.5) { // scarf: teal with cream stripes (round the wrap, across the tail)
        float u = pb.y > 1.62 ? atan(pb.z, pb.x) * 1.2732 : pb.y * 3.2;
        float s = smoothstep(0.38, 0.46, abs(fract(u) - 0.5));
        return mix(vec3(0.05, 0.55, 0.6), vec3(1.0, 0.92, 0.75), s);
    }
    if (id < 13.5) { emit = 0.7; return vec3(1.0, 0.85, 0.4); }
    if (id < 14.5) return vec3(1.0, 0.75, 0.08);
    if (id < 15.5) { spec = 0.7; return vec3(0.16, 0.17, 0.2); }
    // goggle strap: orange with a teal stripe along it
    return mix(vec3(1.0, 0.36, 0.05), vec3(0.05, 0.6, 0.65), 1.0 - smoothstep(0.05, 0.08, abs(ph.y + 0.42)));
}

/* Otto: what is laid over the finished pixel: the lenses' tint and glint (eyes slot), the helmet's glass and the
   halo's glow (head slot). o, d: the pixel's ray in head space, tHit where it met anything (1e9 if nothing), fp the
   head units per pixel per unit of t. The pixel becomes col * mul + add; cover is the coverage it adds when clear. */
void propOverlay(vec3 o, vec3 d, float tHit, float fp, inout vec3 mul, inout vec3 add, inout float cover) {
    int ide = int(uProp.x + 0.5);
    if (ide >= 1 && ide <= 6 && uPop.x > 0.01 && abs(d.z) > 1e-6) {
        float tl = (EYES_A.z - o.z) / d.z;
        if (tl > 0.0 && tl < tHit) {
            vec2 q = ((o + d * tl).xy - EYES_A.xy) / uPop.x + EYES_A.xy;
            float w = fp * tl / uPop.x;
            float inL = 1.0 - smoothstep(-w, w, lensSD(q, ide));
            if (inL > 0.0) {
                vec2 e = vec2(q.x - (q.x < 0.0 ? -0.6 : 0.6), q.y + 0.45);
                if (ide == 6) e = q - vec2(-0.75, -0.42);
                float glint = 1.0 - smoothstep(0.03, 0.03 + w, abs(dot(e, vec2(0.6, 0.8)) - 0.22));
                glint *= 1.0 - smoothstep(0.0, 0.25, abs(dot(e, vec2(-0.8, 0.6)) + 0.05));
                vec3 m = vec3(0.9), a = vec3(0.05, 0.06, 0.08) + 0.2 * glint;
                if (ide == 2) {
                    m = vec3(0.4);
                    a = mix(vec3(0.03, 0.03, 0.07), vec3(0.3, 0.22, 0.4), smoothstep(-0.85, -0.05, q.y)) * 0.7 + 0.5 * glint;
                } else if (ide == 3) {
                    m = q.x < 0.0 ? vec3(1.0, 0.2, 0.2) : vec3(0.2, 0.85, 1.0);
                    a = (q.x < 0.0 ? vec3(0.22, 0.0, 0.02) : vec3(0.0, 0.14, 0.2)) + 0.15 * glint;
                } else if (ide == 5) {
                    m = vec3(1.0, 0.5, 0.72);
                    a = vec3(0.32, 0.04, 0.16) + 0.25 * glint;
                } else if (ide == 6) {
                    m = vec3(0.42);
                    a = mix(vec3(0.55, 0.12, 0.6), vec3(1.0, 0.5, 0.05), smoothstep(-0.95, 0.1, q.y)) * 0.5 + 0.45 * glint;
                }
                vec3 mL = mix(vec3(1.0), m, inL);
                mul *= mL;
                add = add * mL + a * inL;
            }
        }
    }
    int idh = int(uProp.y + 0.5);
    if (idh == 2 && uPop.y > 0.01) { // the helmet's glass: a tint, a bright rim and a highlight
        float R = DOME_R * uPop.y;
        vec3 oc = o - DOME_C;
        float a2 = dot(d, d), b = dot(oc, d), c = dot(oc, oc) - R * R;
        float disc = b * b - a2 * c;
        float tc = -b / a2;
        float miss = sqrt(max(dot(oc, oc) - b * b / a2, 0.0)); // closest approach to the dome's centre
        float edge = clamp((R - miss) / max(fp * max(tc, 0.0), 1e-4) * 0.5 + 0.5, 0.0, 1.0);
        float t0 = disc > 0.0 ? (-b - sqrt(disc)) / a2 : tc;
        vec3 P = o + d * t0;
        float cut = smoothstep(DOME_CUT * uPop.y - 0.05, DOME_CUT * uPop.y + 0.05, P.y - DOME_C.y * (1.0 - uPop.y));
        float k = edge * cut * (t0 > 0.0 && t0 < tHit ? 1.0 : 0.0);
        if (k > 0.0) {
            vec3 n = normalize(P - DOME_C);
            vec3 vd = normalize(d);
            float fres = pow(1.0 - clamp(abs(dot(n, vd)), 0.0, 1.0), 2.5);
            float hl = pow(max(dot(reflect(vd, n), normalize(vec3(-0.45, 0.65, 0.6))), 0.0), 40.0);
            float hl2 = pow(max(dot(reflect(vd, n), normalize(vec3(0.6, 0.25, 0.75))), 0.0), 90.0);
            vec3 mD = mix(vec3(1.0), vec3(0.9, 0.95, 1.0), k);
            mul *= mD;
            add = add * mD + (vec3(0.55, 0.78, 1.0) * (fres * 0.55 + 0.04) + vec3(1.0) * (hl * 0.9 + hl2 * 0.6)) * k;
            cover = max(cover, (fres * 0.6 + 0.1 + hl) * k);
        }
    }
    if (idh == 9 && uPop.y > 0.01) { // the halo's glow, round the ring, where nothing is in front of it
        vec3 lo = haloSpace((o - HALO_C) / uPop.y + HALO_C), ld = d / uPop.y;
        ld.yz = pRot(HALO_TILT) * ld.yz;
        float tp = abs(ld.y) > 1e-6 ? -lo.y / ld.y : -1.0;
        if (tp > 0.0 && tp < tHit) {
            vec3 Q = lo + ld * tp;
            float g = exp(-max(abs(length(Q.xz) - 1.0) - 0.1, 0.0) * 6.0) * 0.45 * min(uPop.y, 1.0);
            add += vec3(1.0, 0.86, 0.45) * g;
            cover = max(cover, g);
        }
    }
}
`

/* Otto: the props' own field, normal and march, after the robot's (they need its toBody and toHead). */
const PROPS_MARCH_GLSL = `// Otto: every prop worn, at a world point: distance (world units) and paint.
vec2 propsD(vec3 p) {
    float kq = min(uSq.x, uSq.y);
    vec3 pr = toBody(uW2S * p);
    vec2 r = propsHead(toHead(pr));
    vec2 n = neckProp(pr);
    if (n.x < r.x) r = n;
    return vec2(r.x * kq * uScale, r.y);
}

// Otto: the props' normal from four probes in a loop (iq's tetrahedron), so the field is compiled once here, not four
// times; the bound reads a uniform so the compiler cannot unroll it.
vec3 propN(vec3 p, float e) {
    vec3 n = vec3(0.0);
    for (int i = min(uSamples, 0); i < 4; i++) {
        vec3 k = 2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0;
        n += k * propsD(p + k * e).x;
    }
    return normalize(n);
}

/* Otto: sphere-traces the props from t0 to t1 (no further than the robot's own hit). Returns the hit's t, or -1 for
   none; hd gets the hit's distance and paint, rmin the ray's closest approach in pixels (for the edge test). */
float propsMarch(vec3 ro, vec3 rd, float t0, float t1, float pxk, float hitAt, int steps, out vec2 hd, out float rmin) {
    float t = t0;
    rmin = 1e9;
    hd = vec2(0.0, PM_DARK);
    for (int i = 0; i < 80; i++) {
        if (i >= steps) break;
        vec2 dd = propsD(ro + rd * t);
        float fp = pxk * t;
        if (dd.x < hitAt * fp) { hd = dd; return t; }
        rmin = min(rmin, dd.x / fp);
        t += dd.x;
        if (t > t1) break;
    }
    return -1.0;
}
`

/** Otto: where the props code goes into FRAG: each anchor occurs once in it, and is replaced by its text. */
export const PROPS_PATCHES: readonly (readonly [string, string])[] = [
    [`uniform vec4 uFx;
`, `uniform vec4 uFx;
// Otto: what he wears -- the prop id per slot (eyes, head, neck; PROPS in otto/robot/robot.ts, 0 = none), how much of
// each shows (0..~1.1, popping), and a box in head space round the eyes and head props worn (centre, half size).
uniform vec3 uProp;
uniform vec3 uPop;
uniform vec3 uPropC;
uniform vec3 uPropB;
`],
    [`/* head space: origin at the helmet's centre`, `${PROPS_GLSL}
/* head space: origin at the helmet's centre`],
    [`float mapD(vec3 p) { return sceneD(uW2S * p, true).x * uScale; }
`, `float mapD(vec3 p) { return sceneD(uW2S * p, true).x * uScale; }
${PROPS_MARCH_GLSL}`],
    [`    float idC = 0.0, tWarm = 0.0;
`, `    float idC = 0.0, tWarm = 0.0;
    // Otto: the centre ray in head space and where it met the robot or a prop, for the overlays.
    vec3 dhC = vec3(0.0, 0.0, -1.0);
    float tC = 1e9;
`],
    [`            if (s == 0 && hit && rmin >= 1.5) tWarm = t;
        }
`, `            if (s == 0 && hit && rmin >= 1.5) tWarm = t;
        }
        // Otto: what he wears, marched in its own boxes up to the robot's hit; a prop hit nearer is the sample's. A ray
        // that only brushes past a prop counts as an edge, so prop outlines are supersampled like the robot's.
        bool propHit = false;
        if (uProp.x + uProp.y + uProp.z > 0.5) {
            vec2 ps = vec2(1e9, -1e9);
            if (uProp.x + uProp.y > 0.5) ps = spanWith(ps, slab(ohd, uHead * db, uPropC, uPropB + 0.02));
            if (uProp.z > 0.5) ps = spanWith(ps, slab(ob, db, NECK_C, NECK_B + 0.02));
            float pEnd = min(ps.y, hit ? t : tf);
            if (pEnd > max(ps.x, 0.0)) {
                vec2 pd;
                float prm;
                float tp = propsMarch(ro, rd, max(ps.x, 0.0), pEnd, pxk, hitAt, s == 0 ? 80 : 40, pd, prm);
                if (tp > 0.0) { hit = true; propHit = true; t = tp; hitD = pd; }
                else { near = min(near, prm); rmin = min(rmin, prm); }
            }
        }
        if (s == 0) { dhC = uHead * db; tC = hit ? t : 1e9; }
`],
    [`                n = calcN(p, hitD.x, max(pxk * t * 0.5, 0.0015 * uScale));
`, `                n = propHit ? propN(p, max(pxk * t * 0.5, 0.0015 * uScale)) : calcN(p, hitD.x, max(pxk * t * 0.5, 0.0015 * uScale)); // Otto
`],
    [`                vec3 alb = id > 1.5 ? uVisor : uClay;
`, `                // Otto: a prop's own paint, gloss and glow.
                float pSpec = 0.0, pEmit = 0.0;
                vec3 alb = uClay;
                if (id > 2.5) { vec3 pb = toBody(uW2S * p); alb = propPaint(id, toHead(pb), pb, pSpec, pEmit); }
                else if (id > 1.5) alb = uVisor;
`],
    [`                col = pow(max(alb * lit, 0.0), vec3(1.0 / 2.2));
`, `                col = pow(max(alb * lit, 0.0), vec3(1.0 / 2.2));
                // Otto: a prop's gloss (the sun's glint, a soft one from above, a rim) and glow.
                if (id > 2.5) {
                    vec3 rf = reflect(rd, n);
                    col += pSpec * (pow(max(dot(rf, uSun), 0.0), 36.0) * sh * 0.7
                                  + pow(max(dot(rf, vec3(-0.29, 0.91, 0.29)), 0.0), 18.0) * 0.22
                                  + 0.08 * pow(1.0 - max(dot(n, -rd), 0.0), 4.0));
                    col = mix(col, vec3(1.0, 0.94, 0.62), pEmit);
                }
`],
    [`    if (uClear > 0.5) {
        // Otto: premultiplied colour and coverage over the page.
        float a = aAcc / cnt;
        vec3 c = acc / cnt + a * (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        fragColor = vec4(c, a);
        return;
    }
    vec3 col = acc / cnt;
`, `    // Otto: lenses, the helmet's glass and the halo's glow, over the pixel.
    vec3 oMul = vec3(1.0), oAdd = vec3(0.0);
    float oCov = 0.0;
    if (uProp.x + uProp.y > 0.5) propOverlay(ohd, dhC, tC, 0.75 * pxk / (uScale * kq), oMul, oAdd, oCov);
    if (uClear > 0.5) {
        // Otto: premultiplied colour and coverage over the page.
        float a = aAcc / cnt;
        vec3 c = (acc / cnt) * oMul + oAdd;
        a += oCov * (1.0 - a);
        c += a * (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        fragColor = vec4(c, a);
        return;
    }
    vec3 col = (acc / cnt) * oMul + oAdd;
`],
]

/**
 * Otto: the fragment shader with or without the glyph, resting-mouth and effect code (OTTO_FACES), and with the props
 * code (PROPS_PATCHES) spliced in or not. Without props it is the robot's own source, byte for byte.
 */
export function fragSource(faces: boolean, props = false): string {
    let src = FRAG.replace("#version 300 es\n", `#version 300 es\n#define OTTO_FACES ${faces ? 1 : 0}\n`)
    if (props) for (const [anchor, text] of PROPS_PATCHES) src = src.replace(anchor, () => text)
    return src
}

/** Otto: the uniforms the robot sets every draw. */
const UNIFORMS = [
    "uRes", "uS", "uOff", "uRoll", "uD", "uW2S", "uScale", "uHop", "uSq",
    "uBody", "uHead", "uEye", "uBoxMin", "uBoxMax", "uSun", "uSunCol", "uSky",
    "uSkyUp", "uSkySide", "uSkyAway", "uSoft", "uAO", "uBgTop", "uBgBot", "uCurve", "uShadowCol", "uShDepth", "uClay",
    "uVisor", "uEyeCol", "uGlow", "uSamples", "uWalkX", "uFeet", "uArms", "uArmExt", "uBodyBox",
    "uMouth", "uMouthOn", "uClear", "uEyeShape",
    "uGlyph", "uRest", "uFx", // eye glyphs, resting mouth, screen effects
    "uProp", "uPop", "uPropC", "uPropB", // Otto: what he wears (props variant only)
]

/** Otto: a linked program and its uniform locations. */
interface ClayProgram {
    prog: WebGLProgram
    uni: Record<string, WebGLUniformLocation | null>
}

/** Otto: compiles and links one variant of the robot's shader (null if the driver refuses it). */
function buildProgram(gl: WebGL2RenderingContext, faces: boolean, props = false): ClayProgram | null {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT)
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragSource(faces, props))
    if (!vs || !fs) {
        if (vs) gl.deleteShader(vs)
        if (fs) gl.deleteShader(fs)
        return null
    }
    const prog = gl.createProgram()
    if (!prog) return null
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.bindAttribLocation(prog, 0, "aPos")
    gl.linkProgram(prog)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog)
        return null
    }
    const uni: Record<string, WebGLUniformLocation | null> = {}
    for (const n of UNIFORMS) uni[n] = gl.getUniformLocation(prog, n)
    return { prog, uni }
}

/** Otto: whether the host's face needs the faces variant (any glyph, resting mouth or effect, or a fade still running, so a plain face's pills fade with the glyph change). */
function wantsFaces(ctl: ClayControl | null | undefined): boolean {
    return !!ctl && (ctl.glyphL > 0 || ctl.glyphR > 0 || ctl.mouthShape > 0 || ctl.blush > 0 || ctl.sweat > 0 || ctl.tear > 0 || ctl.glyphFade < 1 || (ctl.mouthFade ?? 1) < 1)
}

/** Otto: whether the host has him wearing anything (a prop id in any slot; a slot popping out still has its id). */
function wantsProps(ctl: ClayControl | null | undefined): boolean {
    return !!ctl && (ctl.propEyes > 0 || ctl.propHead > 0 || ctl.propNeck > 0)
}

/**
 * Otto: a box in head space (centre, half size) round each eyes and head prop the shader draws, by id (index 0 is
 * "none"), roomy enough for its pop's overshoot. The helmet's glass and the halo's glow are overlays, not in it.
 */
const EYES_BOXES: readonly (readonly [number, number, number, number, number, number])[] = [
    [0, 0, 0, 0, 0, 0],
    [0, -0.6, 0.95, 2.2, 0.95, 0.38], [0, -0.6, 0.95, 2.2, 0.95, 0.38], [0, -0.6, 0.95, 2.2, 0.95, 0.38], // round, sun, 3d
    [0.9, -0.85, 0.95, 1.4, 0.9, 0.38], [0, -0.6, 0.95, 2.2, 0.95, 0.38], // monocle, hearts
    [0, -0.42, 0.6, 2.75, 0.75, 0.78], [0, 0.2, 0.1, 3.15, 2.75, 1.3], // goggles and strap, headset
]
const HEAD_BOXES: readonly (readonly [number, number, number, number, number, number])[] = [
    [0, 0, 0, 0, 0, 0],
    [0.05, 2.45, 0, 1.9, 0.85, 1.85], [0, -2.6, 0.05, 1.35, 0.25, 1.35], [0.25, 2.75, 0, 1.05, 0.9, 1.0], // cap, helmet, party
    [0, 2.5, 0, 1.3, 0.65, 1.1], [0, 2.72, 0, 1.7, 0.8, 1.35], [0, 2.55, 0, 1.55, 0.95, 1.25], // crown, top hat, beanie
    [0, 2.75, 0, 1.3, 0.85, 1.1], [0, 2.55, 0, 2.35, 0.65, 1.7], [0, 2.95, 0, 1.2, 0.55, 1.2], // chef, cowboy, halo
    [0, 2.85, 0, 0.45, 0.7, 0.45], [1.62, 1.5, 0.75, 0.8, 0.8, 0.8], // bobble, flower
]
/** Otto: the box round the eyes and head props worn (a far, empty one when neither slot has anything). */
function propBox(eyes: number, head: number, c: number[], b: number[]) {
    const e = EYES_BOXES[eyes] ?? EYES_BOXES[0], h = HEAD_BOXES[head] ?? HEAD_BOXES[0]
    const haveE = e[3] > 0, haveH = h[3] > 0
    if (!haveE && !haveH) { c[0] = 0; c[1] = 100; c[2] = 0; b[0] = b[1] = b[2] = 0; return }
    for (let i = 0; i < 3; i++) {
        const lo = Math.min(haveE ? e[i] - e[i + 3] : Infinity, haveH ? h[i] - h[i + 3] : Infinity)
        const hi = Math.max(haveE ? e[i] + e[i + 3] : -Infinity, haveH ? h[i] + h[i + 3] : -Infinity)
        c[i] = (lo + hi) / 2
        b[i] = (hi - lo) / 2
    }
}

/**
 * Otto: which shader variant draws this frame: 0 the robot's own, 1 faces, 2 faces and props. Props always come with
 * the faces code, so wearing something costs one extra compile however the face changes while it is worn.
 */
export function shaderVariant(ctl: ClayControl | null | undefined): 0 | 1 | 2 {
    return wantsProps(ctl) ? 2 : wantsFaces(ctl) ? 1 : 0
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type)
    if (!sh) return null
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
    }
    return sh
}

/* --------------------------------------------------------------- maths */

// Row-major 3x3 rotations written into a caller's buffer (no per-frame
// allocation). Uploading a row-major array to a GLSL mat3 hands the
// shader its transpose -- for a rotation, the inverse.
type M3 = Float32Array
function rotX(a: number, o: M3): M3 {
    const c = Math.cos(a), s = Math.sin(a)
    o[0] = 1; o[1] = 0; o[2] = 0
    o[3] = 0; o[4] = c; o[5] = -s
    o[6] = 0; o[7] = s; o[8] = c
    return o
}
function rotY(a: number, o: M3): M3 {
    const c = Math.cos(a), s = Math.sin(a)
    o[0] = c; o[1] = 0; o[2] = s
    o[3] = 0; o[4] = 1; o[5] = 0
    o[6] = -s; o[7] = 0; o[8] = c
    return o
}
function rotZ(a: number, o: M3): M3 {
    const c = Math.cos(a), s = Math.sin(a)
    o[0] = c; o[1] = -s; o[2] = 0
    o[3] = s; o[4] = c; o[5] = 0
    o[6] = 0; o[7] = 0; o[8] = 1
    return o
}
function mul3(a: M3, b: M3, out: M3) {
    for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++)
            out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
}

/** Critically damped spring, settling in about `T` seconds. */
interface Spring {
    x: number
    v: number
}
function stepSpring(s: Spring, target: number, T: number, dt: number) {
    const w = 5.8 / Math.max(T, 0.02)
    let left = dt
    while (left > 0) {
        const h = Math.min(left, 0.004)
        const a = w * w * (target - s.x) - 2 * w * s.v
        s.v += a * h
        s.x += s.v * h
        left -= h
    }
}
const springBusy = (s: Spring, target: number) =>
    Math.abs(s.x - target) > 1e-4 || Math.abs(s.v) > 1e-3

// Seeded so the idle behaviour is the same on every load (and on the
// server and client alike -- nothing random touches the first render).
function makeRandom(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** Squash (+) / stretch (-) and lift through a hop, `h` seconds in. */
function hopPose(h: number, height: number): { lift: number; squash: number; done: boolean } {
    if (h < HOP_CROUCH) {
        return { lift: 0, squash: 0.13 * Math.sin((Math.PI / 2) * (h / HOP_CROUCH)), done: false }
    }
    const a = h - HOP_CROUCH
    if (a < HOP_AIR) {
        const u = a / HOP_AIR
        return { lift: 4 * height * u * (1 - u), squash: -0.09 * (1 - 2 * u) * (1 - 2 * u) + 0.13 * Math.max(0, 1 - a / 0.06), done: false }
    }
    return landPose(a - HOP_AIR)
}
function landPose(l: number): { lift: number; squash: number; done: boolean } {
    if (l > LAND_S) return { lift: 0, squash: 0, done: true }
    const env = Math.exp(-l * 7) * (1 - l / LAND_S)
    return { lift: 0, squash: 0.16 * env * Math.cos(l * 19), done: false }
}

/* ----------------------------------------------------------- component */

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 * @framerIntrinsicWidth 1200
 * @framerIntrinsicHeight 900
 */
export default function ClayRobot({
    background = {"top":"#909EA9","bottom":"#CCD0D3","shadow":"#2E4D6A","shadowDepth":24},
    colors = {"clay":"#B5A1FF","eyes":"#FFFFFF","visor":"#22225E"},
    scale = DEFAULTS.scale,
    placement = {"x":0,"y":0,"tilt":0,"angle":0},
    animate = DEFAULTS.animate,
    delay = DEFAULTS.delay,
    response = {"hop":6,"track":"page","headTurn":7,"eyeTravel":6,"followSpeed":6},
    walk = DEFAULTS.walk,
    walkSpeed = DEFAULTS.walkSpeed,
    wave = DEFAULTS.wave,
    glance = DEFAULTS.glance,
    blink = DEFAULTS.blink,
    advanced = {"eyeGlow":0.6,"sunAngle":90,"occlusion":1,"skyStrength":1,"sunStrength":1,"sunElevation":25,"gradientCurve":1.3,"cameraDistance":30,"shadowSoftness":6},
    style,
    control,
    transparent = false,
    onFrame,
}: ClayRobotProps) {
    const bgc = { ...DEFAULT_BACKGROUND, ...background }
    const col = { ...DEFAULT_COLORS, ...colors }
    const place = { ...DEFAULT_PLACEMENT, ...placement }
    const resp = { ...DEFAULT_RESPONSE, ...response }
    const adv = { ...DEFAULT_ADVANCED, ...advanced }

    const hostRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const [failed, setFailed] = useState(false)

    // Live mirror read by the loop, so a control drag never rebuilds GL.
    const live = { bgc, col, place, resp, adv, scale, animate, delay, walk, walkSpeed, wave, glance, blink, transparent, onFrame }
    const propsRef = useRef(live)
    propsRef.current = live
    // Otto: read every frame, outside `live` so it never rebuilds GL.
    const controlRef = useRef(control)
    controlRef.current = control
    const wakeRef = useRef<() => void>(() => {})
    const propKey = JSON.stringify(live)
    useEffect(() => {
        wakeRef.current()
    }, [propKey, onFrame]) // Otto: wake once when a local presentation capture is enabled or disabled

    useEffect(() => {
        const host = hostRef.current
        const canvas = canvasRef.current
        if (!host || !canvas) return

        let disposed = false
        let raf = 0
        let gl: WebGL2RenderingContext | null = null
        let program: WebGLProgram | null = null
        // Otto: the default (pill-eyed) program, and the faces and faces+props variants: null until first needed, false
        // if the driver refused it.
        let basePack: ClayProgram | null = null
        let facesPack: ClayProgram | null | false = null
        let propsPack: ClayProgram | null | false = null
        let buffer: WebGLBuffer | null = null
        let vao: WebGLVertexArrayObject | null = null
        let uni: Record<string, WebGLUniformLocation | null> = {} // Otto: the current program's
        let timerExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null
        const queries: { q: WebGLQuery; level: number }[] = []

        // Layout size (CSS px) and on-screen scale.
        let layoutW = 1
        let layoutH = 1
        let shown = 1
        let needResize = true

        let onScreen = true
        let pageVisible = true
        let reduceMotion = false

        // Pointer, as recorded by the handlers; turned into a target once
        // per frame.
        let ptrX = 0
        let ptrY = 0
        let ptrNew = false
        let ptrInFrame = false
        let ptrInPage = false
        let ptrSeen = false
        let touchUntil = 0
        let scrolled = false
        let ptrU = 0.5
        let ptrV = 0.5

        // Motion state.
        const yaw: Spring = { x: 0, v: 0 }
        const pitch: Spring = { x: 0, v: 0 }
        const bodyYaw: Spring = { x: 0, v: 0 }
        const eyeX: Spring = { x: 0, v: 0 }
        const eyeY: Spring = { x: 0, v: 0 }
        let tYaw = 0, tPitch = 0, tEyeX = 0, tEyeY = 0
        let clock = 0
        let hopAt = -1
        let joyAt = -1
        let blinkAt = -1
        let nextBlink = 2.2
        let nextGlance = 1.6
        let glanceYaw = 0
        let glancePitch = 0
        let dropAt = -1
        let dropDone = false
        // Walk: position along the floor (scene units), speed, goal, gait
        // phase and how much of the gait is showing.
        let walkX = 0
        let walkV = 0
        let walkGoal = 0
        let gait = 0
        let walkAmt = 0
        let ptrFloorX = 0
        let lastActive = -1e9
        let wasActive = false
        // Wave: when it started and which arm (+1 = screen right).
        let waveAt = -1
        let waveSide = 1
        let greet = false
        const rand = makeRandom(0x5eed)

        // Pacing (whole vsyncs) and the quality ladder.
        const gaps = new Float64Array(15)
        const sortBuf = new Float64Array(15)
        let gapN = 0
        let lastTick = 0
        let lastDraw = 0
        let every = 1
        let ticksSince = 0
        let dirty = true
        let wasBusy = false
        let level = 0
        let slowFor = 0
        let goodFor = 0
        let climbedAt = -1
        const banUntil = [0, 0, 0, 0]
        let lateEma = 1
        let gpuEma = 0
        let drawn = 0
        let rectCheck = 0

        const mHead = new Float32Array(9)
        const boxC = [0, 0, 0], boxB = [0, 0, 0] // Otto: the props' box
        const mBody = new Float32Array(9)
        const mW2S = new Float32Array(9)
        const tmp = new Float32Array(9)
        const tA = new Float32Array(9)
        const tB = new Float32Array(9)

        function init(): boolean {
            const ctx = canvas!.getContext("webgl2", {
                alpha: propsRef.current.transparent, // Otto: a see-through canvas without a backdrop
                antialias: false,
                depth: false,
                stencil: false,
                powerPreference: "low-power",
                preserveDrawingBuffer: false,
            }) as WebGL2RenderingContext | null
            if (!ctx) return false
            gl = ctx
            // Otto: only the default variant at mount; the faces variant is built when a face first needs it.
            const pack = buildProgram(gl, false)
            if (!pack) return false
            basePack = pack
            facesPack = null
            propsPack = null // Otto
            program = pack.prog
            uni = pack.uni
            gl.useProgram(program)
            vao = gl.createVertexArray()
            gl.bindVertexArray(vao)
            buffer = gl.createBuffer()
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
            gl.enableVertexAttribArray(0)
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
            timerExt = gl.getExtension("EXT_disjoint_timer_query_webgl2") as typeof timerExt
            queries.length = 0
            needResize = true
            dirty = true
            return true
        }

        /** Applied right before a draw, so a wiped buffer is never shown. */
        function applySize() {
            if (!gl) return
            const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP)
            let k = dpr * Math.min(Math.max(shown, 1), 2)
            const area = layoutW * layoutH * k * k
            if (area > PIXEL_BUDGET) k *= Math.sqrt(PIXEL_BUDGET / area)
            // The ladder scales what the budget allows, so every step bites.
            k *= LEVELS[level]
            const w = Math.max(1, Math.round(layoutW * k))
            const h = Math.max(1, Math.round(layoutH * k))
            if (canvas!.width !== w || canvas!.height !== h) {
                canvas!.width = w
                canvas!.height = h
            }
            gl.viewport(0, 0, w, h)
            needResize = false
        }

        function measureShown() {
            const r = host!.getBoundingClientRect()
            if (layoutW > 0 && r.width > 0) {
                const s = r.width / layoutW
                if (Math.abs(s - shown) / shown > 0.05) {
                    shown = s
                    needResize = true
                    dirty = true
                }
            }
            return r
        }

        /** Pointer → head and eye targets, through the same camera as the shader. */
        function aimAt(u: number, v: number) {
            const p = propsRef.current
            const W = layoutW, H = layoutH
            const S = Math.min(H, W / REF_ASPECT)
            const ang = (p.place.angle * Math.PI) / 180
            const fx = u * W - W / 2 - (p.place.x / 100) * W
            const fy = H / 2 - v * H + (p.place.y / 100) * H
            let qx = (fx / S) * FRAME_UNITS
            let qy = (fy / S) * FRAME_UNITS - ROLL_CY
            const c = Math.cos(ang), s = Math.sin(ang)
            const rx = c * qx - s * qy
            const ry = s * qx + c * qy + ROLL_CY
            qx = rx
            qy = ry
            // At the robot's depth the ray is still at q: that is where on
            // the floor the cursor is, for the walk.
            ptrFloorX = qx / (p.scale / 100)
            const D = p.adv.cameraDistance
            const len = Math.hypot(qx, qy, D)
            const dx = qx / len, dy = qy / len, dz = -D / len
            const tt = (LOOK_Z - D) / dz
            let Tx = dx * tt, Ty = CAM_Y + dy * tt, Tz = D + dz * tt
            // world -> scene: undo scale, then tilt
            const k = p.scale / 100
            Tx /= k; Ty /= k; Tz /= k
            const tl = (-p.place.tilt * Math.PI) / 180
            const ct = Math.cos(tl), st = Math.sin(tl)
            const sy = ct * Ty + st * Tz
            const sz = -st * Ty + ct * Tz
            const ox = Tx - walkX, oy = sy - HEAD_Y, oz = sz
            const yawRaw = Math.atan2(ox, Math.max(oz, 0.5))
            const pitchRaw = Math.atan2(oy, Math.hypot(ox, oz))
            setAim(yawRaw, pitchRaw)
        }

        function setAim(yawRaw: number, pitchRaw: number) {
            const p = propsRef.current
            const maxYaw = (p.resp.headTurn / 10) * 0.87
            const maxPitch = maxYaw * 0.55
            tYaw = maxYaw > 0 ? maxYaw * Math.tanh(yawRaw / maxYaw) : 0
            tPitch = maxPitch > 0 ? maxPitch * Math.tanh(pitchRaw / maxPitch) : 0
            const et = p.resp.eyeTravel / 10
            tEyeX = et * EYE_X * Math.tanh(yawRaw / 0.55)
            const py = Math.tanh(pitchRaw / 0.4)
            tEyeY = et * (py > 0 ? EYE_UP : EYE_DOWN) * py
        }

        /** How far either way the robot can walk and stay inside the frame. */
        function walkRange(out: number[]) {
            const p = propsRef.current
            const W = layoutW, H = layoutH
            const S = Math.min(H, W / REF_ASPECT)
            const k = p.scale / 100
            const off = (p.place.x / 100) * W
            const lo = (((-W / 2 - off) / S) * FRAME_UNITS) / k + WALK_MARGIN
            const hi = (((W / 2 - off) / S) * FRAME_UNITS) / k - WALK_MARGIN
            out[0] = lo > hi ? (lo + hi) / 2 : lo
            out[1] = lo > hi ? (lo + hi) / 2 : hi
        }
        const range = [0, 0]

        function startWave(side: number) {
            const p = propsRef.current
            if (!p.wave || reduceMotion || waveAt >= 0) return
            waveAt = clock
            waveSide = side >= 0 ? 1 : -1
        }

        /** 0 hanging .. 1 raised, through a wave. */
        function waveUp(w: number): number {
            const ease = (x: number) => x * x * (3 - 2 * x)
            if (w < WAVE_UP) return ease(w / WAVE_UP)
            if (w < WAVE_UP + WAVE_HOLD) return 1
            if (w < WAVE_UP + WAVE_HOLD + WAVE_DOWN) return 1 - ease((w - WAVE_UP - WAVE_HOLD) / WAVE_DOWN)
            return 0
        }

        function draw() {
            if (!gl || !program) return
            const p = propsRef.current
            if (needResize) applySize()
            const W = canvas!.width, H = canvas!.height
            const bs = W / layoutW
            const S = Math.min(layoutH, layoutW / REF_ASPECT) * bs

            // Hop / drop / joy / blink poses.
            let lift = 0
            let squash = 0
            if (dropAt >= 0 && !dropDone) {
                const d = clock - dropAt
                if (d < 0) lift = DROP_FROM
                else if (d < DROP_S) {
                    const u = d / DROP_S
                    lift = DROP_FROM * (1 - u * u)
                    squash = -0.08 * u
                } else {
                    const lp = landPose(d - DROP_S)
                    squash = lp.squash
                    if (lp.done) dropDone = true
                }
            }
            const hopH = (p.resp.hop / 10) * 1.6
            if (hopAt >= 0) {
                const hp = hopPose(clock - hopAt, hopH)
                lift += hp.lift
                squash += hp.squash
                if (hp.done) hopAt = -1
            }
            let joy = 0
            if (joyAt >= 0) {
                const j = clock - joyAt
                joy = j < 0.08 ? j / 0.08 : j < JOY_S ? 1 : Math.max(0, 1 - (j - JOY_S) / 0.15)
                if (j > JOY_S + 0.15) joyAt = -1
            }
            // Gait: foot lifts alternate, the body rocks onto the planted
            // foot and rises a little mid-step, the arms counter-swing.
            const gs = Math.sin(gait)
            lift += walkAmt * BOB * Math.abs(gs)
            const roll = -walkAmt * WADDLE * gs
            const liftL = walkAmt * STEP_LIFT * Math.max(0, gs)
            const liftR = walkAmt * STEP_LIFT * Math.max(0, -gs)
            let armL = ARM_REST, armR = ARM_REST
            let swingL = walkAmt * ARM_SWING * gs
            let swingR = -swingL
            let extL = 0, extR = 0
            if (waveAt >= 0) {
                const w = clock - waveAt
                const up = waveUp(w)
                const sway = WAVE_SWAY * up * up * Math.sin((w - WAVE_UP) * Math.PI * 2 * WAVE_HZ)
                const raise = ARM_REST + (WAVE_RAISE - ARM_REST) * up + sway
                if (waveSide > 0) {
                    armR = raise
                    swingR *= 1 - up
                    extR = up
                } else {
                    armL = raise
                    swingL *= 1 - up
                    extL = up
                }
                joy = Math.max(joy, up)
                if (w > WAVE_UP + WAVE_HOLD + WAVE_DOWN) waveAt = -1
            }

            let open = 1
            if (blinkAt >= 0) {
                const b = (clock - blinkAt) / BLINK_S
                if (b >= 1) blinkAt = -1
                else open = 1 - 0.94 * Math.sin(Math.PI * b)
            }
            if (dropAt >= 0 && !dropDone && clock - dropAt < DROP_S + 0.1) open = 0.12

            // Otto: the host's layer on top of the robot's own motion.
            const ctl = controlRef.current
            const look = ctl ? ctl.look : 1
            let eyeOffX = 0, eyeOffY = 0, rollAdd = 0, yawAdd = 0, pitchAdd = 0
            if (ctl) {
                yawAdd = ctl.yaw
                pitchAdd = ctl.pitch
                rollAdd = ctl.roll
                lift += ctl.lift
                squash += ctl.squash
                armL = ARM_REST + (armL - ARM_REST) * ctl.baseL + ctl.armL.raise
                swingL = swingL * ctl.baseL + ctl.armL.swing
                extL = Math.min(1, Math.max(0, extL * ctl.baseL + ctl.armL.ext))
                armR = ARM_REST + (armR - ARM_REST) * ctl.baseR + ctl.armR.raise
                swingR = swingR * ctl.baseR + ctl.armR.swing
                extR = Math.min(1, Math.max(0, extR * ctl.baseR + ctl.armR.ext))
                open *= ctl.eyeOpen
                joy = Math.max(joy, ctl.joy)
                eyeOffX = ctl.eyeX
                eyeOffY = ctl.eyeY
            }

            // Matrices.
            const k = p.scale / 100
            const tilt = (-p.place.tilt * Math.PI) / 180
            rotX(tilt, mW2S)
            for (let i = 0; i < 9; i++) mW2S[i] /= k
            const hy = (yaw.x - bodyYaw.x) * look + yawAdd // Otto: look scales the cursor turn
            mul3(rotY(hy, tA), rotX(-(pitch.x * look + pitchAdd), tB), tmp)
            mul3(tmp, rotZ(HEAD_ROLL * hy + rollAdd, tA), mHead)
            mul3(rotY(bodyYaw.x * look + (ctl ? ctl.turn : 0), tA), rotZ(roll + (ctl ? ctl.lean : 0), tB), mBody) // Otto: + turn, lean

            const az = (p.adv.sunAngle * Math.PI) / 180
            const el = (p.adv.sunElevation * Math.PI) / 180
            const sunX = Math.sin(az) * Math.cos(el)
            const sunY = Math.sin(el)
            const sunZ = Math.cos(az) * Math.cos(el)

            const bgTop = toRGB(p.bgc.top, DEFAULT_BACKGROUND.top)
            const bgBot = toRGB(p.bgc.bottom, DEFAULT_BACKGROUND.bottom)
            const shc = toRGB(p.bgc.shadow, DEFAULT_BACKGROUND.shadow)
            const clay = toRGB(p.col.clay, DEFAULT_COLORS.clay)
            const visor = toRGB(p.col.visor, DEFAULT_COLORS.visor)
            const eyes = toRGB(p.col.eyes, DEFAULT_COLORS.eyes)
            const ss = p.adv.sunStrength
            const sk = p.adv.skyStrength

            const g = gl
            // Otto: draw with the faces variant while a face needs it, or the faces+props one while he wears anything
            // (each built the first time it is needed), else the default. A variant the driver refuses falls back.
            const variant = shaderVariant(ctl)
            if (variant === 2 && propsPack === null) propsPack = buildProgram(g, true, true) ?? false
            if (variant >= 1 && facesPack === null && !(variant === 2 && propsPack)) facesPack = buildProgram(g, true) ?? false
            const pack = (variant === 2 && propsPack) || (variant >= 1 && facesPack) || basePack
            const dressed = !!propsPack && pack === propsPack
            if (pack) { program = pack.prog; uni = pack.uni }
            g.useProgram(program)
            g.uniform2f(uni.uRes, W, H)
            g.uniform1f(uni.uS, S)
            g.uniform2f(uni.uOff, (p.place.x / 100) * W, (-p.place.y / 100) * H)
            const ang = (p.place.angle * Math.PI) / 180
            g.uniform2f(uni.uRoll, Math.cos(ang), Math.sin(ang))
            g.uniform1f(uni.uD, p.adv.cameraDistance)
            g.uniformMatrix3fv(uni.uW2S, false, mW2S)
            g.uniform1f(uni.uScale, k)
            g.uniform1f(uni.uHop, lift)
            const sq = Math.max(-0.3, Math.min(0.4, squash))
            g.uniform2f(uni.uSq, 1 + sq * 0.5, 1 - sq)
            g.uniformMatrix3fv(uni.uBody, false, mBody)
            g.uniformMatrix3fv(uni.uHead, false, mHead)
            g.uniform4f(uni.uEye, eyeX.x + eyeOffX, eyeY.x + eyeOffY, open, joy)
            g.uniform3f(uni.uBoxMin, walkX - 3.25, -0.05, -2.7)
            g.uniform3f(uni.uBoxMax, walkX + 3.25, 6.55 + lift + Math.max(0, -sq) * 6, 2.7)
            g.uniform3f(uni.uSun, sunX, sunY, sunZ)
            g.uniform3f(uni.uSunCol, SUN[0] * ss, SUN[1] * ss, SUN[2] * ss)
            g.uniform3f(uni.uSky, SKY[0] * sk, SKY[1] * sk, SKY[2] * sk)
            g.uniform3f(uni.uSkyUp, SKY_UP[0] * sk, SKY_UP[1] * sk, SKY_UP[2] * sk)
            g.uniform3f(uni.uSkySide, SKY_SIDE[0] * sk, SKY_SIDE[1] * sk, SKY_SIDE[2] * sk)
            g.uniform3f(uni.uSkyAway, SKY_AWAY[0] * sk, SKY_AWAY[1] * sk, SKY_AWAY[2] * sk)
            g.uniform1f(uni.uSoft, p.adv.shadowSoftness)
            g.uniform1f(uni.uAO, p.adv.occlusion)
            g.uniform3f(uni.uBgTop, bgTop[0], bgTop[1], bgTop[2])
            g.uniform3f(uni.uBgBot, bgBot[0], bgBot[1], bgBot[2])
            g.uniform1f(uni.uCurve, p.adv.gradientCurve)
            g.uniform3f(uni.uShadowCol, shc[0], shc[1], shc[2])
            const shDepth = p.bgc.shadowDepth ?? DEFAULT_BACKGROUND.shadowDepth
            g.uniform1f(uni.uShDepth, Math.max(0, Math.min(100, shDepth)) / 100)
            g.uniform3f(uni.uClay, lin(clay[0]) / CLAY_LIN[0], lin(clay[1]) / CLAY_LIN[1], lin(clay[2]) / CLAY_LIN[2])
            g.uniform3f(uni.uVisor, lin(visor[0]) / CLAY_LIN[0], lin(visor[1]) / CLAY_LIN[1], lin(visor[2]) / CLAY_LIN[2])
            const eyeC = ctl?.eyeColor ?? eyes // Otto: faces recolour the eyes
            g.uniform3f(uni.uEyeCol, eyeC[0], eyeC[1], eyeC[2])
            g.uniform1f(uni.uGlow, ctl?.glow ?? p.adv.eyeGlow)
            g.uniform1fv(uni.uMouth, ctl ? ctl.mouth : NO_MOUTH)
            g.uniform1f(uni.uMouthOn, ctl ? ctl.mouthOn : 0)
            g.uniform1f(uni.uClear, p.transparent ? 1 : 0)
            g.uniform3f(uni.uEyeShape, ctl ? ctl.eyeTilt : 0, ctl ? ctl.eyeScaleL : 1, ctl ? ctl.eyeScaleR : 1)
            // Otto: eye glyphs and their fade, the resting mouth, blush / sweat / tears and the effect clock.
            g.uniform3f(uni.uGlyph, ctl ? ctl.glyphL : 0, ctl ? ctl.glyphR : 0, ctl ? ctl.glyphFade : 1)
            g.uniform2f(uni.uRest, ctl ? ctl.mouthShape : 0, ctl?.mouthFade ?? 1)
            g.uniform4f(uni.uFx, ctl ? ctl.blush : 0, ctl ? ctl.sweat : 0, ctl ? ctl.tear : 0, ctl?.fxTime ?? 0)
            // Otto: what he wears, and the box round the eyes and head props.
            if (dressed && ctl) {
                const pop = ctl.propPop
                g.uniform3f(uni.uProp, ctl.propEyes, ctl.propHead, ctl.propNeck)
                g.uniform3f(uni.uPop, pop ? pop.eyes : 1, pop ? pop.head : 1, pop ? pop.neck : 1)
                propBox(ctl.propEyes, ctl.propHead, boxC, boxB)
                g.uniform3f(uni.uPropC, boxC[0], boxC[1], boxC[2])
                g.uniform3f(uni.uPropB, boxB[0], boxB[1], boxB[2])
            }
            g.uniform1f(uni.uWalkX, walkX)
            g.uniform2f(uni.uFeet, liftL, liftR)
            g.uniform4f(uni.uArms, armL, swingL, armR, swingR)
            g.uniform2f(uni.uArmExt, extL, extR)
            // The body's box only grows to hold a stretched, raised arm.
            // Otto: also for an arm raised or swung by the host without stretching.
            const armOut = armL > 0.9 || armR > 0.9 || Math.abs(swingL) > 0.6 || Math.abs(swingR) > 0.6
            if (extL + extR > 0 || armOut) g.uniform4f(uni.uBodyBox, 1.48, 3.0, 1.55, 0.9)
            else g.uniform4f(uni.uBodyBox, 1.05, 1.45, 1.12, 0.85)
            g.uniform1i(uni.uSamples, 5)

            let query: WebGLQuery | null = null
            if (timerExt && queries.length < 4) {
                query = g.createQuery()
                if (query) g.beginQuery(timerExt.TIME_ELAPSED_EXT, query)
            }
            g.drawArrays(g.TRIANGLES, 0, 3)
            if (query && timerExt) {
                g.endQuery(timerExt.TIME_ELAPSED_EXT)
                queries.push({ q: query, level })
            }
            // Otto: offer the just-drawn frame after the GPU timer query; capture never enters the voice WebSocket.
            try { p.onFrame?.(canvas!) } catch { /* a presentation capture must never break the robot render loop */ }
            drawn++
        }

        function pollTimer(): number {
            if (!gl || !timerExt || !queries.length) return -1
            const head = queries[0]
            if (!gl.getQueryParameter(head.q, gl.QUERY_RESULT_AVAILABLE)) return -1
            const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT)
            const ns = gl.getQueryParameter(head.q, gl.QUERY_RESULT) as number
            gl.deleteQuery(head.q)
            queries.shift()
            if (disjoint || head.level !== level) return -1
            return ns / 1e6
        }

        /** Quality ladder: step down when frames run late, climb back by probing. */
        function judge(frameMs: number, interval: number, dt: number) {
            if (drawn < 30) return
            const now = clock
            // A slow GPU slows rAF itself, so lateness against the measured
            // cadence can read as on time; GPU time is judged against 60 fps.
            const budget = Math.min(interval, 16.7)
            const g = pollTimer()
            if (g >= 0) gpuEma = gpuEma ? gpuEma * 0.85 + g * 0.15 : g
            lateEma = lateEma * 0.85 + (frameMs / interval) * 0.15
            const slow = timerExt && gpuEma > 0 ? gpuEma > 0.9 * budget : lateEma > 1.3
            const good = timerExt && gpuEma > 0 ? gpuEma < 0.5 * budget : lateEma < 1.08
            if (slow) {
                slowFor += dt
                goodFor = 0
            } else if (good) {
                goodFor += dt
                slowFor = 0
            } else {
                slowFor = 0
                goodFor = 0
            }
            if (slowFor > 0.5 && level < LEVELS.length - 1) {
                if (climbedAt >= 0 && now - climbedAt < 3) banUntil[level] = now + 30
                level++
                climbedAt = -1
                slowFor = 0
                needResize = true
                gpuEma = 0
            } else if (goodFor > 4 && level > 0 && now > banUntil[level - 1]) {
                level--
                climbedAt = now
                goodFor = 0
                needResize = true
                gpuEma = 0
            }
        }

        function wake() {
            if (!dirty) ticksSince = every
            dirty = true
        }
        wakeRef.current = wake

        function loop(now: number) {
            if (disposed) return
            raf = requestAnimationFrame(loop)
            const tickGap = lastTick ? now - lastTick : 16.7
            lastTick = now
            if (!onScreen || !pageVisible) {
                lastDraw = 0
                return
            }
            // Display cadence = median tick gap; draw every Nth vsync.
            if (tickGap > 2 && tickGap < 100) {
                gaps[gapN % 15] = tickGap
                gapN++
            }
            const n = Math.min(gapN, 15)
            let period = 16.7
            if (n >= 5) {
                for (let i = 0; i < n; i++) sortBuf[i] = gaps[i]
                const sub = sortBuf.subarray(0, n).sort()
                period = sub[n >> 1]
            }
            const x = 16.7 / period
            if (x < every - 0.1 || x >= every + 1.1) every = Math.max(1, Math.floor(x + 0.1))
            // Never aim faster than the GPU delivers: a frame that misses its
            // vsync lands on the next one, and the cadence turns uneven.
            const gpuTicks = gpuEma > 0 ? Math.ceil((gpuEma * 1.1) / period) : 1
            const pace = Math.max(every, gpuTicks)
            ticksSince++

            const p = propsRef.current
            const dt = Math.min(tickGap / 1000, 0.05)
            clock += dt
            const rm = reduceMotion

            // Entrance.
            if (dropAt < 0 && !dropDone) {
                if (p.animate && !rm) {
                    dropAt = clock + Math.max(0, p.delay)
                    greet = true
                } else dropDone = true
            }
            if (greet && dropDone) {
                greet = false
                startWave(ptrSeen ? ptrFloorX - walkX : 1)
            }

            // Pointer → targets, reading layout at most once per frame.
            const active =
                p.resp.track === "frame" ? ptrInFrame || clock < touchUntil : ptrInPage || clock < touchUntil
            // Otto: while the frame travels the cursor's place in it changes too.
            if (controlRef.current?.travel) scrolled = true
            if ((ptrNew || scrolled) && ptrSeen) {
                const r = measureShown()
                if (r.width > 0 && r.height > 0) {
                    ptrU = (ptrX - r.left) / r.width
                    ptrV = (ptrY - r.top) / r.height
                }
                ptrNew = false
                scrolled = false
            }
            const aim = controlRef.current?.aim // Otto: looking at something the host names
            if (aim) {
                const r = measureShown()
                if (r.width > 0 && r.height > 0) aimAt((aim.x - r.left) / r.width, (aim.y - r.top) / r.height)
                nextGlance = clock + 2.5
            } else if (active && ptrSeen) {
                aimAt(ptrU, ptrV)
                nextGlance = clock + 2.5
                // A cursor that arrives, or comes back after a while, gets a
                // wave -- once the robot has landed.
                if (!wasActive && clock - lastActive > 3 && dropDone) startWave(ptrFloorX - walkX)
                lastActive = clock
            } else if (p.glance > 0 && !rm) {
                if (clock >= nextGlance) {
                    const home = rand() < 0.3
                    glanceYaw = home ? 0 : (rand() * 2 - 1) * 0.5
                    glancePitch = home ? 0 : (rand() * 1.1 - 0.4) * 0.3
                    nextGlance = clock + (1.4 + rand() * 2.6) * (10 / (4 + p.glance * 1.2))
                }
                setAim(glanceYaw, glancePitch)
            } else {
                setAim(0, 0)
            }

            wasActive = active && ptrSeen

            // Walk goal: under the cursor while it is about, home again
            // once it has been gone a while. A small gap is not worth a
            // walk; a walk under way keeps following.
            if (p.walk && !rm && dropDone) {
                walkRange(range)
                let want = walkGoal
                if (active && ptrSeen) want = ptrFloorX
                else if (clock - lastActive > 4) want = 0
                want = Math.min(range[1], Math.max(range[0], want))
                const walking = Math.abs(walkV) > 0.05
                // It stops to wave, facing the user, and walks on after.
                if (waveAt >= 0) walkGoal = walkX
                else if (walking || Math.abs(want - walkX) > WALK_START) walkGoal = want
            } else {
                walkGoal = 0
                if (!p.walk || rm) {
                    walkX = 0
                    walkV = 0
                    if (rm) walkAmt = 0 // Otto: otherwise it eases out, after the host's travel
                }
            }
            const faceT = tYaw * BODY_SHARE + Math.sign(walkV) * WALK_TURN * walkAmt

            // Blink.
            if (p.blink && !rm) {
                if (blinkAt < 0 && clock >= nextBlink) {
                    blinkAt = clock
                    // Otto: the host's mood stretches or shortens the gap (a double blink stays quick).
                    nextBlink = clock + (rand() < 0.2 ? 0.28 : (2.2 + rand() * 3.6) * (controlRef.current?.blinkInterval ?? 1))
                }
            } else {
                blinkAt = -1
            }

            // Otto: the host's per-tick update; it keeps the loop drawing while it moves anything.
            // Wall-clock time (to 250 ms), not the loop's 50 ms-capped dt: on a slow device gestures must not play in slow motion.
            const hostBusy = controlRef.current ? controlRef.current.update(Math.min(tickGap / 1000, 0.25)) : false
            const busy =
                hostBusy ||
                dirty ||
                springBusy(yaw, tYaw) ||
                springBusy(pitch, tPitch) ||
                springBusy(bodyYaw, faceT) ||
                Math.abs(walkGoal - walkX) > 1e-3 ||
                Math.abs(walkV) > 1e-3 ||
                walkAmt > 1e-3 ||
                waveAt >= 0 ||
                springBusy(eyeX, tEyeX) ||
                springBusy(eyeY, tEyeY) ||
                hopAt >= 0 ||
                joyAt >= 0 ||
                blinkAt >= 0 ||
                (dropAt >= 0 && !dropDone)

            if (!busy) {
                wasBusy = false
                lastDraw = 0
                return
            }
            if (ticksSince < pace && wasBusy) return
            ticksSince = 0

            const sdt = lastDraw ? Math.min((now - lastDraw) / 1000, 0.05) : 1 / 60
            const T = 0.5 - (p.resp.followSpeed / 10) * 0.42
            if (rm) {
                yaw.x = tYaw; pitch.x = tPitch; bodyYaw.x = faceT
                eyeX.x = tEyeX; eyeY.x = tEyeY
                yaw.v = pitch.v = bodyYaw.v = eyeX.v = eyeY.v = 0
            } else {
                stepSpring(yaw, tYaw, T, sdt)
                stepSpring(pitch, tPitch, T, sdt)
                stepSpring(bodyYaw, faceT, T * 1.7, sdt)
                stepSpring(eyeX, tEyeX, T * 0.45, sdt)
                stepSpring(eyeY, tEyeY, T * 0.45, sdt)
            }

            // Walk: ease up to speed toward the goal, slow on arrival; the
            // gait advances with distance covered, so feet never slide.
            {
                const vmax = 0.6 + p.walkSpeed * 0.25
                // Otto: the host moving the whole frame (px/s) as a speed along the floor, so the steps match it.
                const Sx = Math.min(layoutH, layoutW / REF_ASPECT)
                const ext = rm ? 0 : ((controlRef.current?.travel ?? 0) / Math.max(1, Sx)) * FRAME_UNITS / (p.scale / 100)
                let left = sdt
                while (left > 0) {
                    const h = Math.min(left, 0.004)
                    const err = walkGoal - walkX
                    const vd = Math.max(-vmax, Math.min(vmax, err * 2.5))
                    walkV += (vd - walkV) * Math.min(1, h * 6)
                    walkX += walkV * h
                    gait += (Math.abs(walkV + ext) * h * Math.PI) / STRIDE
                    const amt = Math.min(1, Math.abs(walkV + ext) / 0.35)
                    walkAmt += (amt - walkAmt) * Math.min(1, h * 8)
                    left -= h
                }
                if (Math.abs(walkGoal - walkX) < 0.01 && Math.abs(walkV) < 0.01 && walkAmt < 0.01) {
                    walkX = walkGoal
                    walkV = 0
                    walkAmt = 0
                }
                gait %= Math.PI * 2
            }

            if (++rectCheck >= 30) {
                rectCheck = 0
                measureShown()
            }
            draw()
            dirty = false
            const interval = pace * period
            if (lastDraw && wasBusy) judge(now - lastDraw, interval, sdt)
            lastDraw = now
            wasBusy = true
        }

        if (!init()) {
            setFailed(true)
            return
        }

        const ro =
            typeof ResizeObserver !== "undefined"
                ? new ResizeObserver((entries) => {
                      const e = entries[0]
                      if (!e) return
                      layoutW = Math.max(1, e.contentRect.width)
                      layoutH = Math.max(1, e.contentRect.height)
                      measureShown()
                      needResize = true
                      wake()
                  })
                : null
        if (ro) ro.observe(host)
        layoutW = Math.max(1, host.clientWidth)
        layoutH = Math.max(1, host.clientHeight)

        const io =
            typeof IntersectionObserver !== "undefined"
                ? new IntersectionObserver(
                      (entries) => {
                          const e = entries[entries.length - 1]
                          onScreen = e.isIntersecting
                          if (onScreen) wake()
                      },
                      { rootMargin: "64px" }
                  )
                : null
        if (io) io.observe(host)

        const onVisibility = () => {
            pageVisible = document.visibilityState !== "hidden"
            if (pageVisible) wake()
        }
        document.addEventListener("visibilitychange", onVisibility)

        const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
        reduceMotion = mq.matches
        const onMQ = (ev: MediaQueryListEvent) => {
            reduceMotion = ev.matches
            wake()
        }
        mq.addEventListener("change", onMQ)

        const record = (e: PointerEvent) => {
            if (e.clientX === ptrX && e.clientY === ptrY && ptrSeen) return
            ptrX = e.clientX
            ptrY = e.clientY
            ptrSeen = true
            ptrNew = true
            if (e.pointerType === "touch") touchUntil = clock + 1.5
        }
        const onWinMove = (e: PointerEvent) => {
            ptrInPage = true
            record(e)
        }
        const onDocLeave = (e: MouseEvent) => {
            if (!e.relatedTarget) ptrInPage = false
        }
        const onBlur = () => {
            ptrInPage = false
            ptrInFrame = false
        }
        const onEnter = (e: PointerEvent) => {
            ptrInFrame = true
            record(e)
        }
        const onLeave = () => {
            ptrInFrame = false
        }
        const onDown = (e: PointerEvent) => {
            ptrInFrame = true
            ptrInPage = true
            record(e)
            if (e.pointerType === "touch") touchUntil = clock + 1.5
            const p = propsRef.current
            if (reduceMotion || p.resp.hop <= 0) return
            if (dropAt >= 0 && !dropDone) return
            const h = hopAt >= 0 ? clock - hopAt : 1e9
            if (h > HOP_CROUCH + HOP_AIR) hopAt = clock
            joyAt = clock
        }
        const onScroll = () => {
            scrolled = true
        }
        window.addEventListener("pointermove", onWinMove, { passive: true })
        document.addEventListener("mouseout", onDocLeave)
        window.addEventListener("blur", onBlur)
        window.addEventListener("scroll", onScroll, { passive: true, capture: true })
        host.addEventListener("pointerenter", onEnter)
        host.addEventListener("pointerleave", onLeave)
        host.addEventListener("pointerdown", onDown)

        const onLost = (ev: Event) => {
            ev.preventDefault()
            cancelAnimationFrame(raf)
            gl = null
            program = null
            basePack = null // Otto: every variant went with the context
            facesPack = null
            propsPack = null
        }
        const onRestored = () => {
            if (disposed) return
            lastTick = 0
            lastDraw = 0
            if (init()) raf = requestAnimationFrame(loop)
            else setFailed(true)
        }
        canvas.addEventListener("webglcontextlost", onLost)
        canvas.addEventListener("webglcontextrestored", onRestored)

        raf = requestAnimationFrame(loop)

        return () => {
            disposed = true
            wakeRef.current = () => {}
            cancelAnimationFrame(raf)
            if (ro) ro.disconnect()
            if (io) io.disconnect()
            document.removeEventListener("visibilitychange", onVisibility)
            mq.removeEventListener("change", onMQ)
            window.removeEventListener("pointermove", onWinMove)
            document.removeEventListener("mouseout", onDocLeave)
            window.removeEventListener("blur", onBlur)
            window.removeEventListener("scroll", onScroll, { capture: true })
            host.removeEventListener("pointerenter", onEnter)
            host.removeEventListener("pointerleave", onLeave)
            host.removeEventListener("pointerdown", onDown)
            canvas.removeEventListener("webglcontextlost", onLost)
            canvas.removeEventListener("webglcontextrestored", onRestored)
            if (gl) {
                for (const q of queries) gl.deleteQuery(q.q)
                if (buffer) gl.deleteBuffer(buffer)
                if (vao) gl.deleteVertexArray(vao)
                // Otto: every shader variant.
                if (basePack) gl.deleteProgram(basePack.prog)
                if (facesPack) gl.deleteProgram(facesPack.prog)
                if (propsPack) gl.deleteProgram(propsPack.prog)
                // Otto: give the context back now rather than at garbage collection, so a page that mounts and
                // unmounts the robot (SPA navigation) never runs into the browser's limit on live WebGL contexts.
                // Only once the canvas has really left the page: React's StrictMode (and a quick re-run of this
                // effect) reuses the same canvas, which must keep a live context.
                const ctx = gl
                queueMicrotask(() => { if (!canvas.isConnected) ctx.getExtension("WEBGL_lose_context")?.loseContext() })
            }
        }
    }, [])

    // The cyc gradient in CSS too: what shows if WebGL is unavailable, and
    // under the canvas before its first frame.
    const curve = adv.gradientCurve
    const stops = [0, 0.25, 0.5, 0.75, 1]
        .map((v) => {
            const a = toRGB(bgc.top, DEFAULT_BACKGROUND.top)
            const b = toRGB(bgc.bottom, DEFAULT_BACKGROUND.bottom)
            const f = 1 - Math.pow(1 - v, curve)
            const c = a.map((x, i) => Math.round((x + (b[i] - x) * f) * 255))
            return `rgb(${c[0]},${c[1]},${c[2]}) ${v * 100}%`
        })
        .join(", ")

    return (
        <div
            ref={hostRef}
            role="img"
            aria-label="A clay robot that turns to look at your cursor"
            style={{
                position: "relative",
                width: "100%",
                height: "100%",
                aspectRatio: `${REF_W} / ${REF_H}`,
                overflow: "hidden",
                background: transparent ? "none" : `linear-gradient(180deg, ${stops})`, // Otto
                touchAction: "pan-y",
                cursor: resp.hop > 0 ? "pointer" : "default",
                userSelect: "none",
                WebkitTapHighlightColor: "transparent",
                ...style,
            }}
        >
            <canvas
                ref={canvasRef}
                style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    display: failed ? "none" : "block",
                }}
            />
        </div>
    )
}

/* --------------------------------------------------- property controls */
