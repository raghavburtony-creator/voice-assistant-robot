// Otto's independently authored WebGL 2 signed-distance-field renderer.
// A full-screen triangle feeds one compact ray marcher; optional face and wardrobe code is compiled lazily.
export const VERTEX_SHADER = [
  '#version 300 es',
  'precision highp float;',
  'out vec2 vUv;',
  'void main() {',
  '  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));',
  '  vUv = p;',
  '  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);',
  '}',
].join('\n')

const PROPS_GLSL = String.raw`
// Otto: independently authored signed-distance fields for the robot's wardrobe.
uniform vec3 uProp;
uniform vec3 uPop;
float propsD(vec3 p) {
  vec3 q = headSpace(bodySpace(p));
  float d = 1000.0;
  if (uProp.x > 0.5 && uPop.x > 0.001) {
    vec2 a = q.xy - vec2(-EYE_AT.x, EYE_AT.y);
    vec2 b = q.xy - vec2( EYE_AT.x, EYE_AT.y);
    float leftFrame = abs(sdRoundRect2(a, vec2(0.25, 0.24), 0.10)) - 0.025;
    float rightFrame = abs(sdRoundRect2(b, vec2(0.25, 0.24), 0.10)) - 0.025;
    float bridge = sdRoundRect2(q.xy - vec2(0.0, EYE_AT.y + 0.04), vec2(max(0.06, EYE_AT.x - 0.22), 0.03), 0.03);
    // roundGlasses
    // sunglasses
    // glasses3d
    // monocle
    // heartGlasses
    // skiGoggles
    // headsetMic
    int eyeId = int(uProp.x + 0.5);
    float frame = min(min(leftFrame, rightFrame), bridge);
    if (eyeId == 4) frame = min(rightFrame, length(q.xy - vec2(EYE_AT.x, EYE_AT.y)) - 0.30);
    if (eyeId == 5) frame = min(glyphSD(a, 1, uTime), glyphSD(b, 1, uTime)) * 0.10;
    if (eyeId == 6) frame = min(leftFrame, rightFrame);
    if (eyeId == 2) frame = min(frame, min(sdRoundRect2(a, vec2(0.23, 0.15), 0.09), sdRoundRect2(b, vec2(0.23, 0.15), 0.09)));
    frame = max(frame, abs(q.z - (FACE_Z + 0.06)) - 0.045);
    d = min(d, frame * HEAD_SCALE / max(uPop.x, 0.08));
  }
  if (uProp.y > 0.5 && uPop.y > 0.001) {
    int headId = int(uProp.y + 0.5);
    float hat = 1000.0;
    vec3 h = q;
    h.y -= 1.12;
    // gradCap
    if (headId == 1) hat = min(sdRoundBox(h - vec3(0.0, 0.02, 0.0), vec3(0.47, 0.09, 0.28), 0.06), sdRoundBox(h - vec3(0.0, 0.14, -0.02), vec3(0.27, 0.20, 0.23), 0.11));
    // spaceHelmet
    if (headId == 2) hat = abs(length(h) - 1.02) - 0.055;
    // partyHat
    if (headId == 3) hat = max(abs(h.x) * 0.72 + h.y * 0.70 - 0.36, -h.y - 0.48) + abs(h.z) * 0.20;
    // crown
    if (headId == 4) { float band = sdRoundBox(h - vec3(0.0, 0.05, 0.0), vec3(0.39, 0.09, 0.27), 0.035); float points = min(min(length(h - vec3(-0.27, 0.23, 0.0)), length(h - vec3(0.0, 0.30, 0.0))), length(h - vec3(0.27, 0.23, 0.0))) - 0.09; hat = min(band, points); }
    // topHat
    if (headId == 5) hat = min(sdRoundBox(h - vec3(0.0, 0.20, 0.0), vec3(0.27, 0.27, 0.24), 0.035), sdRoundBox(h - vec3(0.0, -0.05, 0.0), vec3(0.48, 0.055, 0.30), 0.035));
    // beanie
    if (headId == 6) hat = sdEllipsoid(h - vec3(0.0, 0.10, 0.0), vec3(0.55, 0.30, 0.42));
    // chefHat
    if (headId == 7) hat = min(sdEllipsoid(h - vec3(-0.14, 0.18, 0.0), vec3(0.25, 0.25, 0.25)), min(sdEllipsoid(h - vec3(0.14, 0.18, 0.0), vec3(0.25, 0.25, 0.25)), sdRoundBox(h - vec3(0.0, 0.02, 0.0), vec3(0.38, 0.12, 0.27), 0.06)));
    // cowboyHat
    if (headId == 8) hat = min(sdEllipsoid(h - vec3(0.0, 0.12, 0.0), vec3(0.25, 0.16, 0.22)), sdRoundBox(h - vec3(0.0, -0.02, 0.0), vec3(0.55, 0.055, 0.31), 0.08));
    // halo
    if (headId == 9) hat = abs(length(vec2(h.x, h.y - 0.22)) - 0.43) - 0.045;
    // antennaBobble
    if (headId == 10) hat = min(sdCapsule(h, vec3(0.0, 0.0, 0.0), vec3(0.0, 0.30, 0.0), 0.035), length(h - vec3(0.0, 0.36, 0.0)) - 0.11);
    // flower
    if (headId == 11) { float petals = 1000.0; for (int i = 0; i < 5; i++) { float a = 6.2831853 * float(i) / 5.0; petals = min(petals, length(h.xy - vec2(cos(a), sin(a)) * 0.17 - vec2(0.28, 0.16)) - 0.12); } hat = min(petals, length(h.xy - vec2(0.28, 0.16)) - 0.09); }
    hat = max(hat, abs(h.z) - 0.32);
    d = min(d, hat * HEAD_SCALE / max(uPop.y, 0.08));
  }
  if (uProp.z > 0.5 && uPop.z > 0.001) {
    vec3 n = bodySpace(p) - vec3(0.0, -0.50, 0.66);
    int neckId = int(uProp.z + 0.5);
    float neck = sdRoundBox(n, vec3(0.42, 0.10, 0.12), 0.08);
    // bowTie
    if (neckId == 1) neck = min(length(n - vec3(-0.20, 0.02, 0.0)) - 0.16, length(n - vec3(0.20, 0.02, 0.0)) - 0.16);
    // scarf
    if (neckId == 2) neck = min(sdRoundBox(n, vec3(0.50, 0.11, 0.10), 0.06), sdRoundBox(n - vec3(0.28, -0.20, 0.02), vec3(0.12, 0.27, 0.09), 0.06));
    neck = max(neck, abs(n.z) - 0.13);
    d = min(d, neck / max(uPop.z, 0.08));
  }
  return d;
}
vec2 propsMarch(vec3 ro, vec3 rd) {
  float t = 0.0;
  for (int i = 0; i < 72; i++) {
    vec3 p = ro + rd * t;
    float d = propsD(p);
    if (d < 0.0025) return vec2(t, d);
    t += max(0.006, d * 0.72);
    if (t > 12.0) break;
  }
  return vec2(1e4, 1e4);
}
`

