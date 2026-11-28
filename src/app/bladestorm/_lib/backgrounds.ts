// Full-screen animated backdrops, drawn first into the HDR scene (under the swords).
// Coordinates are CSS pixels from the screen centre, so they look the same at any
// devicePixelRatio / browser zoom. Backdrops never react to the cursor.
// Keep values low: bright areas would bloom.

export const BACKGROUNDS = [
  { key: "void", label: "Void" },
  { key: "night", label: "Night" },
  { key: "stars", label: "Stars" },
  { key: "nebula", label: "Nebula" },
  { key: "aurora", label: "Aurora" },
  { key: "synthwave", label: "Synthwave" },
  { key: "vortex", label: "Vortex" },
  { key: "mist", label: "Mist" },
] as const;

export type BackgroundKind = (typeof BACKGROUNDS)[number]["key"];

export const BACKGROUND_INDEX: Record<string, number> = Object.fromEntries(BACKGROUNDS.map((b, i) => [b.key, i]));

export const bgVert = /* glsl */ `
  uniform vec2 uHalf;
  varying vec2 vP;
  void main() {
    vP = position.xy * uHalf;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const bgFrag = /* glsl */ `
  uniform float uTime;
  uniform vec2 uHalf;
  uniform int uKind;
  uniform float uLevel;
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uC3;

  varying vec2 vP;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
    return v;
  }

  // One star per grid cell (with probability), soft gaussian, twinkling.
  float stars(vec2 p, float cell, float density, float t) {
    vec2 g = floor(p / cell);
    vec2 f = fract(p / cell) - 0.5;
    float h = hash12(g);
    if (h > density) return 0.0;
    vec2 o = vec2(hash12(g + 7.1), hash12(g + 3.7)) - 0.5;
    float d = length((f - o * 0.7) * cell);
    float size = mix(0.7, 1.7, hash12(g + 1.3));
    float tw = 0.55 + 0.45 * sin(t * (0.8 + h * 3.0) + h * 40.0);
    return exp(-d * d / (size * size)) * tw * (0.35 + 0.65 * hash12(g + 9.2));
  }

  float starLayers(vec2 p, float t, vec2 par) {
    return stars(p + par * 0.5, 22.0, 0.10, t) * 0.55
         + stars(p + par * 1.0 + 300.0, 37.0, 0.14, t) * 0.9
         + stars(p + par * 1.8 + 900.0, 61.0, 0.18, t) * 1.4;
  }

  float shootingStar(vec2 p, float t) {
    float period = 4.5;
    float slot = floor(t / period);
    float f = fract(t / period) * 3.0; // active during first third
    if (f > 1.0) return 0.0;
    vec2 start = (vec2(hash12(vec2(slot, 1.0)), hash12(vec2(slot, 2.0))) * 2.0 - 1.0) * uHalf * vec2(0.9, 0.3) + vec2(0.0, uHalf.y * 0.55);
    vec2 dir = normalize(vec2(hash12(vec2(slot, 3.0)) > 0.5 ? 1.0 : -1.0, -0.45));
    vec2 head = start + dir * f * 900.0;
    vec2 rel = p - head;
    float along = dot(rel, -dir);
    float across = abs(dot(rel, vec2(-dir.y, dir.x)));
    float tail = 160.0;
    float m = step(0.0, along) * (1.0 - smoothstep(0.0, tail, along)) * exp(-across * across / 2.0);
    return m * sin(f * 3.14159) * 1.6;
  }

  vec3 nightSky(vec2 p) {
    float y = (p.y / uHalf.y) * 0.5 + 0.5; // 0 bottom .. 1 top
    vec3 top = vec3(0.004, 0.006, 0.018);
    vec3 hor = vec3(0.022, 0.03, 0.07);
    return mix(hor, top, smoothstep(0.0, 0.85, y));
  }

  void main() {
    vec2 p = vP;
    float t = uTime;
    vec2 par = vec2(0.0); // backdrop is fixed: no cursor parallax
    vec3 col = vec3(0.0);

    if (uKind == 0) { // void
      float r = length(p - vec2(0.0, -uHalf.y * 1.1)) / (uHalf.y * 2.2);
      col = mix(vec3(0.016, 0.026, 0.045), vec3(0.008, 0.012, 0.02), smoothstep(0.0, 1.0, r));
    } else if (uKind == 1) { // night: gradient, milky way, stars, hills
      col = nightSky(p);
      vec2 q = vec2(p.x * 0.8 + p.y * 0.6, -p.x * 0.6 + p.y * 0.8);
      float band = exp(-pow(q.y / (uHalf.y * 0.35), 2.0));
      float mw = fbm(q * 0.004 + vec2(t * 0.003, 0.0)) * band;
      col += mix(uC2, vec3(0.7, 0.75, 1.0), 0.6) * mw * mw * 0.09;
      col += vec3(0.85, 0.9, 1.0) * (starLayers(p, t, par) * (0.6 + band) + shootingStar(p, t));
      float hill = -uHalf.y + 70.0 + fbm(vec2((p.x + par.x * 3.0) * 0.0035, 1.7)) * 120.0;
      float hill2 = -uHalf.y + 30.0 + fbm(vec2((p.x + par.x * 6.0) * 0.006, 5.3)) * 90.0;
      col = mix(col, vec3(0.006, 0.008, 0.014), smoothstep(hill + 1.5, hill - 1.5, p.y));
      col = mix(col, vec3(0.002, 0.003, 0.005), smoothstep(hill2 + 1.5, hill2 - 1.5, p.y));
    } else if (uKind == 2) { // stars: drifting parallax starfield
      col = vec3(0.004, 0.005, 0.01);
      vec2 drift = vec2(t * 6.0, t * 2.0);
      col += vec3(0.85, 0.9, 1.0) * (
          stars(p + drift * 0.4 + par * 0.5, 20.0, 0.12, t) * 0.5
        + stars(p + drift * 1.0 + par + 300.0, 34.0, 0.16, t) * 0.9
        + stars(p + drift * 2.2 + par * 2.0 + 900.0, 58.0, 0.2, t) * 1.5);
      col += vec3(0.9, 0.95, 1.0) * shootingStar(p, t);
    } else if (uKind == 3) { // nebula: domain-warped fbm in palette colours
      vec2 s = (p + par * 4.0) * 0.0018;
      vec2 q = vec2(fbm(s + vec2(0.0, t * 0.012)), fbm(s + vec2(5.2, 1.3) - t * 0.01));
      vec2 r = vec2(fbm(s + 2.2 * q + vec2(1.7, 9.2) + t * 0.008), fbm(s + 2.2 * q + vec2(8.3, 2.8)));
      float n = fbm(s + 2.0 * r);
      vec3 neb = mix(uC1, uC2, clamp(q.x * 1.4 - 0.2, 0.0, 1.0));
      neb = mix(neb, uC3, clamp(r.y * r.y, 0.0, 1.0));
      col = vec3(0.004, 0.005, 0.01) + neb * pow(n, 3.2) * 0.22;
      col += vec3(0.85, 0.9, 1.0) * starLayers(p, t, par) * 0.8;
    } else if (uKind == 4) { // aurora
      col = nightSky(p) * 0.8;
      col += vec3(0.85, 0.9, 1.0) * starLayers(p, t, par) * 0.5;
      for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float x = p.x + par.x * (2.0 + fk);
        float yc = uHalf.y * (0.05 + 0.18 * fk) + sin(x * 0.0026 + t * 0.25 + fk * 2.1) * 70.0
                 + (fbm(vec2(x * 0.0015 + t * 0.03, fk * 3.1)) - 0.5) * 220.0;
        float d = p.y - yc;
        float curtain = d > 0.0 ? exp(-d / (140.0 + 60.0 * fk)) : exp(-d * d / 300.0);
        float rays = 0.45 + 0.55 * noise(vec2(x * 0.03 + t * 0.4, fk * 7.0));
        vec3 c = mix(uC1, uC3, smoothstep(-40.0, 220.0, d));
        col += c * curtain * rays * (0.085 - 0.02 * fk);
      }
    } else if (uKind == 5) { // synthwave grid
      float hy = -uHalf.y * 0.12;
      float yn = (p.y - hy) / uHalf.y;
      vec3 sky = mix(uC2 * 0.06, vec3(0.006, 0.004, 0.016), smoothstep(0.0, 0.9, yn));
      col = sky + vec3(0.85, 0.9, 1.0) * starLayers(p, t, par) * smoothstep(0.1, 0.6, yn) * 0.6;
      col += uC1 * exp(-abs(p.y - hy) / 10.0) * 0.12; // horizon glow
      if (p.y < hy) {
        float depth = 140.0 / max(hy - p.y, 0.5);
        float gx = p.x * depth * 0.012;
        float gz = depth * 1.4 + t * 0.9;
        float lx = abs(fract(gx) - 0.5);
        float lz = abs(fract(gz) - 0.5);
        float wx = fwidth(gx) * 1.2;
        float wz = fwidth(gz) * 1.2;
        float line = max(1.0 - smoothstep(0.0, wx, lx - 0.01), 1.0 - smoothstep(0.0, wz, lz - 0.01));
        float fade = smoothstep(0.0, 0.25, (hy - p.y) / uHalf.y) * 0.8 + 0.2;
        col = vec3(0.004, 0.002, 0.01) + uC1 * line * 0.22 * fade;
        col += uC2 * exp(-(hy - p.y) / 40.0) * 0.06;
      }
    } else if (uKind == 6) { // vortex around the cursor
      vec2 d = p; // centred on screen, not on the cursor
      float r = length(d) + 1.0;
      float a = atan(d.y, d.x);
      float arms = sin(a * 3.0 + log(r) * 5.0 - t * 1.4);
      // Sample noise on a circle (cos/sin of the angle) so there's no seam at +-PI.
      float sw = log(r) * 1.4 - t * 0.12;
      vec2 ring = vec2(cos(a + sw), sin(a + sw)) * 1.6;
      float n = fbm(ring + vec2(r * 0.003 - t * 0.05, 0.0) + 4.0);
      float v = smoothstep(0.1, 1.0, arms * 0.5 + 0.5) * n;
      vec3 c = mix(uC1, uC2, n);
      col = vec3(0.004, 0.005, 0.01) + c * v * exp(-r / 700.0) * 0.16;
      col += c * exp(-r / 90.0) * 0.05;
    } else { // mist
      vec2 s = p * 0.0016;
      float m1 = fbm(s + vec2(t * 0.02, 0.0) + par * 0.002);
      float m2 = fbm(s * 1.7 + vec2(-t * 0.035, 3.1) + par * 0.004);
      float mist = smoothstep(0.35, 0.9, m1) * 0.6 + smoothstep(0.4, 0.95, m2) * 0.4;
      vec3 tint = mix(vec3(0.5, 0.6, 0.7), uC3, 0.35);
      float y = (p.y / uHalf.y) * 0.5 + 0.5;
      col = mix(vec3(0.012, 0.016, 0.024), vec3(0.004, 0.006, 0.01), y) + tint * mist * 0.07 * (1.2 - y * 0.6);
    }

    gl_FragColor = vec4(max(col, 0.0) * uLevel, 1.0);
  }
`;
