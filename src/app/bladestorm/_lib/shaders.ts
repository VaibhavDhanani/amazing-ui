// GLSL for the projectile field. Units are CSS pixels (orthographic camera).
// Everything renders additively onto black, then goes through clamp + bloom + ACES.
import { SHAPES } from "./shapes";

const f = (v: number) => v.toFixed(4);

function table(name: string, type: "float" | "int", pick: (s: (typeof SHAPES)[number]) => number) {
  const fmt = type === "float" ? f : (v: number) => String(Math.round(v));
  const rows = SHAPES.map((s, i) => `if (s == ${i}) return ${fmt(pick(s))};`).join("\n    ");
  return `${type} ${name}(int s) {\n    ${rows}\n    return ${fmt(pick(SHAPES[0]))};\n  }`;
}

const SHAPE_TABLES = [
  table("shapeScale", "float", (s) => s.scale),
  table("shapeAspect", "float", (s) => s.aspect),
  table("shapeGain", "float", (s) => s.gain),
  table("shapeCore", "float", (s) => s.core),
  table("shapeMotion", "int", (s) => s.motion),
].join("\n  ");

export const swordVert = /* glsl */ `
  attribute vec4 iState;   // x, y, dirX, dirY
  attribute vec3 iColor;
  attribute vec4 iMeta;    // depth (0 far .. 1 near), length scale, shape id, seed

  uniform float uLen;
  uniform float uTime;

  flat varying float vShape;
  varying vec2 vQ;
  varying vec3 vColor;
  varying float vDepth;

  ${SHAPE_TABLES}

  vec2 rot(vec2 v, float a) {
    float c = cos(a), s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
  }

  void main() {
    int s = int(iMeta.z + 0.5);
    float seed = iMeta.w;
    float len = uLen * iMeta.y * shapeScale(s);
    float aspect = shapeAspect(s);
    vec2 dir = iState.zw;
    float squash = 1.0;

    int motion = shapeMotion(s);
    if (motion == 1) {
      float sgn = fract(seed * 7.13) > 0.5 ? 1.0 : -1.0;
      dir = rot(dir, uTime * (7.0 + fract(seed) * 7.0) * sgn);
    } else if (motion == 2) {
      squash = 0.2 + 0.8 * abs(sin(uTime * (1.4 + fract(seed) * 2.2) + seed));
      dir = rot(dir, sin(uTime * 1.3 + seed) * 0.7);
    } else if (motion == 3) {
      squash = 0.12 + 0.88 * abs(sin(uTime * (9.0 + fract(seed) * 7.0) + seed));
    } else if (motion == 4) {
      dir = rot(dir, uTime * 1.2 + seed);
    } else if (motion == 5) {
      dir = rot(vec2(0.0, 1.0), sin(uTime * 1.8 + seed) * 0.3);
    }

    vec2 nrm = vec2(-dir.y, dir.x);
    vec2 world = iState.xy + dir * (position.x * len) + nrm * (position.y * len * aspect * squash);

    // q.y runs along the length (back -0.5 .. front +0.5), q.x across, in length units.
    vQ = vec2(position.y * aspect, position.x);
    vShape = iMeta.z;
    vColor = iColor;
    vDepth = iMeta.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 0.0, 1.0);
  }
`;

