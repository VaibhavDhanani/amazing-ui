// Anime-inspired emblem formations, built from generic / traditional motifs
// (straw hat, paper fan crest, tomoe, skull & crossbones, magic circle...).
// Each emblem is described in unit space (roughly -1..1, y up) as outline paths
// that swords line up along, plus filled regions that swords scatter inside.
import type { FormationSlots } from "./formations";

export const EMBLEMS = [
  { key: "strawhat", label: "Straw Hat" },
  { key: "fancrest", label: "Fan Crest" },
  { key: "tomoe", label: "Tomoe" },
  { key: "jollyroger", label: "Jolly Roger" },
  { key: "crossedblades", label: "Crossed Blades" },
  { key: "yinyang", label: "Yin Yang" },
  { key: "sakura", label: "Sakura" },
  { key: "magiccircle", label: "Magic Circle" },
  { key: "rippleeye", label: "Ripple Eye" },
  { key: "energyorb", label: "Energy Orb" },
  { key: "leafswirl", label: "Leaf Swirl" },
  { key: "crescent", label: "Crescent Moon" },
] as const;

export type EmblemKind = (typeof EMBLEMS)[number]["key"];

type Pt = [number, number];
type SpinFn = number | ((x: number, y: number) => number);

interface PathSpec {
  pts: Pt[];
  closed?: boolean;
  w?: number; // share of swords relative to length
  spin?: number;
  osc?: number;
}

interface FillSpec {
  inside: (x: number, y: number) => boolean;
  bounds: [number, number, number, number]; // x0, y0, x1, y1
  w?: number;
  head: "up" | "swirl" | "radial" | number;
  c?: Pt; // centre for swirl / radial headings
  spin?: SpinFn;
  osc?: number;
}

const TAU = Math.PI * 2;

const hash = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const halton = (i: number, b: number) => {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

// ---------------------------------------------------------------- geometry helpers

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, seg = 64): Pt[] => {
  const out: Pt[] = [];
  for (let k = 0; k <= seg; k++) {
    const a = a0 + ((a1 - a0) * k) / seg;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
};
const circle = (cx: number, cy: number, r: number, seg = 96) => arc(cx, cy, r, 0, TAU, seg).slice(0, -1);
const ellipse = (cx: number, cy: number, rx: number, ry: number, seg = 96): Pt[] => {
  const out: Pt[] = [];
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * TAU;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};
const line = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y1],
];
const rotPts = (pts: Pt[], a: number, cx = 0, cy = 0): Pt[] => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
};
const inCircle = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;

// ---------------------------------------------------------------- composer

