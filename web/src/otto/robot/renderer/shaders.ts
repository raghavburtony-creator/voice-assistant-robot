// Otto's WebGL 2 programs (D-42). Three small passes, all written for Otto, no 3D library:
//   backdrop  a full-screen triangle: the background gradient and Otto's soft shadow on the floor
//   mesh      Otto's body, drawn part by part from the shapes in model.ts: soft clay, a rim light, and his face on the
//             screen (the plain program draws the resting eyes and mouths; the faces program adds glyphs and effects)
//   props     what he wears, ray-marched against the head and neck only while something is worn (variant 2)
// Positions are in scene units: the camera sits at (0, 0.05, 7.4) looking down -z, as the earlier renderer's did.

const GLSL_COMMON = String.raw`
float sdRoundRect2(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float smaxK(float a, float b, float k) { float h = clamp(0.5 - 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) + k*h*(1.0 - h); }
float sminK(float a, float b, float k) { float h = clamp(0.5 + 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0 - h); }
// Soft shadow and occlusion from a sphere (the head and the body stand in for themselves).
float sphShadow(vec3 ro, vec3 rd, vec4 s) {
  vec3 oc = ro - s.xyz;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - s.w*s.w;
  float h = b*b - c;
  float d = sqrt(max(0.0, s.w*s.w - h)) - s.w;
  float t = -b - sqrt(max(h, 0.0));
  return t < 0.0 ? 1.0 : smoothstep(0.0, 1.0, 1.6*d/t);
}
float sphOcclusion(vec3 p, vec3 n, vec4 s) {
  vec3 di = s.xyz - p;
  float l = length(di);
  float h = l / s.w;
  return clamp(max(0.0, dot(n, di / l)) / (h*h), 0.0, 1.0);
}
// The clay: a wrapped key light with soft shadows, sky and floor fill, a broad gentle sheen, and a cool rim light from
// behind that keeps his dark edges apart from the background.
uniform vec4 uOcc[3];
uniform float uGround;
vec3 clayLight(vec3 albedo, vec3 n, vec3 p, vec3 v, vec3 occOn, float sheen) {
  vec3 L = normalize(vec3(0.50, 0.80, 0.75));
  float wrap = clamp(dot(n, L)*0.55 + 0.45, 0.0, 1.0);
  float sh = 1.0, ao = 1.0;
  for (int i = 0; i < 3; i++) {
    if (occOn[i] < 0.5) continue;
    sh = min(sh, sphShadow(p + n*0.01, L, uOcc[i]));
    ao *= 1.0 - 0.55*sphOcclusion(p, n, uOcc[i]);
  }
  // Near the floor: darker underneath, as the floor holds the light back.
  float lift = p.y - uGround;
  ao *= mix(0.55, 1.0, smoothstep(0.0, 0.45, lift + 0.25*max(n.y, 0.0)));
  float sky = 0.5 + 0.5*n.y;
  vec3 col = albedo*(0.20 + 0.15*sky + 0.05*(1.0 - sky) + 0.72*wrap*mix(0.52, 1.0, sh))*ao;
  vec3 hv = normalize(L + v);
  float nh = max(dot(n, hv), 0.0);
  col += (pow(nh, 30.0)*0.09 + pow(nh, 7.0)*0.03)*sheen*mix(0.35, 1.0, sh)*ao;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  vec3 R = normalize(vec3(-0.65, 0.45, -0.60));
  col += vec3(0.72, 0.80, 0.95)*fres*smoothstep(-0.25, 0.6, dot(n, R))*0.34*ao;
  col += albedo*fres*0.14*ao;
  return col;
}
`

export const MESH_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = uNormalMat * aNormal;
  vLocal = aPos;
  gl_Position = uViewProj * w;
}
`

export const FULLSCREEN_VERTEX = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`

/** The floor: the background gradient, and his shadow — a soft pool under him and a darker touch under each foot. */
export const BACKDROP_FRAGMENT = String.raw`#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uRes;
uniform vec3 uBgTop;
uniform vec3 uBgBot;
uniform vec3 uShadowCol;
uniform float uTransparent;
uniform float uShadowDepth;
uniform float uGround;
uniform vec2 uShadowAt;
uniform float uAir;
uniform vec3 uFeet[2];
void main() {
  vec2 p = (vUv*2.0 - 1.0);
  p.x *= uRes.x/uRes.y;
  p *= 3.25;
  vec3 ro = vec3(0.0, 0.05, 7.4);
  vec3 rd = normalize(vec3(p, -7.4));
  vec3 bg = mix(uBgBot, uBgTop, smoothstep(0.0, 1.0, vUv.y));
  float alpha = 0.0;
  if (rd.y < 0.0) {
    vec3 g = ro + rd*((uGround - ro.y)/rd.y);
    float c = uShadowDepth*0.016;
    vec2 d = g.xz - uShadowAt;
    float pool = exp(-c*(d.x*d.x*1.1 + d.y*d.y*5.2)) / (1.0 + 1.6*uAir);
    float touch = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 f = g.xz - uFeet[i].xy;
      touch += exp(-(f.x*f.x + f.y*f.y*0.7)/0.034) * (1.0 - smoothstep(0.0, 0.35, uFeet[i].z));
    }
    alpha = clamp(pool*0.48 + touch*0.30, 0.0, 0.78);
  }
  fragColor = uTransparent > 0.5 ? vec4(uShadowCol, alpha) : vec4(mix(bg, uShadowCol, alpha), 1.0);
}
`