export const swordFrag = /* glsl */ `
  uniform float uGain;

  flat varying float vShape;
  varying vec2 vQ;
  varying vec3 vColor;
  varying float vDepth;

  ${SHAPE_TABLES}

  float sdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }
  float sdCircle(vec2 p, float r) { return length(p) - r; }
  // Vertical trapezoid: half-width r1 at y=-he, r2 at y=+he.
  float sdTrap(vec2 p, float r1, float r2, float he) {
    vec2 k1 = vec2(r2, he);
    vec2 k2 = vec2(r2 - r1, 2.0 * he);
    p.x = abs(p.x);
    vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
    vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
    float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
    return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
  }
  float sdEllipse(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / max(k1, 1e-5);
  }
  float sdStar(vec2 p, float r, float n, float m) {
    float an = 3.141593 / n;
    float en = 3.141593 / m;
    vec2 acs = vec2(cos(an), sin(an));
    vec2 ecs = vec2(cos(en), sin(en));
    float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
    p = length(p) * vec2(cos(bn), abs(sin(bn)));
    p -= r * acs;
    p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);
    return length(p) * sign(p.x);
  }
  vec2 rot(vec2 v, float a) {
    float c = cos(a), s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
  }
  float dot2(vec2 v) { return dot(v, v); }
  float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
  }
  float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
    return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
  }

  // Returns signed distance; 'extra' adds bonus white-hot detail (rachis, body...).
  float shapeSDF(int s, vec2 q, out float extra) {
    extra = 0.0;
    float d;
    if (s == 0) { // sword
      d = sdTrap(q - vec2(0.0, 0.045), 0.028, 0.024, 0.255);
      d = min(d, sdTrap(q - vec2(0.0, 0.40), 0.024, 0.0, 0.10));
      d = min(d, sdBox(q - vec2(0.0, -0.225), vec2(0.075, 0.012)));
      d = min(d, sdBox(q - vec2(0.0, -0.345), vec2(0.011, 0.11)));
      d = min(d, sdCircle(q - vec2(0.0, -0.465), 0.02));
    } else if (s == 1) { // kunai
      d = sdTrap(q - vec2(0.0, 0.06), 0.018, 0.068, 0.10);
      d = min(d, sdTrap(q - vec2(0.0, 0.33), 0.068, 0.0, 0.17));
      d = min(d, sdBox(q - vec2(0.0, -0.21), vec2(0.013, 0.17)));
      d = min(d, abs(sdCircle(q - vec2(0.0, -0.435), 0.045)) - 0.011);
    } else if (s == 2) { // arrow
      d = sdBox(q - vec2(0.0, -0.06), vec2(0.007, 0.39));
      d = min(d, sdTrap(q - vec2(0.0, 0.415), 0.05, 0.0, 0.085));
      d = min(d, sdTrap(q - vec2(0.0, -0.39), 0.05, 0.012, 0.08));
    } else if (s == 3) { // feather
      vec2 p = q;
      p.x += 0.045 * (1.0 - 4.0 * p.y * p.y);
      float w = 0.088 * (1.0 + 0.1 * sin(p.y * 75.0 + sign(p.x) * 1.5));
      d = sdEllipse(p - vec2(0.0, 0.05), vec2(w, 0.42));
      d = min(d, sdBox(q - vec2(0.0, -0.41), vec2(0.006, 0.08)));
      extra = 1.0 - smoothstep(0.0, 0.012, abs(p.x));
    } else if (s == 4) { // shuriken
      d = sdStar(q, 0.47, 4.0, 3.0);
      d = max(d, -sdCircle(q, 0.055));
    } else if (s == 5) { // petal
      vec2 p = q;
      p.x *= 1.0 + max(0.0, -p.y) * 1.6;
      d = sdEllipse(p - vec2(0.0, -0.02), vec2(0.27, 0.45));
      d = max(d, -sdCircle(q - vec2(0.0, 0.48), 0.075));
      extra = (1.0 - smoothstep(0.0, 0.02, abs(q.x))) * smoothstep(0.3, -0.3, q.y) * 0.5;
    } else if (s == 6) { // spark
      d = sdStar(q, 0.49, 4.0, 3.85);
      extra = exp(-length(q) * 14.0);
    } else if (s == 7) { // crescent
      d = max(sdCircle(q, 0.42), -sdCircle(q - vec2(0.0, -0.17), 0.38));
    } else if (s == 8) { // butterfly
      vec2 p = vec2(abs(q.x), q.y);
      float up = sdEllipse(rot(p - vec2(0.2, 0.1), 0.55), vec2(0.21, 0.14));
      float lo = sdEllipse(rot(p - vec2(0.15, -0.15), -0.45), vec2(0.13, 0.1));
      float body = length(vec2(q.x, max(abs(q.y) - 0.2, 0.0))) - 0.028;
      float ant = sdBox(rot(p - vec2(0.05, 0.3), -0.45), vec2(0.004, 0.08));
      d = min(min(up, lo), min(body, ant));
      extra = 1.0 - smoothstep(-0.01, 0.01, body);
    } else if (s == 9) { // heart (upright)
      vec2 p = (q + vec2(0.0, 0.47)) * 1.2;
      d = sdHeart(p) / 1.2;
      extra = exp(-length(q - vec2(-0.13, 0.13)) * 16.0) * 0.6;
    } else if (s == 10) { // gem: crown at the back, pavilion point forward
      d = sdTrap(q - vec2(0.0, -0.35), 0.13, 0.24, 0.1);
      d = min(d, sdTrap(q - vec2(0.0, 0.11), 0.24, 0.0, 0.36));
      float girdle = (1.0 - smoothstep(0.0, 0.012, abs(q.y + 0.25))) * step(abs(q.x), 0.23);
      float facet = 1.0 - smoothstep(0.0, 0.01, abs(abs(q.x) - 0.1 * (0.47 - q.y) / 0.72));
      extra = girdle * 0.7 + facet * step(-0.25, q.y) * 0.35;
    } else if (s == 11) { // lightning bolt, pointing forward
      vec2 a = vec2(0.03, 0.5), b = vec2(-0.1, 0.03), c = vec2(0.09, 0.07), e = vec2(-0.03, -0.5);
      d = sdSeg(q, a, b) - 0.032;
      d = min(d, sdSeg(q, b, c) - 0.036);
      d = min(d, sdSeg(q, c, e) - 0.026);
    } else if (s == 12) { // snowflake: 6 arms with side branches
      float r = length(q);
      float an = atan(q.y, q.x);
      an = mod(an + 0.5236, 1.0472) - 0.5236;
      vec2 p = r * vec2(cos(an), sin(an));
      p.y = abs(p.y);
      d = sdSeg(p, vec2(0.0), vec2(0.44, 0.0)) - 0.022;
      d = min(d, sdSeg(p, vec2(0.2, 0.0), vec2(0.2, 0.0) + 0.13 * vec2(0.5, 0.866)) - 0.017);
      d = min(d, sdSeg(p, vec2(0.32, 0.0), vec2(0.32, 0.0) + 0.08 * vec2(0.5, 0.866)) - 0.014);
      d = min(d, sdCircle(q, 0.055));
    } else if (s == 13) { // bird silhouette, flying forward
      vec2 p = vec2(abs(q.x), q.y);
      d = sdSeg(p, vec2(0.0, 0.05), vec2(0.2, 0.11)) - 0.032;
      d = min(d, sdSeg(p, vec2(0.2, 0.11), vec2(0.47, -0.07)) - 0.016);
      d = min(d, length(vec2(q.x, max(abs(q.y - 0.02) - 0.15, 0.0))) - 0.03);
      d = min(d, sdTrap(q - vec2(0.0, -0.2), 0.07, 0.02, 0.06));
    } else { // trident
      vec2 p = vec2(abs(q.x), q.y);
      d = sdBox(q - vec2(0.0, -0.17), vec2(0.009, 0.33));
      d = min(d, sdBox(q - vec2(0.0, 0.16), vec2(0.1, 0.012)));
      d = min(d, sdBox(q - vec2(0.0, 0.29), vec2(0.009, 0.13)));
      d = min(d, sdTrap(q - vec2(0.0, 0.46), 0.032, 0.0, 0.04));
      d = min(d, sdBox(p - vec2(0.09, 0.25), vec2(0.008, 0.09)));
      d = min(d, sdTrap(p - vec2(0.09, 0.375), 0.026, 0.0, 0.035));
    }
    return d;
  }

  void main() {
    int s = int(vShape + 0.5);
    float extra;
    float d = shapeSDF(s, vQ, extra);

    // Pixel size in shape units. When the shape's thin parts get narrower than a
    // pixel (small size / zoomed out), widen them to one pixel and dim to match, so
    // they don't shimmer in and out (bloom turned that into background flicker).
    vec2 fw = fwidth(vQ);
    float px = max(max(fw.x, fw.y), 1e-5);
    float thick = shapeCore(s) * 4.0;
    float dil = max(0.0, px - thick) * 0.5;
    float energy = thick / (thick + 2.0 * dil);
    d -= dil;
    float aa = px * 0.75;
    float body = (1.0 - smoothstep(-aa, aa, d)) * energy;
    float hot = smoothstep(0.0, shapeCore(s) + dil, -d);
    float halo = exp(-max(d, 0.0) * 45.0) * 0.22;

    float tip = mix(0.85, 1.25, smoothstep(-0.1, 0.45, vQ.y));
    vec3 col = vColor * (body * 0.9 + halo) * tip
             + vec3(1.0) * (hot * 0.7 + extra * 0.6) * body;

    float b = mix(0.35, 1.0, vDepth) * uGain * shapeGain(s);
    gl_FragColor = vec4(col * b, 1.0);
  }
`;

