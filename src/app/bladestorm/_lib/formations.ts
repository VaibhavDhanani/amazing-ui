// Formation layouts. Each slot is a local offset from the formation centre plus
// the heading the sword should hold there. Per frame the engine rotates every
// slot by  phi = spin * t + osc * sin(2.2 t)  and scales it by formationBreath().

import { EMBLEMS, buildEmblem, type EmblemKind } from "./emblems";

export const CLASSIC_FORMATIONS = [
  { key: "sunburst", label: "Sunburst" },
  { key: "halo", label: "Halo" },
  { key: "spiral", label: "Spiral" },
  { key: "lotus", label: "Lotus" },
  { key: "heart", label: "Heart" },
  { key: "star", label: "Star" },
  { key: "wings", label: "Wings" },
  { key: "wall", label: "Wall" },
  { key: "chevron", label: "Chevron" },
] as const;

export const FORMATIONS = [...CLASSIC_FORMATIONS, ...EMBLEMS] as const;

export type FormationKind = (typeof CLASSIC_FORMATIONS)[number]["key"] | EmblemKind;

const EMBLEM_KEYS = new Set<string>(EMBLEMS.map((e) => e.key));

export interface FormationSlots {
  x: Float32Array;
  y: Float32Array;
  ang: Float32Array;
  spin: Float32Array;
  osc: Float32Array;
}

const TAU = Math.PI * 2;
const GOLDEN = 2.399963229728653;

const hash = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function alloc(n: number): FormationSlots {
  return {
    x: new Float32Array(n),
    y: new Float32Array(n),
    ang: new Float32Array(n),
    spin: new Float32Array(n),
    osc: new Float32Array(n),
  };
}

/** Spread n swords along a closed curve (unit-scale fn), in nested layers if needed. Heading: outward. */
function alongCurve(s: FormationSlots, n: number, L: number, R: number, fn: (u: number) => [number, number], spin: number) {
  let perim = 0;
  let [lx, ly] = fn(0);
  for (let k = 1; k <= 200; k++) {
    const [x, y] = fn(k / 200);
    perim += Math.hypot(x - lx, y - ly);
    lx = x;
    ly = y;
  }
  perim *= R;
  const perLayer = Math.max(8, Math.floor(perim / (L * 0.4)));
  const layers = Math.max(1, Math.ceil(n / perLayer));
  const inLayer = Math.ceil(n / layers);
  for (let i = 0; i < n; i++) {
    const layer = i % layers;
    const k = Math.floor(i / layers);
    const u = (k + (layer % 2) * 0.5) / inLayer;
    const sc = R * (1 - (layer / Math.max(1, layers)) * 0.55);
    const [x, y] = fn(u);
    s.x[i] = x * sc;
    s.y[i] = y * sc;
    s.ang[i] = Math.atan2(y, x);
    s.spin[i] = spin;
  }
}

