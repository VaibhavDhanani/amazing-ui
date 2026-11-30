// The imperative half of the reader: StPageFlip for the page-turn physics, pdf.js
// for page images and selectable text, lazy rendering around the current page, and
// input zones so the page middle stays selectable while edges and corners turn pages.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { FlipState, Orientation, PageFlip as PageFlipType } from "page-flip/dist/js/page-flip.module.js";
import { pdfjs, renderPage } from "./pdf";

export interface PageView {
  index: number;
  el: HTMLDivElement;
  img: HTMLImageElement;
  /** highlight layer (under the text) */
  marks: HTMLDivElement;
  text: HTMLDivElement;
  /** overlay above the text (bookmark ribbon) */
  over: HTMLDivElement;
  url: string | null;
  renderedWidth: number;
  textDone: boolean;
}

export interface Layout {
  left: number;
  top: number;
  width: number;
  height: number;
  pageWidth: number;
  portrait: boolean;
}

export type Zone = "prev" | "next" | "text" | "outside";

interface Options {
  host: HTMLElement;
  doc: PDFDocumentProxy;
  aspect: number;
  startPage: number;
  flippingTime?: number;
  onFlip: (page: number) => void;
  onState: (state: FlipState) => void;
  onLayout: (layout: Layout) => void;
  onPageReady: (index: number) => void;
}