function compose(
  n: number,
  L: number,
  R: number,
  paths: PathSpec[],
  fills: FillSpec[],
  fillFrac: number,
  base: { spin?: number; osc?: number } = {},
): FormationSlots {
  const s: FormationSlots = {
    x: new Float32Array(n),
    y: new Float32Array(n),
    ang: new Float32Array(n),
    spin: new Float32Array(n),
    osc: new Float32Array(n),
  };
  const nFill = fills.length ? Math.round(n * fillFrac) : 0;
  const nPath = n - nFill;
  let o = 0;

  // ---- outlines: swords laid along the curve, pointing along it
  const lens = paths.map((p) => {
    let len = 0;
    const m = p.closed ? p.pts.length : p.pts.length - 1;
    for (let k = 0; k < m; k++) {
      const a = p.pts[k];
      const b = p.pts[(k + 1) % p.pts.length];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return len;
  });
  const weights = paths.map((p, i) => lens[i] * (p.w ?? 1));
  const wSum = weights.reduce((a, b) => a + b, 0) || 1;
  const counts = largestRemainder(weights.map((w) => (w / wSum) * nPath), nPath);

  paths.forEach((p, pi) => {
    const c = counts[pi];
    if (c <= 0) return;
    const total = lens[pi];
    const capacity = Math.max(1, (total * R) / (L * 0.32));
    const over = c / capacity;
    const band = over > 1 ? Math.min(L * 2.5, (over - 1) * L * 0.35) : 0;
    const m = p.closed ? p.pts.length : p.pts.length - 1;
    for (let k = 0; k < c; k++) {
      const idx = o + k;
      let target = ((k + 0.5 + (hash(idx) - 0.5) * 0.3) / c) * total;
      let seg = 0;
      let a = p.pts[0];
      let b = p.pts[1 % p.pts.length];
      for (; seg < m; seg++) {
        a = p.pts[seg];
        b = p.pts[(seg + 1) % p.pts.length];
        const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (target <= sl || seg === m - 1) {
          const f = sl > 0 ? Math.min(1, target / sl) : 0;
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const dl = Math.hypot(dx, dy) || 1;
          const off = band > 0 ? (hash(idx + 7.7) - 0.5) * band : 0;
          s.x[idx] = (a[0] + dx * f) * R + (-dy / dl) * off;
          s.y[idx] = (a[1] + dy * f) * R + (dx / dl) * off;
          s.ang[idx] = Math.atan2(dy, dx);
          break;
        }
        target -= sl;
      }
      s.spin[idx] = p.spin ?? base.spin ?? 0;
      s.osc[idx] = p.osc ?? base.osc ?? 0;
    }
    o += c;
  });

  // ---- fills: low-discrepancy scatter inside the region
  if (nFill > 0) {
    const areas = fills.map((f) => {
      const [x0, y0, x1, y1] = f.bounds;
      let hit = 0;
      for (let k = 1; k <= 400; k++) {
        if (f.inside(x0 + (x1 - x0) * halton(k, 2), y0 + (y1 - y0) * halton(k, 3))) hit++;
      }
      return ((x1 - x0) * (y1 - y0) * hit) / 400;
    });
    const fw = fills.map((f, i) => areas[i] * (f.w ?? 1));
    const fwSum = fw.reduce((a, b) => a + b, 0) || 1;
    const fCounts = largestRemainder(fw.map((w) => (w / fwSum) * nFill), nFill);
    fills.forEach((f, fi) => {
      const [x0, y0, x1, y1] = f.bounds;
      const [cx, cy] = f.c ?? [0, 0];
      let placed = 0;
      for (let k = 1 + fi * 9973; placed < fCounts[fi] && k < 1 + fi * 9973 + fCounts[fi] * 80 + 400; k++) {
        const x = x0 + (x1 - x0) * halton(k, 2);
        const y = y0 + (y1 - y0) * halton(k, 3);
        if (!f.inside(x, y)) continue;
        const idx = o + placed;
        s.x[idx] = x * R;
        s.y[idx] = y * R;
        const ra = Math.atan2(y - cy, x - cx);
        s.ang[idx] =
          f.head === "up" ? Math.PI / 2 : f.head === "radial" ? ra : f.head === "swirl" ? ra + Math.PI / 2 : f.head;
        const sp = f.spin ?? base.spin ?? 0;
        s.spin[idx] = typeof sp === "function" ? sp(x, y) : sp;
        s.osc[idx] = f.osc ?? base.osc ?? 0;
        placed++;
      }
      // Region too small to place them all: stack the rest at its centre.
      for (; placed < fCounts[fi]; placed++) {
        const idx = o + placed;
        s.x[idx] = cx * R;
        s.y[idx] = cy * R;
        s.ang[idx] = Math.PI / 2;
      }
      o += fCounts[fi];
    });
  }
  return s;
}

function largestRemainder(shares: number[], total: number) {
  const floors = shares.map(Math.floor);
  let rem = total - floors.reduce((a, b) => a + b, 0);
  const order = shares.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rem > 0 && order.length; k = (k + 1) % order.length, rem--) floors[order[k][1]]++;
  return floors;
}

// ---------------------------------------------------------------- emblems

