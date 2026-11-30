"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { BookEngine, type Layout } from "../_lib/book-engine";
import { all, byBook, get, patch, put, remove, uid, type Book, type Bookmark, type Highlight, type HighlightColor, type Rect, type Word } from "../_lib/db";
import { isSingleWord, normalizeWord } from "../_lib/dictionary";
import { pointInRects, selectionRects } from "../_lib/geometry";
import { useDbTick } from "../_lib/hooks";
import { getOutline, openPdf, type OutlineItem } from "../_lib/pdf";
import { setPrefs, usePrefs, type Theme } from "../_lib/prefs";
import { playPageTurn } from "../_lib/sound";
import { COLORS, Floating, HighlightCard, SelectionCard, WordCard, type Anchor } from "./Popovers";
import SidePanel, { type PanelTab } from "./SidePanel";
import styles from "./Reader.module.css";

type Pop =
  | { kind: "word"; word: string; context?: string; page: number; anchor: Anchor }
  | { kind: "selection"; text: string; rects: Rect[]; page: number; anchor: Anchor }
  | { kind: "highlight"; highlight: Highlight; anchor: Anchor; editing?: boolean };

const THEMES: { key: Theme; name: string }[] = [
  { key: "paper", name: "Paper" },
  { key: "white", name: "White" },
  { key: "sepia", name: "Sepia" },
  { key: "night", name: "Night" },
];

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = () => decodeURIComponent(window.location.hash.slice(1));

export default function Reader() {
  const id = useSyncExternalStore(subscribeHash, readHash, () => null);
  if (id === null) return <div className={styles.root} />;
  if (!id) return <Missing />;
  // "#<book id>" or "#<book id>@<page number>"
  const [bookId, pageNo] = id.split("@");
  const startAt = pageNo && Number.isFinite(Number(pageNo)) ? Number(pageNo) - 1 : undefined;
  return <ReaderView key={id} bookId={bookId} startAt={startAt} />;
}

function Missing({ message = "No book selected." }: { message?: string }) {
  return (
    <div className={`${styles.root} ${styles.missing}`}>
      <p>{message}</p>
      <Link href="/readbook">← Back to your library</Link>
    </div>
  );
}

const toAnchor = (r: { left: number; top: number; right: number; bottom: number }): Anchor => ({
  left: r.left,
  top: r.top,
  right: r.right,
  bottom: r.bottom,
});

/** Pages open on the desk for a given current index. */
function spreadOf(page: number, count: number, portrait: boolean) {
  if (portrait || page === 0) return [page];
  if (page === count - 1 && count % 2 === 0) return [page];
  return [page, page + 1].filter((i) => i < count);
}