export const PROPS_PATCHES: readonly (readonly [string, string])[] = [
  ['// OTTO_PROPS_FUNCTIONS', PROPS_GLSL],
  ['// OTTO_PROPS_MARCH', String.raw`// Otto: wardrobe geometry is marched separately from the robot field.
  vec2 propHit = propsMarch(ro, rd);
  bool propSurface = propHit.x < t && propHit.x < 12.0;
  if (propSurface) { t = propHit.x; hit = ro + rd * t; mat = 17.0; }`],
  ['// OTTO_PROPS_SHADE', String.raw`// Otto: shade the selected wardrobe layer after the robot has been lit.
  if (propSurface) {
    float localD = propsD(hit);
    vec3 wardrobe = vec3(0.92, 0.70, 0.30);
    if (uProp.x > 0.5) wardrobe = vec3(0.76, 0.84, 0.95);
    if (uProp.y > 0.5) wardrobe = mod(uProp.y + 1.0, 3.0) < 1.0 ? vec3(0.96, 0.68, 0.28) : vec3(0.76, 0.61, 0.96);
    if (uProp.z > 0.5) wardrobe = vec3(0.85, 0.32, 0.48);
    col = mix(wardrobe * 0.82, wardrobe * 1.18, clamp(0.5 - localD * 4.0, 0.0, 1.0));
  }`],
]