// The face, drawn on the screen in the old visor's units (q, see FACE_MAP in model.ts): two tall oval eyes, a low wide
// smile, glyphs and effects. EYE_AT / MOUTH_Y place them, as on Raghav's sheet: the eyes just under the screen's middle; the screen fills about (0, -0.04) +- (1.19, 0.77).
const FACE_GLSL = String.raw`
const vec2 EYE_AT = vec2(0.56, -0.10);
const vec2 EYE_R = vec2(0.16, 0.25);
const float MOUTH_Y = -0.46;
const vec2 VISOR_AT = vec2(0.0, -0.04);
const vec2 VISOR_R = vec2(1.19, 0.766);
uniform vec3 uEyeCol;
uniform vec3 uVisor;
uniform float uGlow;
uniform float uWarm;
uniform vec4 uEye;
uniform vec4 uGaze;
uniform vec4 uFace;
uniform vec2 uEffects;
uniform int uGlyphL;
uniform int uGlyphR;
uniform int uMouthShape;
uniform float uMouth[5];
uniform float uMouthOn;
// How far inside the screen's rounded edge a point is (q units, + inside).
float windowSD(vec2 p) {
  vec2 a = abs(p - VISOR_AT) / VISOR_R;
  float s = pow(pow(a.x, 4.2) + pow(a.y, 4.2), 1.0/4.2);
  return (1.0 - s) * VISOR_R.y;
}
// A tall oval eye; below half open its upper lid comes down over it, so a tired or doubtful eye keeps a flat top.
float ovalEye(vec2 ep, float o) {
  float s = max(0.55, o);
  vec2 sp = vec2(ep.x * (EYE_R.y / EYE_R.x), ep.y / s);
  float lid = EYE_R.y * (2.0 * clamp(o / 0.55, 0.0, 1.0) - 1.0);
  return max(length(sp) - EYE_R.y, (sp.y - lid) * s) * 0.8;
}
// The happy closed eye: a soft upturned arc.
float joyEye(vec2 es) {
  float x = clamp(es.x, -0.15, 0.15);
  return length(es - vec2(x, 0.02 - 2.4*x*x)) - 0.042;
}
// The resting mouths: 1 a wide smile, 2 a short flat line, 3 a tongue, 4 a wobble, 5 an "o".
float smileArc(vec2 p, float w, float rise, float th) {
  float x = clamp(p.x, -w, w);
  return length(p - vec2(x, rise*(x*x)/(w*w) - rise*0.35)) - th;
}
float mouthGlyph(vec2 p, int id) {
  if (id == 1) return smileArc(p, 0.21, 0.09, 0.034);
  if (id == 2) return sdRoundRect2(p, vec2(0.13, 0.028), 0.028);
  if (id == 3) return min(smileArc(p - vec2(0.0, 0.03), 0.19, 0.08, 0.032), length(p - vec2(0.03, -0.06)) - 0.065);
  if (id == 4) return max(abs(p.y - 0.045*sin(p.x*15.0)) - 0.032, abs(p.x) - 0.19);
  if (id == 5) return abs(length(p / vec2(0.9, 1.1)) - 0.09) - 0.03;
  return 100.0;
}
float aaw(vec2 q) { return max(0.022, 1.4*fwidth(q.x)); }
vec3 glowMix(vec3 col, float d, float shown, float aa) {
  col += uEyeCol*(exp(-max(d, 0.0)*12.0)*0.42 + exp(-max(d, 0.0)*4.5)*0.14)*uGlow*shown;
  return mix(col, uEyeCol*(1.0 + uGlow*0.28), (1.0 - smoothstep(-0.25*aa, aa, d))*shown);
}
vec3 mouthPaint(vec3 col, vec2 q, float shown, float aa) {
  if (shown < 0.001) return col;
  return glowMix(col, mouthGlyph(q - vec2(0.0, MOUTH_Y), uMouthShape), shown, aa);
}
vec2 eyeLocal(vec2 q, float sx, out float o) {
  vec2 ep = q - vec2(sx*EYE_AT.x, EYE_AT.y);
  float ta = sx * uEye.z; float tc = cos(ta), ts = sin(ta);
  ep = vec2(tc*ep.x - ts*ep.y, ts*ep.x + tc*ep.y);
  o = max(0.04, uEye.x * (sx < 0.0 ? uGaze.z : uGaze.w));
  return ep - uGaze.xy * 0.12;
}
#if OTTO_FACES
float glyphSD(vec2 p, int id, float tm) {
  if (id == 1) {
    vec2 a = p - vec2(-0.12, 0.10), b = p - vec2(0.12, 0.10);
    return min(length(a)-0.18, length(b)-0.18);
  }
  if (id == 2) {
    float a = atan(p.y, p.x) + 1.5708;
    return length(p) - (0.24 + 0.07 * cos(5.0*a));
  }
  // The line glyphs end in round caps, so they read as eyes, not as lines across the screen.
  if (id == 3) return max(abs(abs(p.x) * 0.55 - p.y) - 0.045, abs(p.x) - 0.22);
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
  if (id == 15) return max(abs(p.x+p.y)-0.055, abs(p.x-p.y)-0.30);
  if (id == 16) return max(abs(p.y + 0.16 + 0.5*p.x*p.x)-0.04, abs(p.x)-0.24);
  if (id == 17) return max(min(abs(p.x)-0.04, abs(p.y)-0.04), length(p)-0.20);
  return sdRoundRect2(p,vec2(0.17,0.17),0.06);
}
#endif
vec3 facePaint(vec3 base, vec2 q) {
  vec3 col = base;
  float aa = aaw(q);
  for (int side = 0; side < 2; side++) {
    float sx = side == 0 ? -1.0 : 1.0;
    float o;
    vec2 ep = eyeLocal(q, sx, o);
    vec2 es = vec2(ep.x, ep.y / max(0.08, o));
    float d = mix(ovalEye(ep, o), joyEye(es), clamp(uEye.y, 0.0, 1.0));
    float shown = 1.0;
#if OTTO_FACES
    int gid = side == 0 ? uGlyphL : uGlyphR;
    // The slant mirrors across the face, so both brows angle down toward the middle.
    vec2 gp = gid == 15 ? vec2(-sx*es.x, es.y) : es;
    if (gid != 0) d = glyphSD(gid == 10 ? q - vec2(0.0, EYE_AT.y - 0.04) : gp, gid, uEffects.y);
    shown = uFace.x;
    float blush = 1.0 - smoothstep(0.02, 0.07, abs(length(q - vec2(sx*0.70, EYE_AT.y - 0.30)) - 0.09));
    col = mix(col, vec3(0.92, 0.38, 0.55), blush*uFace.z*0.55);
#endif
    col = glowMix(col, d, shown, aa);
  }
#if OTTO_FACES
  for (int i = 0; i < 5; i++) {
    float x = (float(i) - 2.0)*0.105;
    float h = 0.03 + uMouth[i]*0.15;
    float bar = sdRoundRect2(q - vec2(x, MOUTH_Y), vec2(0.026, h), 0.024);
    col = mix(col, uEyeCol, (1.0 - smoothstep(0.0, aa, bar))*uMouthOn);
  }
  col = mouthPaint(col, q, (1.0 - uMouthOn)*uFace.y, aa);
  float drop = 1.0 - smoothstep(0.02, 0.08, length(q - vec2(0.80, EYE_AT.y + 0.34 + 0.08*sin(uEffects.y*2.0))) - 0.07);
  col = mix(col, vec3(0.46, 0.82, 1.0), drop*uFace.w*0.8);
  float tearLine = abs(abs(q.x) - EYE_AT.x) - 0.025;
  float tear = (1.0 - smoothstep(0.0, 0.03, tearLine))*(1.0 - smoothstep(EYE_AT.y - 0.34, EYE_AT.y - 0.17, q.y))*uEffects.x;
  col = mix(col, vec3(0.34, 0.75, 1.0), tear*0.8);
#else
  col = mouthPaint(col, q, uFace.y, aa);
#endif
  return col;
}
`

