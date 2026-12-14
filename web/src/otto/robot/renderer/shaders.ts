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
    float bridge = length((q.xy - vec2(0.0, EYE_AT.y + 0.03)) * vec2(1.0, 1.5)) - 0.055;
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
    frame = max(frame, abs(q.z - 1.02) - 0.045);
    d = min(d, frame * HEAD_SCALE / max(uPop.x, 0.08));
  }
  if (uProp.y > 0.5 && uPop.y > 0.001) {
    int headId = int(uProp.y + 0.5);
    float hat = 1000.0;
    vec3 h = q;
    h.y -= 1.14;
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
    vec3 n = p - vec3(0.0, -0.84, 0.36);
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
  p.x *= 1.0 + uSquash;
  p.y *= 1.0 - uSquash;
  return p;
}
// Head units: the head is drawn 1.15 times larger than its own coordinates, so the face and the wardrobe keep
// their numbers when the head's size changes. HEAD_SCALE turns a head-space distance back into a world distance.
const float HEAD_SCALE = 1.10;
const vec2 EYE_AT = vec2(0.28, -0.22);
const vec2 VISOR_AT = vec2(0.0, -0.14);
const vec2 VISOR_R = vec2(0.92, 0.76);
const float VISOR_ROUND = 0.40;
vec3 headSpace(vec3 p) {
  vec3 q = p - vec3(0.0, 0.50, 0.0);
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
// Otto's own design: a soft rounded-cube head with a tall forehead and a wide rounded-rectangle screen set into its
// face, round ear discs with a light ring, a collar ring at the neck, a pebble body with a chest light, two small
// feet and mitten arms.
float windowSD(vec3 q) { return sdRoundRect2(q.xy - VISOR_AT, VISOR_R, VISOR_ROUND); }
vec2 head(vec3 p, bool fine) {
  vec3 q = headSpace(p);
  float shell = sdRoundBox(q, vec3(0.92, 0.78, 0.60), 0.40);
  float window = max(windowSD(q), 0.70 - q.z);
  shell = smaxK(shell, -window, 0.06);
  vec2 vn = (q.xy - VISOR_AT) / VISOR_R;
  float screen = max(max(sdRoundRect2(q.xy - VISOR_AT, VISOR_R - 0.05, VISOR_ROUND - 0.03), q.z - (0.80 - 0.07 * dot(vn, vn))), -q.z - 0.20);
  vec3 e = vec3(abs(q.x) - 1.30, q.y + 0.02, q.z);
  vec2 disc = vec2(length(e.yz) - 0.22, abs(e.x) - 0.04);
  float ear = length(max(disc, 0.0)) + min(max(disc.x, disc.y), 0.0) - 0.09;
  vec2 d = opU(vec2(shell, 1.0), vec2(screen, 2.0));
  d = opU(d, vec2(ear, 3.0));
  d.x *= HEAD_SCALE;
  return d;
}
vec2 sceneD(vec3 ps, bool fine) {
  vec3 p = bodySpace(ps);
  vec2 d = head(p, fine);
  float sway = sin(uTime * 7.0) * clamp(abs(uWalk) * 0.025, 0.0, 0.08);
  vec3 b = p - vec3(0.0, -1.30, 0.0);
  b = rotZ(b, sway * 0.5);
  b.x *= 1.0 - 0.10 * (b.y + 0.2);
  float torso = sdRoundBox(b, vec3(0.26, 0.30, 0.16), 0.27);
  float footL = sdEllipsoid(b - vec3(-0.24, -0.60 + max(sway, 0.0) * 0.8, 0.07), vec3(0.20, 0.13, 0.25));
  float footR = sdEllipsoid(b - vec3( 0.24, -0.60 + max(-sway, 0.0) * 0.8, 0.07), vec3(0.20, 0.13, 0.25));
  torso = sminK(torso, min(footL, footR), 0.05);
  d = opU(d, vec2(torso, 1.0));
  float collar = length(vec2(length(p.xz * vec2(1.0, 1.25)) - 0.28, p.y + 0.80)) - 0.075;
  d = opU(d, vec2(collar, 3.0));
  vec3 leftRoot = vec3(-0.52, -1.08, 0.02);
  vec3 rightRoot = vec3(0.52, -1.08, 0.02);
  vec3 leftEnd = leftRoot + rotZ(vec3(-0.10, -0.22, 0.0), uLimbs.x);
  vec3 rightEnd = rightRoot + rotZ(vec3(0.10, -0.22, 0.0), -uLimbs.z);
  leftEnd.y -= uLimbs.y * 0.10;
  rightEnd.y -= uLimbs.w * 0.10;
  float arms = min(sdCapsule(p, leftRoot, leftEnd, 0.11), sdCapsule(p, rightRoot, rightEnd, 0.11));
  arms = sminK(arms, min(length(p - leftEnd) - 0.15, length(p - rightEnd) - 0.15), 0.06);
  d = opU(d, vec2(arms, 1.0));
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

vec3 pillPaint(vec3 base, vec3 q) {
  vec3 col = base;
  for (int side = 0; side < 2; side++) {
    float sx = side == 0 ? -1.0 : 1.0;
    vec2 ep = q.xy - vec2(sx*EYE_AT.x, EYE_AT.y);
    ep.x *= 1.0 + uEye.z * sx;
    ep.y /= max(0.08, uEye.x * (side == 0 ? uGaze.z : uGaze.w));
    ep -= uGaze.xy * 0.12;
    float pill = sdRoundRect2(ep, vec2(0.17,0.17),0.06);
    float smile = abs(ep.y + 0.10 + 0.9*ep.x*ep.x) - 0.045;
    float d = mix(pill, smile, clamp(uEye.y,0.0,1.0));
    float visible = 1.0-smoothstep(0.0,0.03,d);
    col += uEyeCol * exp(-max(d,0.0)*14.0) * 0.30 * uGlow;
    col = mix(col, uEyeCol * (1.0 + uGlow*0.28), visible);
  }
  return col;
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
  if (id == 10) return min(sdRoundRect2(p,vec2(0.16,0.22),0.045),abs(p.x-0.20)-0.035);
  if (id == 11) return min(length(p-vec2(0.0,0.12))-0.11,sdRoundRect2(p-vec2(0.0,-0.12),vec2(0.035,0.12),0.03));
  if (id == 12) return min(length(p-vec2(-0.02,0.08))-0.12,sdRoundRect2(p-vec2(0.10,-0.06),vec2(0.035,0.16),0.03));
  if (id == 13) return abs(max(abs(p.x),abs(p.y))-0.15)-0.045+0.02*sin(tm*15.0+floor(p.x*10.0));
  if (id == 14) return min(min(length(p-vec2(-0.13,0.0)),length(p)),length(p-vec2(0.13,0.0)))-0.055;
  if (id == 15) return abs(p.x+p.y)-0.055;
  if (id == 16) return abs(p.y + 0.16 + 0.5*p.x*p.x)-0.04;
  if (id == 17) return min(abs(p.x)-0.04, abs(p.y)-0.04);
  return sdRoundRect2(p,vec2(0.17,0.17),0.06);
}
float mouthGlyph(vec2 p, int id) {
  if (id == 1) return abs(p.y + 0.10 + 0.65*p.x*p.x) - 0.035;
  if (id == 2) return abs(p.y) - 0.035;
  if (id == 3) return min(sdRoundRect2(p-vec2(0.0,-0.06),vec2(0.10,0.12),0.08),length(p-vec2(0.0,-0.19))-0.07);
  if (id == 4) return abs(p.y - 0.05*sin(p.x*14.0)) - 0.04;
  if (id == 5) return abs(length(p)-0.13)-0.035;
  return 100.0;
}
vec3 facePaint(vec3 base, vec3 q) {
  vec3 col = base;
  for (int side = 0; side < 2; side++) {
    float sx = side == 0 ? -1.0 : 1.0;
    vec2 ep = q.xy - vec2(sx*EYE_AT.x, EYE_AT.y);
    ep.x *= 1.0 + uEye.z * sx;
    ep.y /= max(0.08, uEye.x * (side == 0 ? uGaze.z : uGaze.w));
    ep -= uGaze.xy * 0.12;
    int gid = side == 0 ? uGlyphL : uGlyphR;
    float pill = sdRoundRect2(ep,vec2(0.17,0.17),0.06);
    float smile = abs(ep.y + 0.10 + 0.9*ep.x*ep.x) - 0.045;
    float d = gid == 0 ? mix(pill,smile,clamp(uEye.y,0.0,1.0)) : glyphSD(ep,gid,uEffects.y);
    float visible = 1.0-smoothstep(0.0,0.03,d);
    visible *= uFace.x;
    col += uEyeCol * exp(-max(d,0.0)*14.0) * 0.30 * uGlow * uFace.x;
    col = mix(col, uEyeCol * (1.0 + uGlow*0.28), visible);
    float blush = 1.0-smoothstep(0.02,0.07,abs(length(q.xy-vec2(sx*0.64,-0.52))-0.11));
    col = mix(col, vec3(0.92,0.38,0.55), blush*uFace.z*0.55);
  }
  for (int i = 0; i < 5; i++) {
    float x = (float(i)-2.0)*0.105;
    float h = 0.03 + uMouth[i]*0.15;
    float bar = sdRoundRect2(q.xy-vec2(x,-0.62),vec2(0.025,h),0.022);
    float on = 1.0-smoothstep(0.0,0.035,bar);
    col = mix(col, uEyeCol, on*uMouthOn);
  }
  vec2 mp = q.xy - vec2(0.0,-0.62);
  float rest = 1.0-smoothstep(0.005,0.04,mouthGlyph(mp,uMouthShape));
  col = mix(col, uEyeCol, rest*(1.0-uMouthOn)*uFace.y);
  float drop = 1.0-smoothstep(0.02,0.08,length(q.xy-vec2(0.70,0.25+0.08*sin(uEffects.y*2.0)))-0.07);
  col = mix(col, vec3(0.46,0.82,1.0), drop*uFace.w*0.8);
  float tearLine = abs(q.x-0.40)-0.025;
  float tear = (1.0-smoothstep(0.0,0.03,tearLine))*smoothstep(-0.95,-0.45,q.y)*uEffects.x;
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
  if (mat > 1.5 && mat < 2.5) albedo = uVisor;
  if (mat > 2.5) albedo = uClay*0.62;
  vec3 lightDir = normalize(vec3(0.50,0.80,0.75));
  float wrap = clamp(dot(n,lightDir)*0.6+0.4,0.0,1.0);
  float shadow = softShadow(hit+n*0.012,lightDir);
  float ao = calcAO(hit,n);
  float sky = 0.5+0.5*n.y;
  float rim = pow(1.0-max(dot(n,-rd),0.0),3.0);
  vec3 col = albedo*(0.22+0.14*sky+0.66*wrap*mix(0.60,1.0,shadow))*ao;
  col += albedo*rim*0.18 + pow(max(dot(reflect(-lightDir,n),-rd),0.0),18.0)*0.06;
  if (mat > 2.5 && abs(hq.x) > 1.2) {
    vec3 e = vec3(abs(hq.x) - 1.30, hq.y + 0.02, hq.z);
    float ring = 1.0 - smoothstep(0.015, 0.045, abs(length(e.yz) - 0.15));
    col = mix(col, uEyeCol * (0.7 + 0.4 * uGlow), ring * smoothstep(0.08, 0.12, e.x));
  }
  if (mat > 0.5 && mat < 1.5 && hit.y < -0.75 && hit.y > -1.75) {
    vec3 bq = bodySpace(hit) - vec3(0.0, -1.18, 0.0);
    float lamp = length(bq.xy) - 0.075;
    float lit = (1.0 - smoothstep(0.0, 0.02, lamp)) * smoothstep(0.2, 0.4, n.z);
    col += uEyeCol * exp(-max(lamp, 0.0) * 22.0) * 0.18 * uGlow * smoothstep(0.2, 0.4, n.z);
    col = mix(col, uEyeCol * (0.85 + 0.3 * uGlow), lit);
  }
  if (mat > 1.5 && mat < 2.5) {
    // The screen is glossy and darker than the clay around it.
    col = uVisor*(0.62+0.30*wrap) + pow(max(dot(reflect(-lightDir,n),-rd),0.0),40.0)*0.10;
#if OTTO_FACES
    col = facePaint(col,hq);
#else
    col = pillPaint(col,hq);
#endif
  }
  // A smooth dark groove where the screen meets the shell hides the step between the two surfaces.
  if (hq.z > 0.45 && mat < 2.5) col *= mix(0.45, 1.0, smoothstep(0.0, 0.06, abs(windowSD(hq))));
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
  return (control.mouthOn ?? 0) > 0 || control.glyphL > 0 || control.glyphR > 0 || control.mouthShape > 0 ||
    control.blush > 0 || control.sweat > 0 || control.tear > 0 ||
    control.glyphFade < 1 || (control.mouthFade ?? 1) < 1 ? 1 : 0
}

type ClayControlLike = {
  mouthOn?: number; glyphL: number; glyphR: number; mouthShape: number; blush: number; sweat: number; tear: number;
  glyphFade: number; mouthFade?: number; propEyes: number; propHead: number; propNeck: number;
}