function ReaderView({ bookId, startAt }: { bookId: string; startAt?: number }) {
  const prefs = usePrefs();
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  });

  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BookEngine | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [engine, setEngine] = useState<BookEngine | null>(null);
  const [page, setPage] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [outline, setOutline] = useState<OutlineItem[] | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [words, setWords] = useState<Word[]>([]);
  const [panel, setPanel] = useState<PanelTab | null>(null);
  const [lastTab, setLastTab] = useState<PanelTab>("contents");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pop, setPop] = useState<Pop | null>(null);
  const [flipping, setFlipping] = useState(false);
  const [flipDir, setFlipDir] = useState<"forward" | "back" | null>(null);
  const [chrome, setChrome] = useState(true);
  const [scrub, setScrub] = useState<number | null>(null);
  const tick = useDbTick("bookmarks", "highlights", "words");

  // ---------------------------------------------------------------- load book + pdf
  useEffect(() => {
    let alive = true;
    let opened: PDFDocumentProxy | null = null;
    (async () => {
      const b = await get("books", bookId);
      if (!b) throw new Error("This book isn't in your library on this device.");
      const file = await get("files", bookId);
      if (!file) throw new Error("The PDF for this book is missing.");
      const d = await openPdf(await file.blob.arrayBuffer());
      if (!alive) {
        void d.destroy();
        return;
      }
      opened = d;
      const start = startAt !== undefined && startAt >= 0 && startAt < b.pageCount ? startAt : b.page;
      setBook({ ...b, page: start });
      setPage(start);
      setDoc(d);
      document.title = `${b.title} · ReadBook`;
      void patch("books", bookId, { openedAt: Date.now() }, true);
      getOutline(d)
        .then((o) => alive && setOutline(o))
        .catch(() => alive && setOutline([]));
    })().catch((e: Error) => alive && setFailed(e.message || "Couldn't open this book."));
    return () => {
      alive = false;
      void opened?.destroy();
    };
  }, [bookId, startAt]);

  // ---------------------------------------------------------------- notes, bookmarks, words
  useEffect(() => {
    let alive = true;
    Promise.all([byBook("bookmarks", bookId), byBook("highlights", bookId), all("words")]).then(([b, h, w]) => {
      if (!alive) return;
      setBookmarks(b.sort((x, y) => x.page - y.page));
      setHighlights(h.sort((x, y) => x.page - y.page || (x.rects[0]?.y ?? 0) - (y.rects[0]?.y ?? 0)));
      setWords(w);
    });
    return () => {
      alive = false;
    };
  }, [bookId, tick]);

  // ---------------------------------------------------------------- the book itself
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!doc || !book || !host) return;
    let alive = true;
    const engine = new BookEngine({
      host,
      doc,
      aspect: book.aspect,
      startPage: book.page,
      onFlip: (p) => {
        setPage(p);
        setPop(null);
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => void patch("books", book.id, { page: p }, true), 400);
      },
      onState: (s) => {
        const moving = s === "flipping" || s === "user_fold";
        setFlipping(moving);
        setFlipDir(moving ? (engineRef.current?.flipDirection() ?? null) : null);
        if (s === "flipping" && prefsRef.current.sound) playPageTurn();
      },
      onLayout: setLayout,
      onPageReady: () => {},
    });
    engineRef.current = engine;
    engine.init().then(() => alive && setEngine(engine));
    return () => {
      alive = false;
      engine.destroy();
      engineRef.current = null;
      setEngine(null);
    };
  }, [doc, book]);

  // Saved words get a dotted underline wherever they appear.
  const wordMap = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  useEffect(() => {
    engine?.setWordMatcher(prefs.underlineWords && wordMap.size ? (w) => wordMap.has(w) : null);
  }, [wordMap, prefs.underlineWords, engine]);

  // ---------------------------------------------------------------- reading time
  const activity = useRef(0);
  useEffect(() => {
    if (!book) return;
    let seconds = book.seconds;
    activity.current = Date.now();
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - activity.current < 120_000) {
        seconds += 15;
        void patch("books", book.id, { seconds }, true);
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [book]);

  // ---------------------------------------------------------------- derived
  const count = book?.pageCount ?? 0;
  const portrait = layout?.portrait ?? false;
  const spread = useMemo(() => spreadOf(page, count, portrait), [page, count, portrait]);
  const spreadBookmarks = bookmarks.filter((b) => spread.includes(b.page));
  const bookWords = useMemo(() => words.filter((w) => w.bookId === bookId).sort((a, b) => b.createdAt - a.createdAt), [words, bookId]);

  const go = useCallback((p: number) => {
    engineRef.current?.goTo(p);
    setPanel(null);
  }, []);

  const toggleBookmark = useCallback(
    (target?: number) => {
      const pages = target === undefined ? spread : [target];
      const existing = bookmarks.filter((b) => pages.includes(b.page));
      if (existing.length) existing.forEach((b) => void remove("bookmarks", b.id));
      else void put("bookmarks", { id: uid(), bookId, page: pages[0], note: "", createdAt: Date.now() });
    },
    [spread, bookmarks, bookId],
  );

  // ---------------------------------------------------------------- selection → lookup / highlight
  const inspectSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const start = range.startContainer;
    const el = start.nodeType === 1 ? (start as Element) : start.parentElement;
    const pageEl = el?.closest<HTMLElement>(".rb-page");
    if (!pageEl || !hostRef.current?.contains(pageEl) || !el?.closest(".textLayer")) return;
    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (!text) return;
    const index = Number(pageEl.dataset.index);
    const anchor = toAnchor(range.getBoundingClientRect());
    if (isSingleWord(text)) {
      const word = normalizeWord(text);
      const context = (el.closest("span")?.textContent ?? "").trim();
      setPop({ kind: "word", word, context, page: index, anchor });
    } else {
      const rects = selectionRects(range, pageEl.getBoundingClientRect());
      if (rects.length) setPop({ kind: "selection", text: text.slice(0, 4000), rects, page: index, anchor });
    }
  }, []);

  // Touch devices select with a long press; watch the selection settle.
  useEffect(() => {
    if (!window.matchMedia("(hover: none)").matches) return;
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(inspectSelection, 450);
    };
    document.addEventListener("selectionchange", on);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", on);
    };
  }, [inspectSelection]);

  const onBookClick = (e: React.MouseEvent) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const t = e.target as HTMLElement;
    const mark = t.closest<HTMLElement>("mark.rb-w");
    const pageEl = t.closest<HTMLElement>(".rb-page");
    if (!pageEl) return;
    const index = Number(pageEl.dataset.index);
    if (mark?.dataset.w) {
      setPop({
        kind: "word",
        word: mark.dataset.w,
        context: mark.parentElement?.textContent ?? "",
        page: index,
        anchor: toAnchor(mark.getBoundingClientRect()),
      });
      return;
    }
    const r = pageEl.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    const hit = highlights.find((h) => h.page === index && pointInRects(x, y, h.rects));
    if (hit) setPop({ kind: "highlight", highlight: hit, anchor: { left: e.clientX, right: e.clientX, top: e.clientY - 8, bottom: e.clientY + 8 } });
  };

  const addHighlight = async (color: HighlightColor, withNote: boolean) => {
    if (pop?.kind !== "selection") return;
    const h: Highlight = {
      id: uid(),
      bookId,
      page: pop.page,
      rects: pop.rects,
      text: pop.text,
      color,
      note: "",
      createdAt: Date.now(),
    };
    await put("highlights", h);
    window.getSelection()?.removeAllRanges();
    setPop(withNote ? { kind: "highlight", highlight: h, anchor: pop.anchor, editing: true } : null);
  };

  const closePop = useCallback(() => setPop(null), []);

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof Element && t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const eng = engineRef.current;
      switch (e.key) {
        case "ArrowRight":
        case "PageDown":
        case " ":
          e.preventDefault();
          eng?.next();
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          eng?.prev();
          break;
        case "Home":
          eng?.goTo(0, false);
          break;
        case "End":
          eng?.goTo(count - 1, false);
          break;
        case "b":
        case "B":
          toggleBookmark();
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "Escape":
          setPop(null);
          setPanel(null);
          setSettingsOpen(false);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, toggleBookmark]);

  // ---------------------------------------------------------------- chrome auto-hide
  const keepChrome = !!(panel || settingsOpen || pop);
  const keepRef = useRef(keepChrome);
  useEffect(() => {
    keepRef.current = keepChrome;
  });
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wake = () => {
    activity.current = Date.now();
    if (!chrome) setChrome(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!window.matchMedia("(hover: hover)").matches) return;
    hideTimer.current = setTimeout(() => {
      if (!keepRef.current) setChrome(false);
    }, 3200);
  };
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  if (failed) return <Missing message={failed} />;

  // ---------------------------------------------------------------- desk geometry
  // The shadow and page edges sit under whichever sides of the book are open. During a
  // flip a side shows only if it is open both before and after: closing the cover lifts
  // the left side away at once, opening it lands the left side only at the end.
  let desk: React.CSSProperties | null = null;
  let leftStack = 0;
  let rightStack = 0;
  if (layout && count) {
    const pw = layout.pageWidth;
    const sidesOf = (p: number) => ({
      left: !(portrait || p === 0),
      right: !(!portrait && p === count - 1 && count % 2 === 0),
    });
    const target =
      flipDir === null
        ? page
        : portrait
          ? Math.min(count - 1, Math.max(0, page + (flipDir === "forward" ? 1 : -1)))
          : flipDir === "forward"
            ? Math.min(count - 1, page === 0 ? 1 : page + 2)
            : page <= 1
              ? 0
              : page - 2;
    const now = sidesOf(page);
    const next = sidesOf(target);
    const left = now.left && next.left;
    const right = now.right && next.right;
    const x0 = layout.left + (left ? 0 : pw);
    const x1 = layout.left + (right ? 2 * pw : pw);
    const read = count > 1 ? page / (count - 1) : 0;
    const max = Math.min(16, 3 + count / 40);
    leftStack = left ? 1.5 + max * read : 0;
    rightStack = right ? 1.5 + max * (1 - read) : 0;
    desk = { left: x0, top: layout.top, width: Math.max(0, x1 - x0), height: layout.height };
  }
  const overlayPages = engine
    ? engine.pages.filter((p) => p.index >= page - 3 && p.index <= page + 4)
    : [];
  const pct = count > 1 ? Math.round((page / (count - 1)) * 100) : 0;
  const label = spread.length === 2 ? `${spread[0] + 1}–${spread[1] + 1}` : `${spread[0] + 1}`;
  const savedForPop = pop?.kind === "word" ? wordMap.get(pop.word.toLowerCase()) : undefined;

  return (
    <div
      className={`${styles.root} ${styles[`theme_${prefs.theme}`]} ${chrome || keepChrome ? "" : styles.calm}`}
      onMouseMove={wake}
      onTouchStart={wake}
      onKeyDown={wake}
    >
      {/* ------------------------------------------------ top bar */}
      <header className={styles.top}>
        <Link href="/readbook" className={styles.back} aria-label="Back to library">
          <BackIcon />
          <span>Library</span>
        </Link>
        <div className={styles.bookTitle} title={book?.title}>
          {book?.title ?? "Opening…"}
        </div>
        <div className={styles.tools}>
          <button
            className={`${styles.tool} ${panel ? styles.toolOn : ""}`}
            onClick={() => setPanel(panel ? null : lastTab)}
            aria-label="Contents, bookmarks and notes"
            title="Contents & notes"
          >
            <ListIcon />
          </button>
          <button
            className={`${styles.tool} ${spreadBookmarks.length ? styles.toolMarked : ""}`}
            onClick={() => toggleBookmark()}
            aria-label={spreadBookmarks.length ? "Remove bookmark" : "Bookmark this page"}
            aria-pressed={spreadBookmarks.length > 0}
            title="Bookmark (B)"
          >
            <RibbonIcon filled={spreadBookmarks.length > 0} />
          </button>
          <div className={styles.settingsWrap}>
            <button
              className={`${styles.tool} ${settingsOpen ? styles.toolOn : ""}`}
              onClick={() => setSettingsOpen((v) => !v)}
              aria-label="Reading settings"
              aria-expanded={settingsOpen}
              title="Reading settings"
            >
              <span className={styles.aa}>Aa</span>
            </button>
            {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
          </div>
          <button className={styles.tool} onClick={toggleFullscreen} aria-label="Full screen" title="Full screen (F)">
            <ExpandIcon />
          </button>
        </div>
      </header>

      {/* ------------------------------------------------ desk + book */}
      {/* Dynamic classes live here, not on the book host: React rewrites a className it
          owns, which would wipe the classes StPageFlip and BookEngine add to the host. */}
      <main className={`${styles.stage} ${prefs.underlineWords ? styles.underline : ""} ${flipping ? styles.flipping : ""}`}>
        {desk && (
          <div className={styles.desk} aria-hidden>
            <div className={styles.bookShadow} style={desk} />
            <div className={styles.stackLeft} style={{ ...desk, width: leftStack, left: (desk.left as number) - leftStack }} />
            <div
              className={styles.stackRight}
              style={{ ...desk, width: rightStack, left: (desk.left as number) + (desk.width as number) }}
            />
          </div>
        )}
        <div
          ref={hostRef}
          className={styles.book}
          onMouseUp={() => setTimeout(inspectSelection, 0)}
          onClick={onBookClick}
        />
        {!engine && <div className={styles.opening}>Opening your book…</div>}
      </main>

      {/* ------------------------------------------------ bottom bar */}
      <footer className={styles.bottom}>
        <button className={styles.tool} onClick={() => engineRef.current?.prev()} aria-label="Previous page" disabled={page === 0}>
          <ChevronIcon dir="left" />
        </button>
        <div className={styles.scrubber}>
          <input
            type="range"
            min={1}
            max={Math.max(1, count)}
            value={(scrub ?? page) + 1}
            onChange={(e) => setScrub(Number(e.target.value) - 1)}
            onPointerUp={() => {
              if (scrub !== null) engineRef.current?.goTo(scrub, false);
              setScrub(null);
            }}
            onKeyUp={() => {
              if (scrub !== null) engineRef.current?.goTo(scrub, false);
              setScrub(null);
            }}
            aria-label="Page"
            style={{ ["--p" as string]: `${count > 1 ? ((scrub ?? page) / (count - 1)) * 100 : 0}%` }}
          />
          <div className={styles.pageLabel}>
            {scrub !== null ? `Go to page ${scrub + 1}` : count ? `Page ${label} of ${count} · ${pct}%` : ""}
          </div>
        </div>
        <button
          className={styles.tool}
          onClick={() => engineRef.current?.next()}
          aria-label="Next page"
          disabled={spread[spread.length - 1] >= count - 1}
        >
          <ChevronIcon dir="right" />
        </button>
      </footer>

      {/* ------------------------------------------------ per-page overlays (flip with the page) */}
      {overlayPages.map((pv) => {
        const hs = highlights.filter((h) => h.page === pv.index);
        const bm = bookmarks.find((b) => b.page === pv.index);
        return [
          hs.length > 0 &&
            createPortal(
              hs.flatMap((h) =>
                h.rects.map((r, i) => (
                  <div
                    key={`${h.id}-${i}`}
                    className={`rb-hl rb-hl-${h.color}`}
                    style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
                  >
                    {h.note && i === 0 ? <span className="rb-hl-note" /> : null}
                  </div>
                )),
              ),
              pv.marks,
              `m${pv.index}`,
            ),
          createPortal(
            <button
              className={`rb-ribbon ${bm ? "rb-ribbon-on" : ""}`}
              onClick={() => toggleBookmark(pv.index)}
              aria-label={bm ? `Remove bookmark from page ${pv.index + 1}` : `Bookmark page ${pv.index + 1}`}
              title={bm ? "Remove bookmark" : "Bookmark this page"}
            />,
            pv.over,
            `o${pv.index}`,
          ),
        ];
      })}

      {/* ------------------------------------------------ side panel + popovers */}
      {panel && (
        <SidePanel
          tab={panel}
          onTab={(t) => {
            setPanel(t);
            setLastTab(t);
          }}
          onClose={() => setPanel(null)}
          onGo={go}
          current={spread}
          pageCount={count}
          outline={outline}
          bookmarks={bookmarks}
          highlights={highlights}
          words={bookWords}
        />
      )}

      {pop && book && (
        <Floating key={JSON.stringify(pop.anchor)} anchor={pop.anchor} onClose={closePop} label={pop.kind === "word" ? `Meaning of ${pop.word}` : "Selection"}>
          {pop.kind === "word" ? (
            <WordCard
              word={pop.word}
              context={pop.context}
              page={pop.page}
              bookId={bookId}
              bookTitle={book.title}
              saved={savedForPop}
              lang={prefs.lang}
            />
          ) : pop.kind === "selection" ? (
            <SelectionCard text={pop.text} lang={prefs.lang} onHighlight={addHighlight} onDone={closePop} />
          ) : (
            <HighlightCard key={pop.highlight.id} highlight={pop.highlight} startEditing={pop.editing} onClose={closePop} />
          )}
        </Floating>
      )}
    </div>
  );
}