const MESH_FRAGMENT = String.raw`#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
out vec4 fragColor;
uniform vec3 uCam;
uniform vec3 uAlbedo;
uniform int uKind;      // 0 clay, 1 the screen, 2 a joint (darker, a little glossier, like graphite)
uniform vec3 uOccOn;    // which of the occluders shade this part (a part never shades itself)
uniform vec4 uFaceMap;  // the screen: q = (head-frame point - xyz) / w
${GLSL_COMMON}
${FACE_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(uCam - vWorld);
  vec3 col;
  if (uKind == 1) {
    // The screen: dark glass with a soft sky reflection toward the top, the face glowing on it, darker at its rim.
    vec3 q = (vLocal - uFaceMap.xyz) / uFaceMap.w;
    vec3 screenCol = mix(uVisor, vec3(0.24, 0.16, 0.09), uWarm);
    vec3 L = normalize(vec3(0.50, 0.80, 0.75));
    float wrap = clamp(dot(n, L)*0.6 + 0.4, 0.0, 1.0);
    float spec = max(dot(reflect(-L, n), v), 0.0);
    col = screenCol*(0.62 + 0.30*wrap) + pow(spec, 40.0)*0.10;
    col += vec3(0.04)*smoothstep(0.1, 1.0, (q.y - VISOR_AT.y)/VISOR_R.y);
    col = facePaint(col, q.xy);
    col *= mix(0.55, 1.0, smoothstep(0.0, 0.09, windowSD(q.xy)));
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    col += vec3(0.6, 0.66, 0.75)*fres*0.10;
  } else {
    col = clayLight(uAlbedo, n, vWorld, v, uOccOn, 1.0);
    if (uKind == 2) {
      // The joints: a tight highlight, so the balls and rods read as harder parts than the shells round them.
      vec3 hv = normalize(normalize(vec3(0.50, 0.80, 0.75)) + v);
      col += vec3(pow(max(dot(n, hv), 0.0), 50.0)*0.22);
    }
  }
  col = pow(max(col, vec3(0.0)), vec3(0.94));
  fragColor = vec4(col, 1.0);
}
`