export function buildEmblem(kind: EmblemKind, n: number, L: number, R: number): FormationSlots {
  switch (kind) {
    case "strawhat": {
      // Wide brim, domed crown, a band of horizontal "straw" swords.
      const crown = arc(0, -0.1, 1, 0, Math.PI, 64).map(([x, y]): Pt => [x * 0.56, -0.1 + (y + 0.1) * 0.78]);
      const bandIn = (x: number, y: number) => y > -0.06 && y < 0.14 && (x / 0.56) ** 2 + ((y + 0.1) / 0.78) ** 2 < 1;
      return compose(
        n, L, R,
        [
          { pts: ellipse(0, -0.14, 1.0, 0.27), closed: true, w: 1.3 },
          { pts: crown, w: 1.1 },
          { pts: line(-0.55, -0.06, 0.55, -0.06), w: 0.6 },
          { pts: line(-0.535, 0.14, 0.535, 0.14), w: 0.6 },
        ],
        [{ inside: bandIn, bounds: [-0.56, -0.06, 0.56, 0.14], head: 0 }],
        0.22,
        { osc: 0.05 },
      );
    }

    case "fancrest": {
      // Round paper fan with a handle; the upper half is filled.
      const cy = 0.28;
      const r = 0.62;
      return compose(
        n, L, R,
        [
          { pts: circle(0, cy, r), closed: true, w: 1.3 },
          { pts: line(-r, cy, r, cy), w: 0.9 },
          { pts: [[-0.07, cy - r], [-0.07, -0.98], [0.07, -0.98], [0.07, cy - r]], w: 0.9 },
        ],
        [{ inside: (x, y) => y > cy && inCircle(x, y, 0, cy, r), bounds: [-r, cy, r, cy + r], head: "radial", c: [0, cy] }],
        0.35,
        { osc: 0.08 },
      );
    }

    case "tomoe": {
      // Ring with three comma-shaped tomoe that spin.
      const paths: PathSpec[] = [
        { pts: circle(0, 0, 1), closed: true, w: 1.2 },
        { pts: circle(0, 0, 0.5), closed: true, w: 0.5 },
      ];
      const heads: Pt[] = [];
      for (let k = 0; k < 3; k++) {
        const a = Math.PI / 2 + (k * TAU) / 3;
        heads.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5]);
        const tail: Pt[] = [];
        for (let u = 0; u <= 1.0001; u += 0.05) {
          const ta = a + 0.12 + u * 0.95;
          const tr = 0.5 + 0.15 * (1 - u);
          tail.push([Math.cos(ta) * tr, Math.sin(ta) * tr]);
        }
        paths.push({ pts: tail, w: 0.9 });
      }
      const inside = (x: number, y: number) => heads.some(([hx, hy]) => inCircle(x, y, hx, hy, 0.16)) || inCircle(x, y, 0, 0, 0.12);
      return compose(n, L, R, paths, [{ inside, bounds: [-0.7, -0.7, 0.7, 0.7], head: "swirl" }], 0.32, { spin: 0.9 });
    }

    case "jollyroger": {
      // Skull and crossbones.
      const cy = 0.32;
      const r = 0.46;
      const a0 = -0.85;
      const a1 = Math.PI + 0.85;
      const lx = Math.cos(a1) * r;
      const ly = cy + Math.sin(a1) * r;
      const paths: PathSpec[] = [
        { pts: arc(0, cy, r, a0, a1, 64), w: 1.2 },
        { pts: [[lx, ly], [-0.24, -0.22], [0.24, -0.22], [-lx, ly]], w: 1 },
        { pts: line(-0.12, -0.22, -0.12, -0.1), w: 0.5 },
        { pts: line(0, -0.22, 0, -0.1), w: 0.5 },
        { pts: line(0.12, -0.22, 0.12, -0.1), w: 0.5 },
        { pts: [[0, 0.16], [-0.055, 0.05], [0.055, 0.05]], closed: true, w: 0.6 },
        { pts: line(-0.82, -0.88, 0.82, -0.36), w: 1 },
        { pts: line(-0.82, -0.36, 0.82, -0.88), w: 1 },
      ];
      for (const [bx, by, dx, dy] of [
        [-0.82, -0.88, -0.05, 0.06],
        [0.82, -0.36, 0.05, 0.06],
        [-0.82, -0.36, -0.05, -0.06],
        [0.82, -0.88, 0.05, -0.06],
      ]) {
        paths.push({ pts: circle(bx + dx, by + dy, 0.065, 20), closed: true, w: 0.7 });
        paths.push({ pts: circle(bx - dx * 0.4, by - dy * 1.6, 0.065, 20), closed: true, w: 0.7 });
      }
      const eyes = (x: number, y: number) => inCircle(x, y, -0.17, 0.3, 0.11) || inCircle(x, y, 0.17, 0.3, 0.11);
      return compose(n, L, R, paths, [{ inside: eyes, bounds: [-0.3, 0.18, 0.3, 0.42], head: "up" }], 0.12, { osc: 0.04 });
    }

    case "crossedblades": {
      // Two long swords crossed in an X; swords point toward each blade's tip.
      const paths: PathSpec[] = [];
      for (const sx of [1, -1]) {
        const pom: Pt = [-0.72 * sx, -0.8];
        const tip: Pt = [0.8 * sx, 0.88];
        const dx = tip[0] - pom[0];
        const dy = tip[1] - pom[1];
        const len = Math.hypot(dx, dy);
        const ux = dx / len;
        const uy = dy / len;
        const g: Pt = [pom[0] + ux * 0.38, pom[1] + uy * 0.38];
        paths.push({ pts: [g, tip], w: 1.5 });
        paths.push({ pts: [pom, g], w: 0.9 });
        paths.push({ pts: line(g[0] - uy * 0.16, g[1] + ux * 0.16, g[0] + uy * 0.16, g[1] - ux * 0.16), w: 0.6 });
        paths.push({ pts: circle(pom[0], pom[1], 0.05, 16), closed: true, w: 0.6 });
      }
      return compose(n, L, R, paths, [], 0, { osc: 0.05 });
    }

    case "yinyang": {
      const dark = (x: number, y: number) => {
        if (!inCircle(x, y, 0, 0, 1)) return false;
        if (inCircle(x, y, 0, 0.5, 0.13)) return true;
        if (inCircle(x, y, 0, -0.5, 0.13)) return false;
        if (inCircle(x, y, 0, -0.5, 0.5)) return true;
        if (inCircle(x, y, 0, 0.5, 0.5)) return false;
        return x < 0;
      };
      return compose(
        n, L, R,
        [
          { pts: circle(0, 0, 1), closed: true, w: 1.2 },
          { pts: arc(0, 0.5, 0.5, -Math.PI / 2, Math.PI / 2, 40), w: 0.8 },
          { pts: arc(0, -0.5, 0.5, Math.PI / 2, (3 * Math.PI) / 2, 40), w: 0.8 },
        ],
        [{ inside: dark, bounds: [-1, -1, 1, 1], head: "swirl" }],
        0.5,
        { spin: 0.5 },
      );
    }

    case "sakura": {
      // Five notched petals, a filled centre and stamens.
      const paths: PathSpec[] = [];
      const petal: Pt[] = [];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        // Tapers to a soft shoulder at the tip (not to a point) so the notch reads cleanly.
        petal.push([-0.3 * Math.pow(Math.sin(Math.PI * t * 0.9), 0.8), 0.1 + t * 0.85]);
      }
      const full: Pt[] = [...petal, [0, 0.86], ...petal.slice().reverse().map(([x, y]): Pt => [-x, y])];
      for (let k = 0; k < 5; k++) {
        paths.push({ pts: rotPts(full, (k * TAU) / 5), closed: true, w: 1 });
        const a = Math.PI / 2 + (k * TAU) / 5 + TAU / 10;
        paths.push({ pts: line(0, 0, Math.cos(a) * 0.3, Math.sin(a) * 0.3), w: 0.4 });
      }
      return compose(n, L, R, paths, [{ inside: (x, y) => inCircle(x, y, 0, 0, 0.11), bounds: [-0.11, -0.11, 0.11, 0.11], head: "radial" }], 0.08, { spin: 0.2 });
    }

    case "magiccircle": {
      // Counter-rotating rings, hexagram and rune ticks.
      const outer = 0.25;
      const inner = -0.35;
      const paths: PathSpec[] = [
        { pts: circle(0, 0, 1), closed: true, w: 1, spin: outer },
        { pts: circle(0, 0, 0.9), closed: true, w: 0.8, spin: outer },
      ];
      const tri = (rot: number): Pt[] => [0, 1, 2].map((k): Pt => {
        const a = rot + (k * TAU) / 3;
        return [Math.cos(a) * 0.88, Math.sin(a) * 0.88];
      });
      paths.push({ pts: tri(Math.PI / 2), closed: true, w: 1, spin: inner });
      paths.push({ pts: tri(-Math.PI / 2), closed: true, w: 1, spin: inner });
      paths.push({ pts: circle(0, 0, 0.42), closed: true, w: 0.8, spin: inner });
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 2 + (k * TAU) / 6;
        paths.push({ pts: circle(Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0.07, 18), closed: true, w: 0.6, spin: inner });
      }
      for (let k = 0; k < 24; k++) {
        const a = (k * TAU) / 24;
        paths.push({ pts: line(Math.cos(a) * 0.9, Math.sin(a) * 0.9, Math.cos(a) * 1.0, Math.sin(a) * 1.0), w: 0.5, spin: outer });
      }
      return compose(n, L, R, paths, [], 0);
    }

    case "rippleeye": {
      const paths: PathSpec[] = [];
      [0.2, 0.37, 0.54, 0.71, 0.88].forEach((r, k) => {
        paths.push({ pts: circle(0, 0, r), closed: true, w: 1, spin: (k % 2 === 0 ? 1 : -1) * 0.22 });
      });
      return compose(n, L, R, paths, [{ inside: (x, y) => inCircle(x, y, 0, 0, 0.09), bounds: [-0.09, -0.09, 0.09, 0.09], head: "radial", spin: 0.3 }], 0.06);
    }

    case "energyorb": {
      // A swirling sphere of energy; the core spins fastest.
      return compose(
        n, L, R,
        [{ pts: circle(0, 0, 1), closed: true, w: 1, spin: 2.0 }],
        [{
          inside: (x, y) => inCircle(x, y, 0, 0, 0.97),
          bounds: [-1, -1, 1, 1],
          head: "swirl",
          spin: (x, y) => 3.4 - 2.2 * Math.hypot(x, y),
        }],
        0.8,
      );
    }

    case "leafswirl": {
      // A tilted leaf with a spiral inside.
      const side: Pt[] = [];
      for (let k = 0; k <= 30; k++) {
        const t = k / 30;
        side.push([-0.55 * Math.pow(Math.sin(Math.PI * t), 0.9), -0.8 + 1.8 * t]);
      }
      const leaf: Pt[] = [...side, ...side.slice(1, -1).reverse().map(([x, y]): Pt => [-x, y])];
      const spiral: Pt[] = [];
      for (let th = 0; th <= 4 * Math.PI; th += 0.08) {
        const r = 0.03 + 0.031 * th;
        spiral.push([Math.cos(th) * r, 0.05 + Math.sin(th) * r]);
      }
      const tilt = -0.45;
      return compose(
        n, L, R,
        [
          { pts: rotPts(leaf, tilt), closed: true, w: 1.2 },
          { pts: rotPts(spiral, tilt), w: 1.1 },
          { pts: rotPts(line(0, -0.8, 0.06, -1.0), tilt), w: 0.6 },
        ],
        [],
        0,
        { osc: 0.05 },
      );
    }

    case "crescent": {
      // Crescent moon with a twinkling four-point star.
      const moon = (x: number, y: number) => inCircle(x, y, 0, 0, 0.9) && !inCircle(x, y, 0.34, 0.16, 0.74);
      const star: Pt[] = [];
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 2 + (k * TAU) / 8;
        const r = k % 2 === 0 ? 0.2 : 0.05;
        star.push([0.62 + Math.cos(a) * r, 0.52 + Math.sin(a) * r]);
      }
      return compose(
        n, L, R,
        [{ pts: star, closed: true, w: 1 }],
        [{ inside: moon, bounds: [-0.9, -0.9, 0.9, 0.9], head: "swirl" }],
        0.85,
        { osc: 0.04 },
      );
    }
  }
}
