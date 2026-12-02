// Turns a name into sword slots. The text is drawn on an offscreen canvas, n points
// are spread evenly over the letters on a hexagonal grid sized to their area, and each
// point takes the direction of the stroke it sits on (the long axis of the ink around
// it), so blades line up along the letters instead of crossing them.

export const MAX_NAME = 24;
/** Written when Name mode is on but nobody has typed a name yet. */
export const DEFAULT_NAME = "Almighty";

export interface TextSlots {
  /** Offsets from the centre of the text, in CSS px, y up. */
  x: Float32Array;
  y: Float32Array;
  /** Heading along the stroke, radians. */
  ang: Float32Array;
  minX: number;
  maxX: number;
}

const WEIGHT = 800;
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';
const LINE = 1.12; // line height, in ems
const MAX_PIXELS = 2_500_000; // raster budget; big screens draw at a lower resolution

const hash = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Keep what a person could type as a name: no control characters, single spaces, capped length. */
export function cleanName(raw: string) {
  const flat = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").replace(/\s+/g, " ");
  return Array.from(flat).slice(0, MAX_NAME).join("");
}

let canvas: HTMLCanvasElement | null = null;

/** One line, or two balanced lines when that lets the letters be larger. */
function layout(ctx: CanvasRenderingContext2D, text: string, boxW: number, boxH: number) {
  ctx.font = `${WEIGHT} 100px ${FONT}`;
  const widthOf = (lines: string[]) => Math.max(...lines.map((l) => ctx.measureText(l).width)) / 100;
  const options: string[][] = [[text]];
  const words = text.split(" ");
  if (words.length > 1) {
    let best = [text];
    let bestW = Infinity;
    for (let k = 1; k < words.length; k++) {
      const lines = [words.slice(0, k).join(" "), words.slice(k).join(" ")];
      const w = widthOf(lines);
      if (w < bestW) {
        bestW = w;
        best = lines;
      }
    }
    options.push(best);
  }
  let pick = options[0];
  let size = 0;
  for (const lines of options) {
    const s = Math.min(boxW / Math.max(0.01, widthOf(lines)), boxH / (lines.length * LINE));
    // A second line has to earn its place: clearly larger letters.
    if (s > size * (lines.length > 1 ? 1.15 : 1)) {
      size = s;
      pick = lines;
    }
  }
  return { lines: pick, size, width: widthOf(pick) * size };
}

export function buildText(text: string, n: number, boxW: number, boxH: number): TextSlots {
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { lines, size, width } = layout(ctx, text, boxW, boxH);

  // Raster in canvas px; `res` canvas px per CSS px.
  const pad = size * 0.3;
  const cssW = width + pad * 2;
  const cssH = lines.length * size * LINE + pad * 2;
  const res = Math.min(1, Math.sqrt(MAX_PIXELS / (cssW * cssH)));
  const cw = Math.max(1, Math.ceil(cssW * res));
  const ch = Math.max(1, Math.ceil(cssH * res));
  canvas.width = cw;
  canvas.height = ch;
  ctx.clearRect(0, 0, cw, ch);
  ctx.font = `${WEIGHT} ${size * res}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  lines.forEach((l, k) => ctx.fillText(l, cw / 2, (pad + size * LINE * (k + 0.5)) * res));

  const px = ctx.getImageData(0, 0, cw, ch).data;
  const mask = new Uint8Array(cw * ch);
  let area = 0;
  let x0 = cw;
  let y0 = ch;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (px[(y * cw + x) * 4 + 3] < 110) continue;
      mask[y * cw + x] = 1;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }

  const out: TextSlots = { x: new Float32Array(n), y: new Float32Array(n), ang: new Float32Array(n), minX: 0, maxX: 0 };
  if (!area) return out; // nothing drawable (e.g. only spaces): everyone gathers at the centre

  // Hex grid over the ink, spacing tuned until it holds n points (or a few more).
  // Points keep a small margin inside the edges, so wide shapes don't fray the outline.
  const ink = (x: number, y: number) => x >= 0 && y >= 0 && x < cw && y < ch && mask[y * cw + x] === 1;
  let e = Math.max(1, Math.round(size * res * 0.04));
  {
    // Scripts with thin strokes would lose whole strokes to the margin: skip it for them.
    let kept = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (mask[y * cw + x] && ink(x - e, y) && ink(x + e, y) && ink(x, y - e) && ink(x, y + e)) kept++;
      }
    }
    if (kept < area * 0.55) e = 0;
  }
  const pts: number[] = [];
  const sample = (s: number) => {
    pts.length = 0;
    const dy = s * 0.866;
    let row = 0;
    for (let y = y0 + dy / 2; y <= y1; y += dy, row++) {
      for (let x = x0 + (row % 2 ? s : s / 2); x <= x1; x += s) {
        const xi = x | 0;
        const yi = y | 0;
        if (ink(xi, yi) && ink(xi - e, yi) && ink(xi + e, yi) && ink(xi, yi - e) && ink(xi, yi + e)) pts.push(x, y);
      }
    }
    return pts.length / 2;
  };
  let s = Math.max(0.5, Math.sqrt(area / (n * 0.866)));
  let m = sample(s);
  for (let it = 0; it < 12 && (m < n || m > n * 1.04); it++) {
    s = Math.max(0.5, s * Math.sqrt(m / n) * (m < n ? 0.99 : 1));
    m = sample(s);
    if (s === 0.5) break;
  }

  // Stroke direction: long axis of the ink in a window about one stroke wide.
  const rw = Math.max(2, Math.round(size * res * 0.11));
  const step = Math.max(1, Math.floor(rw / 5));
  const strokeAngle = (cx: number, cy: number) => {
    let c = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    const xi = cx | 0;
    const yi = cy | 0;
    for (let dy = -rw; dy <= rw; dy += step) {
      const y = yi + dy;
      if (y < 0 || y >= ch) continue;
      for (let dx = -rw; dx <= rw; dx += step) {
        const x = xi + dx;
        if (x < 0 || x >= cw || !mask[y * cw + x]) continue;
        c++;
        sx += dx;
        sy += dy;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
      }
    }
    if (c < 2) return Math.PI / 2;
    const mx = sx / c;
    const my = sy / c;
    // Canvas y points down; the engine's points up, hence the minus.
    let a = -0.5 * Math.atan2(2 * (sxy / c - mx * my), sxx / c - mx * mx - (syy / c - my * my));
    // Blades on a line could face either way: point them right, and up on near-vertical strokes.
    if (a > Math.PI / 2) a -= Math.PI;
    if (a < -Math.PI / 2 + 0.35) a += Math.PI;
    return a;
  };

  const cx = (x0 + x1 + 1) / 2;
  const cy = (y0 + y1 + 1) / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let k = 0; k < n; k++) {
    // Even thinning when the grid holds extras; stacked repeats when the ink is too small for n.
    const j = m >= n ? Math.floor((k * m) / n) : k < m ? k : Math.floor(hash(k) * m);
    const jit = m >= n ? 0.3 : 0.6;
    const gx = pts[j * 2] + (hash(k * 3 + 1) - 0.5) * s * jit;
    const gy = pts[j * 2 + 1] + (hash(k * 3 + 2) - 0.5) * s * jit;
    const x = (gx - cx) / res;
    out.x[k] = x;
    out.y[k] = -(gy - cy) / res;
    out.ang[k] = strokeAngle(pts[j * 2], pts[j * 2 + 1]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  out.minX = minX;
  out.maxX = maxX;
  return out;
}