export function buildFormation(kind: FormationKind, n: number, L: number, R: number): FormationSlots {
  if (EMBLEM_KEYS.has(kind)) return buildEmblem(kind as EmblemKind, n, L, R);
  const s = alloc(n);

  switch (kind) {
    case "sunburst": {
      // Phyllotaxis-filled annulus, swords pointing outward.
      const rIn = R * 0.3;
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        const r = Math.sqrt(rIn * rIn + (R * R - rIn * rIn) * f);
        const a = i * GOLDEN;
        s.x[i] = Math.cos(a) * r;
        s.y[i] = Math.sin(a) * r;
        s.ang[i] = a;
        s.spin[i] = 0.45;
      }
      break;
    }

    case "halo": {
      // Concentric rings, swords flying tangentially, alternate rings counter-rotate.
      let ring = 0;
      let used = 0;
      let r = L * 1.3;
      let cap = Math.max(6, Math.floor((TAU * r) / (L * 0.36)));
      for (let i = 0; i < n; i++) {
        if (used >= cap) {
          ring++;
          used = 0;
          r += L * 1.05;
          cap = Math.max(6, Math.floor((TAU * r) / (L * 0.36)));
        }
        const remaining = n - (i - used);
        const slotsHere = Math.min(cap, remaining);
        const a = (used / slotsHere) * TAU + ring * 0.37;
        const dir = ring % 2 === 0 ? 1 : -1;
        s.x[i] = Math.cos(a) * r;
        s.y[i] = Math.sin(a) * r;
        s.ang[i] = a + (dir * Math.PI) / 2;
        s.spin[i] = (dir * 0.9) / (1 + ring * 0.12);
        used++;
      }
      // Fit to R if the rings overflowed.
      const fit = r > R ? R / r : 1;
      if (fit < 1) for (let i = 0; i < n; i++) { s.x[i] *= fit; s.y[i] *= fit; }
      break;
    }

    case "spiral": {
      const arms = 3;
      const m = Math.ceil(n / arms);
      for (let i = 0; i < n; i++) {
        const arm = i % arms;
        const j = Math.floor(i / arms);
        const f = (j + 0.5) / m;
        const r = R * (0.1 + 0.9 * f);
        const a = (arm * TAU) / arms + f * 5.0;
        const dr = R * 0.9;
        const tx = dr * Math.cos(a) - r * 5.0 * Math.sin(a);
        const ty = dr * Math.sin(a) + r * 5.0 * Math.cos(a);
        const tl = Math.hypot(tx, ty) || 1;
        const jit = (hash(i) - 0.5) * L * 1.4 * (0.4 + f);
        s.x[i] = Math.cos(a) * r + (-ty / tl) * jit;
        s.y[i] = Math.sin(a) * r + (tx / tl) * jit;
        s.ang[i] = Math.atan2(ty, tx);
        s.spin[i] = 0.5;
      }
      break;
    }

    case "lotus": {
      alongCurve(s, n, L, R, (u) => {
        const th = u * TAU;
        const r = 0.25 + 0.75 * Math.abs(Math.cos(3 * th));
        return [Math.cos(th) * r, Math.sin(th) * r];
      }, 0.3);
      break;
    }

    case "heart": {
      alongCurve(s, n, L, R, (u) => {
        const t = u * TAU;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        return [x / 17, y / 17 + 0.12];
      }, 0);
      break;
    }

    case "star": {
      const verts: [number, number][] = [];
      for (let k = 0; k < 10; k++) {
        const a = Math.PI / 2 + (k * TAU) / 10;
        const r = k % 2 === 0 ? 1 : 0.42;
        verts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      alongCurve(s, n, L, R, (u) => {
        const e = (u % 1) * 10;
        const k = Math.floor(e);
        const f = e - k;
        const [ax, ay] = verts[k % 10];
        const [bx, by] = verts[(k + 1) % 10];
        return [ax + (bx - ax) * f, ay + (by - ay) * f];
      }, 0.25);
      break;
    }

    case "wings": {
      // Each wing is a fan of feather rays from the shoulder; longest feathers mid-wing.
      const m = Math.ceil(n / 2);
      const F = Math.max(5, Math.min(30, Math.round(Math.sqrt(m) * 0.95)));
      const per = Math.ceil(m / F);
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const j = Math.floor(i / 2);
        const f = j % F;
        const k = Math.floor(j / F);
        const fu = F > 1 ? f / (F - 1) : 0;
        const th = 1.2 - fu * 1.75; // from raised (top) to drooping (bottom)
        const len = R * (0.5 + 0.55 * Math.sin(Math.PI * (0.2 + 0.7 * fu)));
        const r = R * 0.14 + (per > 1 ? k / (per - 1) : 0) * len;
        const dx = side * Math.cos(th);
        const dy = Math.sin(th);
        s.x[i] = dx * r;
        s.y[i] = dy * r * 0.9 + R * 0.08;
        s.ang[i] = Math.atan2(dy, dx);
        s.osc[i] = side * 0.14; // flap
      }
      break;
    }

    case "wall": {
      // Shield wall: a grid of swords pointing up.
      let sx = L * 0.42;
      let sy = L * 1.1;
      const cols = Math.max(1, Math.round(Math.sqrt((2 * n * sy) / sx)));
      const rows = Math.ceil(n / cols);
      const maxW = R * 2.4;
      if (cols * sx > maxW) {
        const k = maxW / (cols * sx);
        sx *= k;
        sy *= Math.max(0.5, k);
      }
      for (let i = 0; i < n; i++) {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const inRow = r === rows - 1 ? n - r * cols : cols;
        s.x[i] = (c - (inRow - 1) / 2) * sx;
        s.y[i] = ((rows - 1) / 2 - r) * sy;
        s.ang[i] = Math.PI / 2;
      }
      break;
    }

    case "chevron": {
      // Nested V's, tip at the cursor, all pointing up like a flight of arrows.
      const layers = Math.max(1, Math.ceil(n / 140));
      const perArm = Math.ceil(n / (2 * layers));
      let step = L * 0.55;
      if (perArm * step > R * 1.5) step = (R * 1.5) / perArm;
      const ax = Math.cos(0.62);
      const ay = -Math.sin(0.62);
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const j = Math.floor(i / 2);
        const layer = j % layers;
        const k = Math.floor(j / layers);
        const d = L * 0.3 + k * step;
        s.x[i] = side * ax * d;
        s.y[i] = ay * d - layer * L * 0.75 + R * 0.35;
        s.ang[i] = Math.PI / 2;
      }
      break;
    }
  }
  return s;
}

export function formationBreath(kind: FormationKind, t: number) {
  if (kind === "heart") {
    // Lub-dub.
    const p = (t * 1.1) % 1;
    return 1 + 0.07 * Math.exp(-((p - 0.1) ** 2) / 0.002) + 0.045 * Math.exp(-((p - 0.28) ** 2) / 0.002);
  }
  if (kind === "wall" || kind === "chevron") return 1;
  return 1 + 0.035 * Math.sin(t * 2.1);
}