const KEEP = 10; // pages kept rendered on each side of the current one
const WORD_RE = /[\p{L}][\p{L}'’-]*/gu;

export class BookEngine {
  readonly pages: PageView[] = [];
  private flip: PageFlipType | null = null;
  private opts: Options;
  private queue: number[] = [];
  private active = 0;
  private dead = false;
  private current = 0;
  private resizeObs: ResizeObserver | null = null;
  private wordMatch: ((w: string) => boolean) | null = null;
  private touch: { x: number; y: number; t: number } | null = null;

  constructor(opts: Options) {
    this.opts = opts;
    this.current = opts.startPage;
  }

  async init() {
    const { host, doc } = this.opts;
    const { PageFlip } = await import("page-flip/dist/js/page-flip.module.js");
    if (this.dead) return;

    const n = doc.numPages;
    for (let i = 0; i < n; i++) this.pages.push(this.makePage(i, n));

    const H = 1000;
    this.flip = new PageFlip(host, {
      width: Math.round(H * (this.opts.aspect || 0.7)),
      height: H,
      size: "stretch",
      minWidth: this.spreadThreshold(),
      maxWidth: 2400,
      minHeight: 320,
      maxHeight: 3400,
      autoSize: false,
      showCover: true,
      usePortrait: true,
      drawShadow: true,
      maxShadowOpacity: 0.55,
      flippingTime: this.opts.flippingTime ?? 850,
      mobileScrollSupport: true,
      showPageCorners: true,
      startPage: Math.min(Math.max(0, this.opts.startPage), n - 1),
      startZIndex: 2,
    });
    this.flip.on("flip", (e) => {
      this.current = e.data;
      this.opts.onFlip(e.data);
      this.schedule();
    });
    this.flip.on("changeState", (e) => this.opts.onState(e.data));
    this.flip.on("changeOrientation", (e) => this.relayout(e.data));
    this.flip.on("init", () => this.relayout());
    this.flip.loadFromHTML(this.pages.map((p) => p.el));
    fixHardPagePosition(this.flip.getPage(0));
    // StPageFlip pins the host to 2 × minWidth; the stage already sizes it.
    host.style.minWidth = "0";
    host.style.minHeight = "0";

    host.addEventListener("mousedown", this.onPointerDown, true);
    host.addEventListener("touchstart", this.onTouchStart, { capture: true, passive: true });
    host.addEventListener("touchend", this.onTouchEnd, { passive: true });
    host.addEventListener("mousemove", this.onHover);
    window.addEventListener("resize", this.onResize);
    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(host);
  }

  destroy() {
    this.dead = true;
    const { host } = this.opts;
    host.removeEventListener("mousedown", this.onPointerDown, true);
    host.removeEventListener("touchstart", this.onTouchStart, true);
    host.removeEventListener("touchend", this.onTouchEnd);
    host.removeEventListener("mousemove", this.onHover);
    window.removeEventListener("resize", this.onResize);
    this.resizeObs?.disconnect();
    try {
      this.flip?.destroy();
    } catch {
      /* already gone */
    }
    for (const p of this.pages) if (p.url) URL.revokeObjectURL(p.url);
    host.replaceChildren();
    host.classList.remove("stf__parent");
    host.removeAttribute("style");
  }

  // ------------------------------------------------------------- navigation

  get page() {
    return this.current;
  }
  get count() {
    return this.pages.length;
  }
  get orientation(): Orientation {
    return this.flip?.getOrientation() ?? "landscape";
  }
  get state(): FlipState {
    return this.flip?.getState() ?? "read";
  }

  next() {
    this.flip?.flipNext("bottom");
  }
  prev() {
    this.flip?.flipPrev("bottom");
  }
  goTo(index: number, animate = true) {
    if (!this.flip) return;
    const i = Math.min(Math.max(0, index), this.count - 1);
    if (animate && Math.abs(i - this.current) <= 6) this.flip.flip(i, "bottom");
    else {
      this.flip.turnToPage(i);
      this.current = this.flip.getCurrentPageIndex();
      this.opts.onFlip(this.current);
      this.schedule();
    }
  }

  /** Direction of the flip in progress, if any. */
  flipDirection(): "forward" | "back" | null {
    const calc = this.flip?.getFlipController().getCalculation();
    if (!calc) return null;
    return calc.getDirection() === 0 ? "forward" : "back";
  }

  /** Indexes of the pages currently open on the desk. */
  visible(): number[] {
    const c = this.current;
    const n = this.count;
    if (this.orientation === "portrait") return [c];
    if (c === 0) return [0];
    // In a spread with a cover, odd indexes are on the left.
    const left = c % 2 === 1 ? c : c - 1;
    return [left, left + 1].filter((i) => i >= 0 && i < n);
  }

  // ------------------------------------------------------------- pages

  private makePage(i: number, n: number): PageView {
    const el = document.createElement("div");
    el.className = `rb-page ${i === 0 ? "rb-right rb-cover" : i % 2 === 1 ? "rb-left" : "rb-right"}`;
    // StPageFlip decides which pages are hard boards: the cover, and the last page only
    // when it sits alone on the left (an even page count). Forcing the last page hard in
    // odd-length books made it a stiff, glossy board inside a normal spread.
    if (i === n - 1 && n > 1 && n % 2 === 0) el.classList.add("rb-back");
    el.dataset.index = String(i);

    const paper = document.createElement("div");
    paper.className = "rb-paper";
    const num = document.createElement("div");
    num.className = "rb-num";
    num.textContent = String(i + 1);
    const img = document.createElement("img");
    img.className = "rb-img";
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.addEventListener("load", () => el.classList.add("rb-ready"));
    const marks = document.createElement("div");
    marks.className = "rb-marks";
    const text = document.createElement("div");
    text.className = "textLayer";
    const over = document.createElement("div");
    over.className = "rb-over";
    paper.append(num, img, marks, text, over);
    el.append(paper);
    return { index: i, el, img, marks, text, over, url: null, renderedWidth: 0, textDone: false };
  }

  /** Device-pixel width each page should be rendered at, quantised to avoid re-renders on small resizes. */
  private targetWidth() {
    const pw = this.flip?.getBoundsRect().pageWidth ?? 600;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    return Math.min(2600, Math.ceil((pw * dpr) / 160) * 160);
  }

  private schedule() {
    if (!this.flip || this.dead) return;
    const c = this.current;
    const n = this.count;
    const order = [0, 1, 2, -1, 3, 4, -2, 5, 6, -3].map((d) => c + d).filter((i) => i >= 0 && i < n);
    const tw = this.targetWidth();
    this.queue = order.filter((i) => this.pages[i].renderedWidth < tw * 0.9 || !this.pages[i].textDone);
    for (let k = 0; k < 2; k++) this.pump();
    // Free memory far from the reader.
    for (const p of this.pages) {
      if (Math.abs(p.index - c) > KEEP && (p.url || p.textDone)) {
        if (p.url) URL.revokeObjectURL(p.url);
        p.url = null;
        p.img.removeAttribute("src");
        p.el.classList.remove("rb-ready");
        p.renderedWidth = 0;
        p.text.replaceChildren();
        p.textDone = false;
      }
    }
  }

  private pump() {
    if (this.active >= 2 || this.dead) return;
    const i = this.queue.shift();
    if (i === undefined) return;
    this.active++;
    this.renderOne(i)
      .catch((e) => console.warn("page render failed", i + 1, e))
      .finally(() => {
        this.active--;
        this.pump();
      });
  }

  private async renderOne(i: number) {
    const pv = this.pages[i];
    const page = await this.opts.doc.getPage(i + 1);
    if (this.dead) return;
    const tw = this.targetWidth();
    if (pv.renderedWidth < tw * 0.9) {
      const blob = await renderPage(page, tw);
      if (this.dead) return;
      const url = URL.createObjectURL(blob);
      if (pv.url) URL.revokeObjectURL(pv.url);
      pv.url = url;
      pv.img.src = url;
      pv.renderedWidth = tw;
    }
    if (!pv.textDone) {
      const { TextLayer } = await pdfjs();
      const viewport = page.getViewport({ scale: 1 });
      pv.text.replaceChildren();
      pv.text.style.setProperty("--raw-w", String(viewport.width));
      const layer = new TextLayer({ textContentSource: page.streamTextContent(), container: pv.text, viewport });
      await layer.render();
      if (this.dead) return;
      pv.textDone = true;
      this.decorate(pv);
    }
    this.opts.onPageReady(i);
  }

  // ------------------------------------------------------------- saved-word underlines

  setWordMatcher(match: ((w: string) => boolean) | null) {
    this.wordMatch = match;
    for (const p of this.pages) if (p.textDone) this.decorate(p);
  }

  private decorate(pv: PageView) {
    const spans = pv.text.querySelectorAll<HTMLSpanElement>("span:not(.markedContent)");
    for (const span of spans) {
      if (span.querySelector("mark")) span.textContent = span.textContent; // reset
      const match = this.wordMatch;
      if (!match) continue;
      const text = span.textContent ?? "";
      let last = 0;
      let frag: DocumentFragment | null = null;
      for (const m of text.matchAll(WORD_RE)) {
        const w = m[0].replace(/[’]/g, "'").replace(/'s$/i, "").replace(/['-]+$/, "");
        if (!match(w.toLowerCase())) continue;
        frag ??= document.createDocumentFragment();
        frag.append(text.slice(last, m.index));
        const mark = document.createElement("mark");
        mark.className = "rb-w";
        mark.dataset.w = w.toLowerCase();
        mark.textContent = m[0];
        frag.append(mark);
        last = m.index + m[0].length;
      }
      if (frag) {
        frag.append(text.slice(last));
        span.replaceChildren(frag);
      }
    }
  }

  // ------------------------------------------------------------- layout

  /**
   * StPageFlip shows one page when the host is narrower than 2 × minWidth. Show a spread
   * only when each page can be at least ~75% of the size it would have at full height.
   */
  private spreadThreshold() {
    const { clientHeight } = this.opts.host;
    return Math.max(200, Math.round(clientHeight * (this.opts.aspect || 0.7) * 0.75));
  }

  private onResize = () => {
    if (!this.flip || this.dead) return;
    this.flip.getSettings().minWidth = this.spreadThreshold();
    this.flip.update();
    this.relayout();
  };

  private relayout(orientation?: Orientation) {
    if (!this.flip || this.dead) return;
    const b = this.flip.getBoundsRect();
    const portrait = (orientation ?? this.flip.getOrientation()) === "portrait";
    const { host } = this.opts;
    host.style.setProperty("--page-w", String(b.pageWidth));
    host.classList.toggle("rb-portrait", portrait);
    this.opts.onLayout({ left: b.left, top: b.top, width: b.width, height: b.height, pageWidth: b.pageWidth, portrait });
    this.schedule();
  }

  // ------------------------------------------------------------- input zones

  /** Which part of the book a viewport point is over. */
  zoneAt(clientX: number, clientY: number): Zone {
    if (!this.flip) return "outside";
    const r = this.opts.host.getBoundingClientRect();
    const b = this.flip.getBoundsRect();
    const x = clientX - r.left - b.left;
    const y = clientY - r.top - b.top;
    if (y < 0 || y > b.height) return "outside";
    const pw = b.pageWidth;
    const single = this.orientation === "portrait" || this.current === 0;
    const lo = single ? pw : 0;
    const hi = this.orientation === "landscape" && this.count % 2 === 0 && this.current === this.count - 1 ? pw : 2 * pw;
    if (x < lo || x > hi) return "outside";
    const band = Math.max(26, pw * 0.11);
    if (x - lo < band) return "prev";
    if (hi - x < band) return "next";
    return "text";
  }

  /** Mouse presses in the page middle never reach StPageFlip, so text can be selected. */
  private onPointerDown = (e: MouseEvent) => {
    if (this.zoneAt(e.clientX, e.clientY) === "text" || (e.target as HTMLElement).closest(".rb-over button")) {
      e.stopPropagation();
    }
  };

  private onTouchStart = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    if (this.zoneAt(t.clientX, t.clientY) === "text") {
      e.stopPropagation();
      this.touch = { x: t.clientX, y: t.clientY, t: performance.now() };
    } else this.touch = null;
  };

  /** Quick horizontal swipes in the middle still turn pages. */
  private onTouchEnd = (e: TouchEvent) => {
    const s = this.touch;
    this.touch = null;
    const t = e.changedTouches[0];
    if (!s || !t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (Math.abs(dx) > 50 && Math.abs(dy) < 60 && performance.now() - s.t < 450) {
      if (dx < 0) this.next();
      else this.prev();
    }
  };

  private onHover = (e: MouseEvent) => {
    const z = this.zoneAt(e.clientX, e.clientY);
    if (this.opts.host.dataset.zone !== z) this.opts.host.dataset.zone = z;
  };
}

