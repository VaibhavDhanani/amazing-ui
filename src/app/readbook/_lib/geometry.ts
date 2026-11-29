import type { Rect } from "./db";

/**
 * Turn a selection's client rects into tidy per-line rectangles relative to the page
 * (0..1 units). pdf.js text spans overlap, so rects on one line are merged.
 */
export function selectionRects(range: Range, page: DOMRect): Rect[] {
  const raw = [...range.getClientRects()]
    .map((r) => ({
      x: (Math.max(r.left, page.left) - page.left) / page.width,
      y: (r.top - page.top) / page.height,
      w: (Math.min(r.right, page.right) - Math.max(r.left, page.left)) / page.width,
      h: r.height / page.height,
    }))
    // drop empty boxes, boxes outside the page and pdf.js's full-page helper element
    .filter((r) => r.w > 0.002 && r.h > 0.002 && r.h < 0.12 && r.y > -0.01 && r.y + r.h < 1.01)
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const lines: Rect[] = [];
  for (const r of raw) {
    const line = lines.find((l) => {
      const overlap = Math.min(l.y + l.h, r.y + r.h) - Math.max(l.y, r.y);
      return overlap > Math.min(l.h, r.h) * 0.5;
    });
    if (!line) {
      lines.push({ ...r });
      continue;
    }
    const x1 = Math.min(line.x, r.x);
    const x2 = Math.max(line.x + line.w, r.x + r.w);
    const y1 = Math.min(line.y, r.y);
    const y2 = Math.max(line.y + line.h, r.y + r.h);
    Object.assign(line, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }
  const round = (v: number) => Math.round(v * 10000) / 10000;
  return lines.map((l) => ({ x: round(l.x), y: round(l.y), w: round(l.w), h: round(l.h) }));
}

export function pointInRects(x: number, y: number, rects: Rect[], pad = 0.003) {
  return rects.some((r) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad);
}