export const FRAGMENT_SHADER = String.raw`#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform vec3 uClay;
uniform vec3 uVisor;
uniform vec3 uEyeCol;
uniform vec3 uBgTop;
uniform vec3 uBgBot;
uniform vec3 uShadowCol;
uniform float uTransparent;
uniform float uGlow;
uniform float uShadowDepth;
uniform vec3 uHead;
uniform vec3 uBody;
uniform vec4 uLimbs;
uniform vec4 uEye;
uniform vec4 uGaze;
uniform vec4 uFace;
uniform vec2 uEffects;
uniform int uGlyphL;
uniform int uGlyphR;
uniform int uMouthShape;
uniform float uMouth[5];
uniform float uMouthOn;
uniform float uWarm;
uniform float uSit;
uniform float uWalk;
uniform float uHop;
uniform float uSquash;

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 0.0001);
}
float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float sdRoundRect2(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z); }
vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x-s*p.y, s*p.x+c*p.y, p.z); }

vec3 bodySpace(vec3 p) {
  p -= vec3(0.0, -0.58, 0.0);
  p = rotZ(p, uBody.y);
  p = rotY(p, uBody.x);
  p += vec3(0.0, -0.58, 0.0);
  p.y -= uBody.z + uHop;
  p.y += 0.36 * uSit;
  p.x *= 1.0 + uSquash;
  p.y *= 1.0 - uSquash;
  return p;
}
// Head units: the head is drawn 1.15 times larger than its own coordinates, so the face and the wardrobe keep
// their numbers when the head's size changes. HEAD_SCALE turns a head-space distance back into a world distance.
const float HEAD_SCALE = 0.96;
const float FACE_Z = 0.86;
const vec2 EYE_AT = vec2(0.44, 0.10);
const float EYE_R = 0.21;
const float MOUTH_Y = -0.10;
const vec2 VISOR_AT = vec2(0.0, -0.04);
const vec2 VISOR_R = vec2(0.98, 0.74);
const float VISOR_ROUND = 0.42;
// The light grey frame round the screen: a thick soft tube along a rounded rectangle.
const vec2 FRAME_R = vec2(1.13, 0.89);
const float FRAME_ROUND = 0.52;
const float FRAME_TUBE = 0.155;
vec3 headSpace(vec3 p) {
  vec3 q = p - vec3(0.0, 0.66, 0.0);
  q = rotZ(q, uHead.z);
  q = rotY(q, uHead.x);
  q = rotX(q, uHead.y);
  return q / HEAD_SCALE;
}
vec2 opU(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
float smaxK(float a, float b, float k) { float h = clamp(0.5 - 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) + k*h*(1.0 - h); }
float sminK(float a, float b, float k) { float h = clamp(0.5 + 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0 - h); }
float ellipse2(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }

// The head field is stable across the plain, face and wardrobe programs.
// Otto's look follows Raghav's own drawings: a wide, soft rounded head in dark grey clay, a thick light grey frame
// round a black screen with big round lemon-yellow eyes and a small "D" smile, a light grey ear disc with a hub on
// each side, two short dark antenna nubs on top, and a chunky near-black body with stubby arms held a little out and two
// short thick legs. He can sit (uSit). Materials: 1 body, 2 screen, 3 antennas, 4 head shell, 5 frame and ears,
// 6 hands and feet (the same light grey as the frame, like the navy hands and feet on his sheet).
float windowSD(vec3 q) { return sdRoundRect2(q.xy - VISOR_AT, VISOR_R, VISOR_ROUND); }
vec2 head(vec3 p, bool fine) {
  vec3 q = headSpace(p);
  float shell = sdRoundBox(q, vec3(0.80, 0.56, 0.36), 0.56);
  float window = max(windowSD(q), 0.70 - q.z);
  shell = smaxK(shell, -window, 0.04);
  vec2 vn = (q.xy - VISOR_AT) / VISOR_R;
  float screen = max(max(sdRoundRect2(q.xy - VISOR_AT, VISOR_R - 0.02, VISOR_ROUND - 0.02), q.z - (0.86 - 0.05 * dot(vn, vn))), -q.z);
  float frame = length(vec2(sdRoundRect2(q.xy - VISOR_AT, FRAME_R, FRAME_ROUND), q.z - 0.80)) - FRAME_TUBE;
  vec3 a = vec3(abs(q.x), q.y, q.z);
  vec3 e = a - vec3(1.36, 0.02, -0.06);
  vec2 disc = vec2(length(e.yz) - 0.30, abs(e.x) - 0.05);
  vec2 hub = vec2(length(e.yz) - 0.15, abs(e.x - 0.09) - 0.05);
  float ear = smaxK(length(max(disc, 0.0)) + min(max(disc.x, disc.y), 0.0) - 0.04, -(length(e.yz) - 0.20 + max(0.0, 0.12 - e.x)), 0.02);
  ear = min(ear, length(max(hub, 0.0)) + min(max(hub.x, hub.y), 0.0) - 0.03);
  vec3 n = a - vec3(0.50, 1.10, -0.04);
  float antenna = min(sdCapsule(n, vec3(0.0), vec3(0.05, 0.14, 0.0), 0.075), sdEllipsoid(n - vec3(0.06, 0.19, 0.0), vec3(0.10, 0.06, 0.10)));
  vec2 d = opU(vec2(shell, 4.0), vec2(screen, 2.0));
  d = opU(d, vec2(min(frame, ear), 5.0));
  d = opU(d, vec2(antenna, 3.0));
  d.x *= HEAD_SCALE;
  return d;
}
vec2 sceneD(vec3 ps, bool fine) {
  vec3 p = bodySpace(ps);
  vec2 d = head(p, fine);
  // The lower body follows Raghav's reference sheet: a soft pear of a torso that widens a little toward the
  // bottom, short legs mostly hidden under it, rounded chunky feet, and short round arms with mitten hands.
  // Sitting (uSit 0..1): the whole robot drops, the torso settles a little and the legs swing forward onto the floor.
  float sit = uSit;
  // Walking: a real stride. Each foot swings forward and lifts in turn, the arms swing against the legs, and the
  // body rocks and bobs a little with each step.
  float walk = clamp(abs(uWalk) / 60.0, 0.0, 1.0) * (1.0 - sit);
  float stepPh = uTime * 8.0;
  float stride = sin(stepPh) * walk;
  float sway = 0.06 * stride;
  vec3 b = p - vec3(0.0, -1.12 + 0.10 * sit + 0.04 * abs(cos(stepPh)) * walk, 0.0);
  b = rotZ(b, sway * 0.5);
  // Pear: narrower at the shoulders, fuller at the bottom, in width and in depth, with no hard corners. It starts
  // right under the head and is nearly as tall as the head, as on the sheet.
  vec3 t = b;
  t.xz *= 1.0 + 0.18 * clamp(t.y, -0.8, 0.8);
  float torso = sdRoundBox(t, vec3(0.36, 0.20 - 0.05 * sit, 0.26), 0.48);
  torso = sminK(torso, (length(t / vec3(0.86, 0.68, 0.76)) - 1.0) * 0.68, 0.12);
  // Legs: short stubs under the torso, ending in big rounded feet that point a little forward.
  float liftL = 0.16 * max(stride, 0.0), liftR = 0.16 * max(-stride, 0.0);
  vec3 footAt = mix(vec3(0.34, -0.70, 0.10), vec3(0.38, -0.50, 0.82), sit);
  vec3 hipL = vec3(-0.30, -0.52, 0.04), hipR = vec3(0.30, -0.52, 0.04);
  vec3 footL = vec3(-footAt.x, footAt.y + liftL, footAt.z + 0.32 * stride);
  vec3 footR = vec3( footAt.x, footAt.y + liftR, footAt.z - 0.32 * stride);
  float legs = min(sdCapsule(b, hipL, footL + vec3(0.0, 0.06, -0.08), 0.15), sdCapsule(b, hipR, footR + vec3(0.0, 0.06, -0.08), 0.15));
  // Bigger rounded boots, like the sheet's.
  vec3 footSize = mix(vec3(0.15, 0.09, 0.22), vec3(0.11, 0.15, 0.05), sit);
  float footR0 = 0.12 + 0.05 * sit;
  float feet = min(sdRoundBox(b - footL, footSize, footR0), sdRoundBox(b - footR, footSize, footR0));
  torso = sminK(torso, legs, 0.05);
  d = opU(d, vec2(torso, 1.0));
  d = opU(d, vec2(feet, 6.0));
  // Arms: short, thick round sleeves from the shoulders, hanging close to the sides, with mitten hands (a round
  // palm and a thumb toward the front). Raise turns each arm outward and up (both sides the same way), reach (y, w)
  // lengthens it and brings it forward, walking swings them, and sitting rests the hands on the legs. A raised arm
  // also reaches out, so the hand clears the big head, as in the wave on the sheet.
  // The shoulders sit inside the upper torso, so no part of the sleeve pokes out above it as a separate bump, and
  // the arm hangs a little away from the side so the grey hand shows beside the hip, as on the sheet.
  // At rest the arms hang a little away from the sides, as on the sheet: joined at the shoulder, with a small gap
  // between the forearm and hand and the hip.
  vec3 leftRoot = vec3(-0.62, -0.74 + 0.10 * sit, 0.04);
  vec3 rightRoot = vec3(0.62, -0.74 + 0.10 * sit, 0.04);
  vec3 hang = vec3(0.44, -0.56, 0.10);
  float upL = clamp((uLimbs.x - 0.5) / 1.2, 0.0, 1.0), upR = clamp((uLimbs.z - 0.5) / 1.2, 0.0, 1.0);
  vec3 lv = vec3(-hang.x, hang.y, hang.z) * (1.0 + 0.25 * min(uLimbs.y, 1.2) + 0.35 * upL);
  vec3 rv = hang * (1.0 + 0.25 * min(uLimbs.w, 1.2) + 0.35 * upR);
  lv.z += 0.25 * upL;
  rv.z += 0.25 * upR;
  lv.z += 0.14 * min(uLimbs.y, 1.2) - 0.40 * stride * (1.0 - upL);
  rv.z += 0.14 * min(uLimbs.w, 1.2) + 0.40 * stride * (1.0 - upR);
  lv = mix(lv, vec3(0.08, -0.30, 0.74), sit * (1.0 - clamp(uLimbs.x, 0.0, 1.0)));
  rv = mix(rv, vec3(-0.08, -0.30, 0.74), sit * (1.0 - clamp(uLimbs.z, 0.0, 1.0)));
  float angL = -min(uLimbs.x * 0.90, 1.60), angR = min(uLimbs.z * 0.90, 1.60);
  vec3 leftEnd = leftRoot + rotZ(lv, angL);
  vec3 rightEnd = rightRoot + rotZ(rv, angR);
  // A raised hand also moves outward, so it waves beside the head's lower third without touching it.
  leftEnd.x -= 0.15 * upL;
  rightEnd.x += 0.15 * upR;
  // Each sleeve is thicker at the shoulder and narrows toward the hand, so a raised arm reads as a soft limb, not a stick.
  float arms = min(sdCapsule(p, leftRoot, leftEnd, 0.18), sdCapsule(p, rightRoot, rightEnd, 0.18));
  float upper = min(sdCapsule(p, leftRoot, mix(leftRoot, leftEnd, 0.5), 0.23), sdCapsule(p, rightRoot, mix(rightRoot, rightEnd, 0.5), 0.23));
  arms = sminK(arms, upper, 0.10);
  vec3 thumbL = leftEnd + rotZ(vec3(0.15, 0.06, 0.13), angL);
  vec3 thumbR = rightEnd + rotZ(vec3(-0.15, 0.06, 0.13), angR);
  float hands = min(length((p - leftEnd) / vec3(1.0, 1.1, 0.9)) - 0.23, length((p - rightEnd) / vec3(1.0, 1.1, 0.9)) - 0.23);
  hands = sminK(hands, min(length(p - thumbL) - 0.09, length(p - thumbR) - 0.09), 0.04);
  // A wider blend where the sleeve meets the torso, so the join reads as one piece with no notch or crease.
  d = opU(d, vec2(sminK(arms, torso, 0.08), 1.0));
  d = opU(d, vec2(hands, 6.0));
  return d;
}
vec3 normalAt(vec3 p) {
  const float e = 0.0015;
  return normalize(vec3(
    sceneD(p + vec3(e,0,0), false).x - sceneD(p - vec3(e,0,0), false).x,
    sceneD(p + vec3(0,e,0), false).x - sceneD(p - vec3(0,e,0), false).x,
    sceneD(p + vec3(0,0,e), false).x - sceneD(p - vec3(0,0,e), false).x
  ));
}
float softShadow(vec3 ro, vec3 rd) {
  float shade = 1.0;
  float t = 0.035;
  for (int i = 0; i < 18; i++) {
    float h = sceneD(ro + rd * t, false).x;
    shade = min(shade, 8.0 * h / max(t, 0.001));
    t += clamp(h, 0.025, 0.22);
    if (h < 0.002 || t > 3.0) break;
  }
  return clamp(shade, 0.38, 1.0);
}
float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float weight = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.035 * float(i);
    occ += (h - sceneD(p + n * h, false).x) * weight;
    weight *= 0.62;
  }
  return clamp(1.0 - 2.0 * occ, 0.55, 1.0);
}

// A round eye; below half open its upper lid comes down over it, so a tired or doubtful eye keeps a flat top.
float roundEye(vec2 ep, float o) {
  float s = max(0.55, o);
  vec2 sp = vec2(ep.x, ep.y / s);
  float lid = EYE_R * (2.0 * clamp(o / 0.55, 0.0, 1.0) - 1.0);
  return max(length(sp) - EYE_R, (sp.y - lid) * s);
}
// The resting mouths: 1 a small "D" smile, 2 a short flat line, 3 a tongue, 4 a wobble, 5 an "o".
float mouthGlyph(vec2 p, int id) {
  if (id == 1) return smaxK(ellipse2(p - vec2(0.0, 0.01), vec2(0.15, 0.11)), p.y, 0.02);
  if (id == 2) return sdRoundRect2(p - vec2(0.0, -0.05), vec2(0.12, 0.024), 0.024);
  if (id == 3) return min(sdRoundRect2(p-vec2(0.0,-0.06),vec2(0.10,0.12),0.08),length(p-vec2(0.0,-0.19))-0.07);
  if (id == 4) return max(abs(p.y - 0.05*sin(p.x*14.0)) - 0.035, abs(p.x) - 0.18);
  if (id == 5) return abs(length(p)-0.10)-0.03;
  return 100.0;
}
vec3 mouthPaint(vec3 col, vec3 q, float shown) {
  float md = mouthGlyph(q.xy - vec2(0.0, MOUTH_Y), uMouthShape);
  col += uEyeCol * exp(-max(md, 0.0) * 16.0) * 0.20 * uGlow * shown;
  return mix(col, uEyeCol * (1.0 + uGlow * 0.2), (1.0 - smoothstep(0.0, 0.03, md)) * shown);
}
vec3 pillPaint(vec3 base, vec3 q) {
  vec3 col = base;
  for (int side = 0; side < 2; side++) {
    float sx = side == 0 ? -1.0 : 1.0;
    vec2 ep = q.xy - vec2(sx*EYE_AT.x, EYE_AT.y);
    { float ta = sx * uEye.z; float tc = cos(ta), ts = sin(ta); ep = vec2(tc*ep.x - ts*ep.y, ts*ep.x + tc*ep.y); }
    float o = max(0.04, uEye.x * (side == 0 ? uGaze.z : uGaze.w));
    ep -= uGaze.xy * 0.12;
    vec2 es = vec2(ep.x, ep.y / max(0.08, o));
    float pill = roundEye(ep, o);
    float smile = abs(es.y + 0.10 + 0.9*es.x*es.x) - 0.045;
    float d = mix(pill, max(smile, abs(es.x) - 0.20), clamp(uEye.y,0.0,1.0));
    float visible = 1.0-smoothstep(0.0,0.03,d);
    col += uEyeCol * exp(-max(d,0.0)*14.0) * 0.30 * uGlow;
    col = mix(col, uEyeCol * (1.0 + uGlow*0.28), visible);
  }
  return mouthPaint(col, q, uFace.y);
}

#if OTTO_FACES
float glyphSD(vec2 p, int id, float tm) {
  if (id == 1) {
    vec2 a = p - vec2(-0.12, 0.10), b = p - vec2(0.12, 0.10);
    return min(length(a)-0.18, length(b)-0.18);
  }
  if (id == 2) {
    float a = atan(p.y, p.x) + 1.5708;
    float r = length(p);
    float edge = 0.24 + 0.07 * cos(5.0*a);
    return r-edge;
  }
  if (id == 3) return abs(abs(p.x) * 0.55 - p.y) - 0.045;
  if (id == 4) return abs(length(p) - 0.19) - 0.055;
  if (id == 5) return abs(length(p) - (0.03 + 0.035 * mod(tm * 1.6 + atan(p.y,p.x) * 0.3, 4.0))) - 0.035;
  if (id == 6) return length(p) - 0.12;
  if (id == 7) return sdRoundRect2(p, vec2(0.19,0.045),0.04);
  if (id == 8) return min(sdRoundRect2(p-vec2(0.0,0.04),vec2(0.045,0.19),0.04),sdRoundRect2(p-vec2(0.0,0.13),vec2(0.18,0.045),0.04));
  if (id == 9) return min(abs(length(p-vec2(0.0,-0.01))-0.15)-0.04,sdRoundRect2(p-vec2(0.10,-0.12),vec2(0.05,0.12),0.04));
  if (id == 10) {
    // A battery lying across the screen, full at first, then running down bar by bar.
    float shell = abs(sdRoundRect2(p, vec2(0.36, 0.17), 0.06)) - 0.028;
    float nub = sdRoundRect2(p - vec2(0.42, 0.0), vec2(0.035, 0.07), 0.025);
    float bx = p.x + 0.25;
    float idx = floor(bx / 0.10 + 0.5);
    float bar = sdRoundRect2(vec2(bx - idx * 0.10, p.y), vec2(0.032, 0.095), 0.02);
    if (idx < 0.0 || idx > 5.0 || idx >= 6.0 - mod(floor(tm * 2.0), 7.0)) bar = 100.0;
    return min(min(shell, nub), bar);
  }
  if (id == 11) return min(length(p-vec2(0.0,0.12))-0.11,sdRoundRect2(p-vec2(0.0,-0.12),vec2(0.035,0.12),0.03));
  if (id == 12) return min(length(p-vec2(-0.02,0.08))-0.12,sdRoundRect2(p-vec2(0.10,-0.06),vec2(0.035,0.16),0.03));
  if (id == 13) return abs(max(abs(p.x),abs(p.y))-0.15)-0.045+0.02*sin(tm*15.0+floor(p.x*10.0));
  if (id == 14) return min(min(length(p-vec2(-0.13,0.0)),length(p)),length(p-vec2(0.13,0.0)))-0.055;
  if (id == 15) return abs(p.x+p.y)-0.055;
  if (id == 16) return abs(p.y + 0.16 + 0.5*p.x*p.x)-0.04;
  if (id == 17) return min(abs(p.x)-0.04, abs(p.y)-0.04);
  return sdRoundRect2(p,vec2(0.17,0.17),0.06);
}
vec3 facePaint(vec3 base, vec3 q) {
  vec3 col = base;
  for (int side = 0; side < 2; side++) {
    float sx = side == 0 ? -1.0 : 1.0;
    vec2 ep = q.xy - vec2(sx*EYE_AT.x, EYE_AT.y);
    { float ta = sx * uEye.z; float tc = cos(ta), ts = sin(ta); ep = vec2(tc*ep.x - ts*ep.y, ts*ep.x + tc*ep.y); }
    float o = max(0.04, uEye.x * (side == 0 ? uGaze.z : uGaze.w));
    ep -= uGaze.xy * 0.12;
    vec2 es = vec2(ep.x, ep.y / max(0.08, o));
    int gid = side == 0 ? uGlyphL : uGlyphR;
    float pill = roundEye(ep, o);
    float smile = max(abs(es.y + 0.10 + 0.9*es.x*es.x) - 0.045, abs(es.x) - 0.20);
    float d = gid == 0 ? mix(pill,smile,clamp(uEye.y,0.0,1.0)) : glyphSD(gid == 10 ? q.xy - vec2(0.0, EYE_AT.y - 0.04) : es,gid,uEffects.y);
    float visible = 1.0-smoothstep(0.0,0.03,d);
    visible *= uFace.x;
    col += uEyeCol * exp(-max(d,0.0)*14.0) * 0.30 * uGlow * uFace.x;
    col = mix(col, uEyeCol * (1.0 + uGlow*0.28), visible);
    float blush = 1.0-smoothstep(0.02,0.07,abs(length(q.xy-vec2(sx*0.74,-0.20))-0.09));
    col = mix(col, vec3(0.92,0.38,0.55), blush*uFace.z*0.55);
  }
  for (int i = 0; i < 5; i++) {
    float x = (float(i)-2.0)*0.105;
    float h = 0.03 + uMouth[i]*0.15;
    float bar = sdRoundRect2(q.xy-vec2(x,MOUTH_Y-0.06),vec2(0.025,h),0.022);
    float on = 1.0-smoothstep(0.0,0.035,bar);
    col = mix(col, uEyeCol, on*uMouthOn);
  }
  col = mouthPaint(col, q, (1.0-uMouthOn)*uFace.y);
  float drop = 1.0-smoothstep(0.02,0.08,length(q.xy-vec2(0.86,0.46+0.08*sin(uEffects.y*2.0)))-0.07);
  col = mix(col, vec3(0.46,0.82,1.0), drop*uFace.w*0.8);
  float tearLine = abs(abs(q.x)-EYE_AT.x)-0.025;
  float tear = (1.0-smoothstep(0.0,0.03,tearLine))*(1.0-smoothstep(EYE_AT.y-0.30,EYE_AT.y-0.15,q.y))*uEffects.x;
  col = mix(col, vec3(0.34,0.75,1.0), tear*0.8);
  return col;
}
#endif

// OTTO_PROPS_FUNCTIONS
void main() {
  vec2 p = (vUv*2.0-1.0);
  p.x *= uRes.x/uRes.y;
  p *= 3.25;
  vec3 ro = vec3(0.0,0.05,7.4);
  vec3 rd = normalize(vec3(p,-7.4));
  float t = 0.0;
  float mat = 0.0;
  for (int i = 0; i < 104; i++) {
    vec3 pos = ro + rd*t;
    vec2 h = sceneD(pos, true);
    if (h.x < 0.0015) { mat = h.y; break; }
    t += max(0.003, h.x*0.82);
    if (t > 12.0) break;
  }
  vec3 bg = mix(uBgBot, uBgTop, smoothstep(0.0,1.0,vUv.y));
  vec2 gq = vec2(p.x*1.05,(p.y+2.03)*8.0);
  float ground = exp(-dot(gq,gq)*uShadowDepth*0.016);
  if (mat < 0.5) {
    float alpha = ground*0.50;
    vec3 shadowed = mix(bg,uShadowCol,alpha);
    fragColor = vec4(uTransparent > 0.5 ? uShadowCol : shadowed,uTransparent > 0.5 ? alpha : 1.0);
    return;
  }
  vec3 hit = ro + rd*t;
  vec3 n = normalAt(hit);
  vec3 albedo = uClay;
  vec3 hq = headSpace(bodySpace(hit));
  // The head shell is a touch lighter than the body; the frame and ears a light grey, both mixed from the clay.
  vec3 shellCol = mix(uClay, vec3(1.0), 0.10);
  vec3 frameCol = mix(uClay, vec3(1.0), 0.42);
  vec3 screenCol = mix(uVisor, vec3(0.24, 0.16, 0.09), uWarm);
  if (mat > 1.5 && mat < 2.5) albedo = screenCol;
  if (mat > 2.5 && mat < 4.5) albedo = shellCol;
  if (mat > 4.5) albedo = frameCol; // the frame and ears (5), and the hands and feet (6)
  vec3 lightDir = normalize(vec3(0.50,0.80,0.75));
  float wrap = clamp(dot(n,lightDir)*0.6+0.4,0.0,1.0);
  float shadow = softShadow(hit+n*0.012,lightDir);
  float ao = calcAO(hit,n);
  float sky = 0.5+0.5*n.y;
  float rim = pow(1.0-max(dot(n,-rd),0.0),3.0);
  vec3 col = albedo*(0.22+0.14*sky+0.66*wrap*mix(0.60,1.0,shadow))*ao;
  float spec = max(dot(reflect(-lightDir,n),-rd),0.0);
  col += albedo*rim*0.22 + pow(spec,18.0)*0.10 + pow(spec,5.0)*0.035;
  if (mat > 1.5 && mat < 2.5) {
    // The screen is glossy and darker than the clay around it.
    col = screenCol*(0.62+0.30*wrap) + pow(spec,40.0)*0.12;
    col += vec3(0.035) * smoothstep(0.2, 1.0, (hq.y - VISOR_AT.y) / VISOR_R.y);
#if OTTO_FACES
    col = facePaint(col,hq);
#else
    col = pillPaint(col,hq);
#endif
  }
  // A smooth dark groove where the screen meets the shell hides the step between the two surfaces.
  // The screen darkens a little where it meets the frame.
  if (mat > 1.5 && mat < 2.5) col *= mix(0.55, 1.0, smoothstep(0.0, 0.08, -windowSD(hq)));
  // OTTO_PROPS_MARCH
  // OTTO_PROPS_SHADE
  col = pow(max(col,vec3(0.0)),vec3(0.94));
  fragColor = vec4(col,1.0);
}
`