export const trailVert = /* glsl */ `
  attribute vec4 iSeg;    // ax, ay, bx, by  (a = newer point)
  attribute vec4 iTMeta;  // fade at a, fade at b, half-width (length units), depth
  attribute vec3 iColor;

  uniform float uLen;
  uniform float uPx; // CSS px per device pixel

  varying float vF;
  varying float vV;
  varying vec3 vColor;
  varying float vDepth;
  varying float vEnergy;

  void main() {
    float t = position.x + 0.5;
    vec2 a = iSeg.xy;
    vec2 b = iSeg.zw;
    vec2 d = b - a;
    float l = length(d);
    vec2 dir = l > 0.0001 ? d / l : vec2(1.0, 0.0);
    vec2 n = vec2(-dir.y, dir.x);

    float f = mix(iTMeta.x, iTMeta.y, t);
    float w0 = uLen * iTMeta.z * (1.0 - f * 0.8);
    float w = max(w0, uPx * 0.6); // never thinner than ~1 device px...
    vEnergy = w0 / w;             // ...but dimmed so total light is unchanged
    // Stretch a hair past both ends so joints overlap on curves.
    vec2 p = mix(a, b, t) + dir * (t - 0.5) * min(w, l) + n * position.y * 2.0 * w;

    vF = f;
    vV = position.y * 2.0;
    vColor = iColor;
    vDepth = iTMeta.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
  }
`;

export const trailFrag = /* glsl */ `
  uniform float uGain;

  varying float vF;
  varying float vV;
  varying vec3 vColor;
  varying float vDepth;
  varying float vEnergy;

  void main() {
    float prof = 1.0 - vV * vV;
    prof *= prof;
    float fade = pow(1.0 - vF, 1.6);
    vec3 col = mix(vColor, vec3(1.0), 0.3 * prof * (1.0 - vF));
    float b = prof * fade * mix(0.3, 1.0, vDepth) * uGain * vEnergy;
    gl_FragColor = vec4(col * b, 1.0);
  }
`;