function Settings({ onClose }: { onClose: () => void }) {
  const prefs = usePrefs();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest(`.${styles.settingsWrap}`)) onClose();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [onClose]);

  return (
    <div ref={ref} className={styles.settings} role="dialog" aria-label="Reading settings">
      <div className={styles.label}>Page colour</div>
      <div className={styles.themes}>
        {THEMES.map((t) => (
          <button
            key={t.key}
            className={`${styles.themeBtn} ${styles[`swatch_${t.key}`]} ${prefs.theme === t.key ? styles.themeOn : ""}`}
            onClick={() => setPrefs({ theme: t.key })}
            aria-pressed={prefs.theme === t.key}
          >
            <span>Aa</span>
            {t.name}
          </button>
        ))}
      </div>
      <label className={styles.toggle}>
        <span>Page-turn sound</span>
        <input type="checkbox" checked={prefs.sound} onChange={(e) => setPrefs({ sound: e.target.checked })} />
      </label>
      <label className={styles.toggle}>
        <span>Underline saved words</span>
        <input type="checkbox" checked={prefs.underlineWords} onChange={(e) => setPrefs({ underlineWords: e.target.checked })} />
      </label>
      <div className={styles.legend}>
        <div className={styles.label}>Highlight colours</div>
        <div className={styles.legendDots}>
          {COLORS.map((c) => (
            <span key={c.key} style={{ background: c.css }} title={c.name} />
          ))}
        </div>
      </div>
      <div className={styles.shortcuts}>
        <kbd>←</kbd> <kbd>→</kbd> turn · <kbd>B</kbd> bookmark · <kbd>F</kbd> full screen · double-click a word to look it up
      </div>
    </div>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

// ------------------------------------------------------------------ icons
const svg = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const BackIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
const ListIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
  </svg>
);
const RibbonIcon = ({ filled }: { filled: boolean }) => (
  <svg {...svg} fill={filled ? "currentColor" : "none"} aria-hidden>
    <path d="M7 3h10v18l-5-4-5 4Z" />
  </svg>
);
const ExpandIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);
const ChevronIcon = ({ dir }: { dir: "left" | "right" }) => (
  <svg {...svg} aria-hidden>
    <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);