/** The mesh program: the plain one draws the resting eyes and the two quiet mouths; `faces` adds glyphs and effects. */
export function meshFragSource(faces: boolean): string {
  return MESH_FRAGMENT.replace('#version 300 es\n', '#version 300 es\n#define OTTO_FACES ' + (faces ? '1' : '0') + '\n')
}

// What he wears, ray-marched in the head's face units (q, as the face) and the neck's (n: tenths of his height, from the
// front of his neck). Every prop is marked with its name; ids follow PROPS in robot.ts (index + 1). Each slot scales
// from its own anchor as it pops in or out (uPop). The space helmet's glass is a sphere drawn over what is behind it.
export const PROPS_FRAGMENT = String.raw`#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uRes;
uniform vec3 uCam;
uniform mat4 uViewProj;
uniform mat4 uHeadInv;  // scene -> head frame (figure units)
uniform mat4 uHeadMat;
uniform mat4 uNeckInv;  // scene -> body frame
uniform vec4 uFaceMap;
uniform vec3 uNeckAt;   // the neck anchor in the body frame
uniform float uUnit;    // scene units per figure unit
uniform vec3 uProp;
uniform vec3 uPop;
uniform vec3 uTips[2];  // the antenna tips, in q
uniform int uHelmet;
${GLSL_COMMON}
const vec2 EYE_AT = vec2(0.56, -0.10);
float sdBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float sdEll(vec3 p, vec3 r) { float k0 = length(p/r); float k1 = length(p/(r*r)); return k0*(k0 - 1.0)/max(k1, 1e-4); }
float sdCap(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0); return length(pa - ba*h) - r; }
float sdTorus(vec3 p, vec2 t) { return length(vec2(length(p.xz) - t.x, p.y)) - t.y; }
float sdCyl(vec3 p, float r, float h, float rr) { vec2 d = vec2(length(p.xz) - r + rr, abs(p.y) - h + rr); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rr; }
// A flat 2D shape given thickness along z.
float extrude(float d2, float z, float h) { vec2 w = vec2(d2, abs(z) - h); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)); }
float heart2(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - sqrt(2.0)/4.0;
  vec2 m = 0.5*max(p.x + p.y, 0.0)*vec2(1.0);
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - m, p - m))) * sign(p.x - p.y);
}
vec2 pick(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
vec3 rotYv(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
vec3 rotZv(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x - s*p.y, s*p.x + c*p.y, p.z); }
vec3 rotXv(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }

// Colours: 1 frame black, 2 dark lens, 3 gold, 4 white, 5 red, 6 pink, 7 yellow, 8 blue, 9 brown, 10 near black,
// 11 cyan lens, 12 silver, 13 purple, 14 green, 15 orange, 16 cream, 17 glowing gold.
vec2 eyesProp(vec3 q, int id) {
  vec2 d = vec2(1e3, 0.0);
  vec3 a = q - vec3(-EYE_AT.x, EYE_AT.y, 1.0), b = q - vec3(EYE_AT.x, EYE_AT.y, 1.0);
  // temples: from the outer edge of the frames back to the ears, just above them
  float ty = EYE_AT.y + 0.02;
  float temples = min(sdCap(q, vec3(-0.80, ty, 0.98), vec3(-1.19, ty - 0.04, -0.15), 0.028), sdCap(q, vec3(0.80, ty, 0.98), vec3(1.19, ty - 0.04, -0.15), 0.028));
  // roundGlasses
  if (id == 1) {
    float rims = min(extrude(abs(length(a.xy) - 0.27) - 0.035, a.z, 0.035), extrude(abs(length(b.xy) - 0.27) - 0.035, b.z, 0.035));
    float bridge = sdCap(q, vec3(-0.19, EYE_AT.y + 0.08, 1.01), vec3(0.19, EYE_AT.y + 0.08, 1.01), 0.03);
    // silver, so the rims show against the dark screen
    d = vec2(min(min(rims, bridge), temples), 12.0);
  }
  // sunglasses
  if (id == 2) {
    float la = sdRoundRect2(a.xy, vec2(0.30, 0.22), 0.12), lb = sdRoundRect2(b.xy, vec2(0.30, 0.22), 0.12);
    float rims = min(extrude(abs(la) - 0.03, a.z, 0.04), extrude(abs(lb) - 0.03, b.z, 0.04));
    float bar = sdCap(q, vec3(-0.18, EYE_AT.y + 0.16, 1.02), vec3(0.18, EYE_AT.y + 0.16, 1.02), 0.035);
    d = vec2(min(min(rims, bar), temples), 12.0);
    d = pick(d, vec2(min(extrude(la, a.z, 0.022), extrude(lb, b.z, 0.022)), 2.0));
  }
  // glasses3d
  if (id == 3) {
    float frame = extrude(sdRoundRect2(q.xy - vec2(0.0, EYE_AT.y), vec2(0.86, 0.26), 0.07), q.z - 1.0, 0.03);
    float holes = min(sdRoundRect2(a.xy, vec2(0.29, 0.19), 0.05), sdRoundRect2(b.xy, vec2(0.29, 0.19), 0.05));
    d = vec2(min(max(frame, -extrude(holes, q.z - 1.0, 0.05)), temples), 16.0);
    d = pick(d, vec2(extrude(sdRoundRect2(a.xy, vec2(0.29, 0.19), 0.05), a.z, 0.015), 5.0));
    d = pick(d, vec2(extrude(sdRoundRect2(b.xy, vec2(0.29, 0.19), 0.05), b.z, 0.015), 11.0));
  }
  // monocle
  if (id == 4) {
    d = vec2(extrude(abs(length(b.xy) - 0.29) - 0.04, b.z, 0.04), 3.0);
    // its chain hangs from the rim's lower edge in a loose curve down the screen's side
    vec3 c = q - vec3(EYE_AT.x + 0.20, EYE_AT.y - 0.22, 1.0);
    float t = clamp(-c.y / 0.55, 0.0, 1.0);
    float chain = length(vec2(c.x - (0.22*t - 0.10*t*t), c.z + 0.02)) - 0.016;
    chain = max(chain, max(c.y, -c.y - 0.55));
    d = pick(d, vec2(chain, 3.0));
  }
  // heartGlasses
  if (id == 5) {
    float ha = heart2((a.xy + vec2(0.0, 0.23))/0.44)*0.44, hb = heart2((b.xy + vec2(0.0, 0.23))/0.44)*0.44;
    float rims = min(extrude(abs(ha) - 0.03, a.z, 0.035), extrude(abs(hb) - 0.03, b.z, 0.035));
    float bridge = sdCap(q, vec3(-0.17, EYE_AT.y + 0.10, 1.01), vec3(0.17, EYE_AT.y + 0.10, 1.01), 0.03);
    d = vec2(min(min(rims, bridge), temples), 5.0);
    d = pick(d, vec2(min(extrude(ha, a.z, 0.02), extrude(hb, b.z, 0.02)), 6.0));
  }
  // skiGoggles
  if (id == 6) {
    vec2 g = q.xy - vec2(0.0, EYE_AT.y);
    float lens = sdRoundRect2(g, vec2(0.80, 0.28), 0.26);
    d = vec2(extrude(abs(lens) - 0.05, q.z - 1.0, 0.07), 10.0);
    d = pick(d, vec2(extrude(lens, q.z - 1.02, 0.03), 15.0));
    // the strap wraps round the head
    vec3 s = q - vec3(0.0, EYE_AT.y, -0.14);
    float strap = max(abs(length(s.xz/vec2(1.48, 1.18)) - 1.0)*1.18 - 0.03, abs(s.y) - 0.12);
    strap = max(strap, s.z - 0.85);
    d = pick(d, vec2(strap, 13.0));
  }
  // headsetMic
  if (id == 7) {
    // the band arches over the head from ear to ear, the cups sit on the ears
    vec3 h = q - vec3(0.0, -0.146, -0.19);
    float band = max(abs(length(h.xy/vec2(1.76, 1.43)) - 1.0)*1.43 - 0.07, abs(h.z) - 0.11);
    band = max(band, -h.y);
    vec3 e = vec3(abs(q.x), q.y, q.z) - vec3(1.72, -0.146, -0.19);
    float cup = sdCyl(rotZv(e, 1.5708), 0.44, 0.13, 0.08);
    d = vec2(min(band, cup), 10.0);
    d = pick(d, vec2(sdCyl(rotZv(e - vec3(-0.07, 0.0, 0.0), 1.5708), 0.36, 0.09, 0.07), 12.0));
    // the boom: from the right cup down and forward to beside the mouth
    float boom = sdCap(q, vec3(1.78, -0.26, -0.04), vec3(1.56, -0.62, 0.74), 0.035);
    boom = min(boom, sdCap(q, vec3(1.56, -0.62, 0.74), vec3(0.68, -0.62, 1.04), 0.035));
    d = pick(d, vec2(boom, 1.0));
    d = pick(d, vec2(length(q - vec3(0.60, -0.60, 1.06)) - 0.09, 12.0));
  }
  return d;
}

const vec3 HEAD_TOP = vec3(0.0, 1.14, -0.14); // the crown of the head, in q
const vec3 FLOWER_AT = vec3(1.00, 0.86, 0.88);
vec2 headProp(vec3 q, int id) {
  vec2 d = vec2(1e3, 0.0);
  vec3 h = q - HEAD_TOP;
  // The head is wider (1.43 q) and deeper than it is tall, so the hats that wrap it are stretched to fit; the perched
  // ones (party hat, top hat) only grow a little. Stretching only grows distances, so the march stays safe.
  bool wraps = id == 1 || id == 4 || id == 6 || id == 7 || id == 8;
  float grow = id == 3 || id == 5 ? 1.15 : 1.0;
  h = wraps ? h / vec3(1.36, 1.0, 1.16) : h / grow;
  // gradCap
  if (id == 1) {
    float skull = max(sdEll(h - vec3(0.0, -0.14, 0.0), vec3(0.98, 0.42, 0.88)), -(h.y + 0.02));
    float board = sdBox(h - vec3(0.0, 0.30, 0.0), vec3(1.10, 0.04, 1.05), 0.03);
    d = vec2(min(skull, board), 10.0);
    // the tassel runs from the button to one corner and hangs over the edge
    d = pick(d, vec2(min(length(h - vec3(0.0, 0.36, 0.0)) - 0.07, sdCap(h, vec3(0.0, 0.36, 0.0), vec3(0.90, 0.36, 0.70), 0.022)), 3.0));
    d = pick(d, vec2(sdCap(h, vec3(0.92, 0.33, 0.72), vec3(0.94, -0.10, 0.74), 0.05), 3.0));
  }
  // spaceHelmet
  if (id == 2) {
    // only the collar here; the glass is drawn as its own sphere
    vec3 c = q - vec3(0.0, -1.40, -0.14);
    d = vec2(sdTorus(c, vec2(1.50, 0.15)), 4.0);
    d = pick(d, vec2(sdTorus(c - vec3(0.0, 0.12, 0.0), vec2(1.62, 0.07)), 12.0));
  }
  // partyHat
  if (id == 3) {
    vec3 p = rotZv(h - vec3(0.12, -0.08, 0.0), -0.18);
    float cone = max(length(p.xz) - 0.48*(1.0 - p.y/1.15), max(-p.y, p.y - 1.15)) * 0.86;
    float stripe = fract((p.y + 0.06*atan(p.z, p.x))*3.2);
    d = vec2(cone, stripe < 0.5 ? 6.0 : 8.0);
    d = pick(d, vec2(length(p - vec3(0.0, 1.17, 0.0)) - 0.13, 7.0));
  }
  // crown
  if (id == 4) {
    vec3 c = h - vec3(0.0, -0.20, 0.0);
    float r = length(c.xz/vec2(0.92, 0.84));
    float tri = abs(fract(atan(c.z, c.x)*8.0/6.2831853) - 0.5)*2.0;
    float band = max(abs(r - 1.0)*0.84 - 0.05, max(-c.y, c.y - (0.18 + 0.30*(1.0 - tri))));
    d = vec2(band*0.8, 3.0);
    // a red jewel at the front, blue ones at the sides, gold balls on the points
    d = pick(d, vec2(length(vec3(c.x, c.y - 0.11, c.z - 0.86)) - 0.08, 5.0));
    d = pick(d, vec2(length(vec3(abs(c.x) - 0.94, c.y - 0.11, c.z)) - 0.07, 8.0));
    for (int i = 0; i < 8; i++) {
      float a = 6.2831853*(float(i) + 0.5)/8.0;
      d = pick(d, vec2(length(c - vec3(0.92*cos(a), 0.50, 0.84*sin(a))) - 0.06, 3.0));
    }
  }
  // topHat
  if (id == 5) {
    float crown = sdCyl(h - vec3(0.0, 0.48, 0.0), 0.62, 0.50, 0.06);
    float brim = sdCyl(h - vec3(0.0, 0.02, 0.0), 1.02, 0.035, 0.03);
    d = vec2(min(crown, brim), 10.0);
    d = pick(d, vec2(sdCyl(h - vec3(0.0, 0.16, 0.0), 0.635, 0.10, 0.02), 5.0));
  }
  // beanie
  if (id == 6) {
    vec3 c = h - vec3(0.0, -0.28, 0.0);
    float dome = max(sdEll(c, vec3(1.08, 0.80, 1.00)), -c.y - 0.02);
    float cuff = max(sdEll(c, vec3(1.15, 0.86, 1.07)), max(-c.y - 0.02, c.y - 0.22));
    d = vec2(dome + sin(atan(c.z, c.x)*28.0)*0.008, 14.0);
    d = pick(d, vec2(cuff, 4.0));
    d = pick(d, vec2(length(c - vec3(0.0, 0.92, 0.0)) - 0.20 + 0.02*sin(c.x*30.0)*sin(c.z*30.0), 4.0));
  }
  // chefHat
  if (id == 7) {
    float band = sdCyl(h - vec3(0.0, 0.10, 0.0), 0.78, 0.17, 0.05);
    float puff = sdEll(h - vec3(0.0, 0.62, 0.0), vec3(0.95, 0.42, 0.85));
    for (int i = 0; i < 3; i++) {
      float x = (float(i) - 1.0)*0.48;
      puff = sminK(puff, length(h - vec3(x, i == 1 ? 0.76 : 0.70, 0.02)) - 0.42, 0.12);
    }
    d = vec2(sminK(band, puff, 0.10), 4.0);
  }
  // cowboyHat
  if (id == 8) {
    vec3 c = h - vec3(0.0, 0.04, 0.0);
    float crown = max(sdEll(c - vec3(0.0, 0.26, 0.0), vec3(0.64, 0.38, 0.56)), -c.y + 0.02);
    crown = smaxK(crown, -sdCap(c, vec3(0.0, 0.62, -0.5), vec3(0.0, 0.62, 0.5), 0.07), 0.04);
    // the brim curls up at the sides
    float r = length(c.xz/vec2(1.30, 1.05));
    float curl = 0.30*pow(abs(c.x)/1.30, 3.0);
    float brim = max(abs(c.y - curl) - 0.035, (r - 1.0)*1.05);
    d = vec2(min(crown, brim*0.85), 9.0);
    d = pick(d, vec2(max(sdEll(c - vec3(0.0, 0.10, 0.0), vec3(0.66, 0.10, 0.58)), abs(c.y - 0.10) - 0.07), 10.0));
  }
  // halo
  if (id == 9) {
    vec3 c = rotZv(rotXv(h - vec3(0.0, 0.92, 0.0), 0.16), 0.10);
    d = vec2(sdTorus(c, vec2(0.74, 0.07)), 17.0);
  }
  // antennaBobble
  if (id == 10) {
    for (int i = 0; i < 2; i++) d = pick(d, vec2(length(q - uTips[i]) - 0.16, i == 0 ? 6.0 : 7.0));
  }
  // flower
  if (id == 11) {
    // tucked on the frame's top corner, facing out
    vec3 c = rotZv(rotYv(q - FLOWER_AT, -0.35), -0.35);
    float petals = 1e3;
    for (int i = 0; i < 5; i++) {
      float a = 6.2831853*float(i)/5.0;
      petals = min(petals, sdEll(c - vec3(cos(a), sin(a), 0.0)*0.20, vec3(0.16, 0.16, 0.05)));
    }
    d = vec2(petals, 6.0);
    d = pick(d, vec2(length(c - vec3(0.0, 0.0, 0.04)) - 0.11, 7.0));
  }
  if (id != 2 && id < 9) d.x *= grow;
  return d;
}

vec2 neckProp(vec3 n, int id) {
  vec2 d = vec2(1e3, 0.0);
  // bowTie
  if (id == 1) {
    vec3 b = (n - vec3(0.0, 0.0, 1.52))/1.25;
    float wing = max(abs(b.y) - (0.12 + 0.33*clamp(abs(b.x) - 0.10, 0.0, 1.0)), abs(b.x) - 0.72);
    wing = max(wing, abs(b.z + 0.04*abs(b.x)) - 0.16 + 0.05*abs(b.x));
    d = vec2(sminK(wing*0.8, sdBox(b, vec3(0.14, 0.15, 0.20), 0.08), 0.06)*1.25, 5.0);
  }
  // scarf
  if (id == 2) {
    float e = (length(n.xz/vec2(2.08, 1.52)) - 1.0)*1.52;
    float ring = length(vec2(e, n.y)) - 0.30;
    // its tail hangs down the front, off to one side
    float tail = sdBox(rotZv(n - vec3(0.62, -0.85, 1.64), 0.12), vec3(0.24, 0.80, 0.08), 0.07);
    float stripes = fract((n.x*0.6 + n.y)*2.2);
    d = vec2(min(ring, tail), stripes < 0.5 ? 5.0 : 4.0);
  }
  return d;
}

vec3 toQ(vec3 w) { return ((uHeadInv * vec4(w, 1.0)).xyz - uFaceMap.xyz) / uFaceMap.w; }
vec3 toN(vec3 w) { return ((uNeckInv * vec4(w, 1.0)).xyz - uNeckAt) * 10.0; }
// Each slot shrinks toward its own anchor as it pops (in q, or n); distances come back in scene units.
vec2 scene(vec3 w) {
  vec2 d = vec2(1e3, 0.0);
  float qs = uFaceMap.w * uUnit;
  if (uProp.x > 0.5 && uPop.x > 0.001) {
    vec3 q = toQ(w), at = vec3(0.0, EYE_AT.y, 0.95);
    vec2 e = eyesProp(at + (q - at)/uPop.x, int(uProp.x + 0.5));
    d = pick(d, vec2(e.x*uPop.x*qs, e.y));
  }
  if (uProp.y > 0.5 && uPop.y > 0.001) {
    int id = int(uProp.y + 0.5);
    vec3 q = toQ(w);
    vec2 e;
    if (id == 10) {
      // the bobbles swell on the antenna tips
      float a = length(q - uTips[0]) - 0.16*uPop.y, b = length(q - uTips[1]) - 0.16*uPop.y;
      e = a < b ? vec2(a, 6.0) : vec2(b, 7.0);
    } else {
      vec3 at = id == 2 ? vec3(0.0, -1.38, -0.14) : (id == 11 ? FLOWER_AT : HEAD_TOP);
      e = headProp(at + (q - at)/uPop.y, id);
      e.x *= uPop.y;
    }
    d = pick(d, vec2(e.x*qs, e.y));
  }
  if (uProp.z > 0.5 && uPop.z > 0.001) {
    vec3 n = toN(w), at = vec3(0.0, 0.0, 1.5);
    vec2 e = neckProp(at + (n - at)/uPop.z, int(uProp.z + 0.5));
    d = pick(d, vec2(e.x*uPop.z*0.1*uUnit, e.y));
  }
  return d;
}
vec3 propColor(float id) {
  int i = int(id + 0.5);
  if (i == 1) return vec3(0.07, 0.07, 0.08);
  if (i == 2) return vec3(0.03, 0.035, 0.05);
  if (i == 3) return vec3(0.95, 0.70, 0.24);
  if (i == 4) return vec3(0.94, 0.93, 0.90);
  if (i == 5) return vec3(0.86, 0.22, 0.24);
  if (i == 6) return vec3(0.96, 0.52, 0.68);
  if (i == 7) return vec3(0.98, 0.84, 0.30);
  if (i == 8) return vec3(0.30, 0.52, 0.92);
  if (i == 9) return vec3(0.55, 0.34, 0.18);
  if (i == 10) return vec3(0.10, 0.10, 0.11);
  if (i == 11) return vec3(0.25, 0.82, 0.90);
  if (i == 12) return vec3(0.72, 0.74, 0.78);
  if (i == 13) return vec3(0.52, 0.36, 0.86);
  if (i == 14) return vec3(0.30, 0.66, 0.40);
  if (i == 15) return vec3(0.98, 0.56, 0.20);
  if (i == 16) return vec3(0.93, 0.89, 0.80);
  return vec3(1.0, 0.82, 0.36);
}
vec3 sceneNormal(vec3 p) {
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(scene(p + e.xyy).x - scene(p - e.xyy).x, scene(p + e.yxy).x - scene(p - e.yxy).x, scene(p + e.yyx).x - scene(p - e.yyx).x));
}
void main() {
  vec2 sp = (vUv*2.0 - 1.0);
  sp.x *= uRes.x/uRes.y;
  sp *= 3.25;
  vec3 ro = uCam;
  vec3 rd = normalize(vec3(sp, -7.4));
  float t = 4.0, hitId = -1.0;
  for (int i = 0; i < 96; i++) {
    vec2 h = scene(ro + rd*t);
    if (h.x < 0.0015) { hitId = h.y; break; }
    t += max(0.004, h.x*0.8);
    if (t > 11.0) break;
  }
  // The helmet's glass: a sphere round the head.
  float gt = 1e4;
  vec3 gn = vec3(0.0);
  if (uHelmet == 1 && uPop.y > 0.001) {
    vec3 c = (uHeadMat * vec4(uFaceMap.xyz + vec3(0.0, -0.04, -0.14)*uFaceMap.w, 1.0)).xyz;
    float r = 2.0*uFaceMap.w*uUnit*uPop.y;
    vec3 oc = ro - c;
    float b = dot(oc, rd), cc = dot(oc, oc) - r*r, h = b*b - cc;
    if (h > 0.0) { gt = -b - sqrt(h); gn = normalize(ro + rd*gt - c); }
  }
  if (hitId < 0.0 && gt > 1e3) discard;
  vec4 outCol = vec4(0.0);
  float depthT = gt;
  vec3 v = -rd;
  if (hitId >= 0.0) {
    vec3 p = ro + rd*t;
    vec3 n = sceneNormal(p);
    vec3 alb = propColor(hitId);
    vec3 col = clayLight(alb, n, p, v, vec3(0.0), hitId == 2.0 || hitId == 11.0 ? 3.0 : 1.4);
    if (hitId > 16.5) col = alb*(0.9 + 0.3*max(dot(n, v), 0.0)) + vec3(0.25, 0.18, 0.05);
    outCol = vec4(col, 1.0);
    depthT = t;
  }
  if (gt < 1e3 && (hitId < 0.0 || gt < t)) {
    float fres = pow(1.0 - max(dot(gn, v), 0.0), 2.5);
    vec3 L = normalize(vec3(0.50, 0.80, 0.75));
    float spec = pow(max(dot(reflect(-L, gn), v), 0.0), 60.0);
    float a = clamp(0.10 + 0.55*fres + spec*0.8, 0.0, 1.0);
    vec3 gc = vec3(0.75, 0.88, 1.0)*(0.5 + 0.5*fres) + vec3(spec);
    outCol = hitId >= 0.0 ? vec4(mix(outCol.rgb, gc, a), 1.0) : vec4(gc, a);
    depthT = gt;
  }
  vec4 clip = uViewProj * vec4(ro + rd*depthT, 1.0);
  gl_FragDepth = clamp(0.5 + 0.5*clip.z/clip.w, 0.0, 1.0);
  outCol.rgb = pow(max(outCol.rgb, vec3(0.0)), vec3(0.94));
  fragColor = outCol;
}
`

/** 0 is the plain program, 1 adds faces, 2 adds faces and the props pass. */
export function shaderVariant(control: ClayControlLike | null | undefined): 0 | 1 | 2 {
  if (!control) return 0
  if (control.propEyes > 0 || control.propHead > 0 || control.propNeck > 0) return 2
  // The plain program draws the oval eyes and the two quiet resting mouths (smile, flat); the rest needs the faces one.
  return (control.mouthOn ?? 0) > 0 || control.glyphL > 0 || control.glyphR > 0 || control.mouthShape > 2 ||
    control.blush > 0 || control.sweat > 0 || control.tear > 0 || control.glyphFade < 1 ? 1 : 0
}

type ClayControlLike = {
  mouthOn?: number; glyphL: number; glyphR: number; mouthShape: number; blush: number; sweat: number; tear: number;
  glyphFade: number; mouthFade?: number; propEyes: number; propHead: number; propNeck: number;
}