/** The face program adds glyphs and effects; the wardrobe program adds its own independent SDF pass. */
export function fragSource(faces: boolean, props = false): string {
  let source = FRAGMENT_SHADER.replace('#version 300 es\n', '#version 300 es\n#define OTTO_FACES ' + (faces ? '1' : '0') + '\n')
  if (props) for (const [anchor, code] of PROPS_PATCHES) source = source.replace(anchor, code)
  return source
}

/** 0 is the base program, 1 adds faces, 2 adds faces and wardrobe geometry. */
export function shaderVariant(control: ClayControlLike | null | undefined): 0 | 1 | 2 {
  if (!control) return 0
  if (control.propEyes > 0 || control.propHead > 0 || control.propNeck > 0) return 2
  // The plain program draws the round eyes and the two quiet resting mouths (smile, flat); the rest needs the faces one.
  return (control.mouthOn ?? 0) > 0 || control.glyphL > 0 || control.glyphR > 0 || control.mouthShape > 2 ||
    control.blush > 0 || control.sweat > 0 || control.tear > 0 || control.glyphFade < 1 ? 1 : 0
}

type ClayControlLike = {
  mouthOn?: number; glyphL: number; glyphR: number; mouthShape: number; blush: number; sweat: number; tear: number;
  glyphFade: number; mouthFade?: number; propEyes: number; propHead: number; propNeck: number;
}