/**
 * StPageFlip draws a hard page (the cover and its inside) on the left side at x = 0 of
 * its container instead of at the book's left edge. In its demos the book fills the
 * container, so the two are the same; ReadBook centres the book on a wider desk, so
 * the inside of the cover swung around the edge of the screen instead of the spine.
 * Patch the shared prototype once to offset left pages by the book's left edge, exactly
 * as it already does for right pages and for every soft page.
 */
interface HardDrawablePage {
  element: HTMLElement;
  orientation: number; // 0 = left, 1 = right
  state: { hardDrawingAngle: number };
  render: { getRect(): { left: number; width: number; pageWidth: number } };
  drawHard(commonStyle?: string): void;
}
const PATCHED = Symbol.for("readbook.hardPageFix");

type PatchablePage = HardDrawablePage & { [PATCHED]?: boolean };

function fixHardPagePosition(page: unknown) {
  if (!page) return;
  const proto = Object.getPrototypeOf(page) as PatchablePage | null;
  if (!proto || typeof proto.drawHard !== "function" || proto[PATCHED]) return;
  proto.drawHard = function (this: HardDrawablePage, commonStyle = "") {
    const rect = this.render.getRect();
    const angle = this.state.hardDrawingAngle;
    const place =
      this.orientation === 0
        ? `transform-origin: ${rect.pageWidth}px 0; transform: translate3d(${rect.left}px, 0, 0) rotateY(${angle}deg);`
        : `transform-origin: 0 0; transform: translate3d(${rect.left + rect.width / 2}px, 0, 0) rotateY(${angle}deg);`;
    this.element.style.cssText = `${commonStyle}
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
      clip-path: none;
      -webkit-clip-path: none;
      ${place}`;
  };
  proto[PATCHED] = true;
}
