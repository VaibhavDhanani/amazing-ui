"use client";

import Link from "next/link";
import { useState } from "react";
import { put, remove, type Bookmark, type Highlight, type Word } from "../_lib/db";
import type { OutlineItem } from "../_lib/pdf";
import { COLORS, TrashIcon } from "./Popovers";
import styles from "./Reader.module.css";

export type PanelTab = "contents" | "bookmarks" | "notes" | "words";

const TABS: { key: PanelTab; label: string }[] = [
  { key: "contents", label: "Contents" },
  { key: "bookmarks", label: "Bookmarks" },
  { key: "notes", label: "Highlights" },
  { key: "words", label: "Words" },
];

export default function SidePanel(props: {
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onClose: () => void;
  onGo: (page: number) => void;
  current: number[];
  pageCount: number;
  outline: OutlineItem[] | null;
  bookmarks: Bookmark[];
  highlights: Highlight[];
  words: Word[];
}) {
  const { tab, onTab, onClose, onGo, current, pageCount, outline, bookmarks, highlights, words } = props;
  const [filter, setFilter] = useState<string | null>(null);
  const shown = filter ? highlights.filter((h) => h.color === filter) : highlights;

  return (
    <>
      <div className={styles.panelBack} onClick={onClose} />
      <aside className={styles.panel} aria-label="Book panel">
        <div className={styles.tabs} role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? styles.tabOn : ""}
              onClick={() => onTab(t.key)}
            >
              {t.label}
              {t.key === "bookmarks" && bookmarks.length ? <i>{bookmarks.length}</i> : null}
              {t.key === "notes" && highlights.length ? <i>{highlights.length}</i> : null}
              {t.key === "words" && words.length ? <i>{words.length}</i> : null}
            </button>
          ))}
          <button className={styles.panelClose} onClick={onClose} aria-label="Close panel">
            ×
          </button>
        </div>

        <div className={styles.panelBody}>
          {tab === "contents" &&
            (outline === null ? (
              <p className={styles.empty}>Reading contents…</p>
            ) : outline.length ? (
              <Outline items={outline} onGo={onGo} current={current[0]} depth={0} />
            ) : (
              <div className={styles.empty}>
                <p>This PDF has no table of contents.</p>
                <JumpTo pageCount={pageCount} onGo={onGo} />
              </div>
            ))}

          {tab === "bookmarks" &&
            (bookmarks.length ? (
              <ul className={styles.list}>
                {bookmarks.map((b) => (
                  <li key={b.id} className={current.includes(b.page) ? styles.itemOn : ""}>
                    <button className={styles.itemMain} onClick={() => onGo(b.page)}>
                      <span className={styles.ribbonDot} />
                      <span>Page {b.page + 1}</span>
                    </button>
                    <input
                      className={styles.itemNote}
                      defaultValue={b.note}
                      placeholder="Add a label…"
                      onBlur={(e) => e.target.value.trim() !== b.note && put("bookmarks", { ...b, note: e.target.value.trim() })}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    />
                    <button className={styles.itemDel} onClick={() => remove("bookmarks", b.id)} aria-label="Remove bookmark">
                      <TrashIcon />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>
                No bookmarks yet. Press <kbd>B</kbd> or click the ribbon at the top of a page.
              </p>
            ))}

          {tab === "notes" && (
            <>
              {highlights.length > 0 && (
                <div className={styles.filters}>
                  <button className={!filter ? styles.filterOn : ""} onClick={() => setFilter(null)}>
                    All
                  </button>
                  {COLORS.filter((c) => highlights.some((h) => h.color === c.key)).map((c) => (
                    <button
                      key={c.key}
                      className={filter === c.key ? styles.filterOn : ""}
                      onClick={() => setFilter(c.key)}
                      aria-label={`Only ${c.name}`}
                    >
                      <span style={{ background: c.css }} />
                    </button>
                  ))}
                </div>
              )}
              {shown.length ? (
                <ul className={styles.notes}>
                  {shown.map((h) => (
                    <li key={h.id}>
                      <button onClick={() => onGo(h.page)}>
                        <span className={styles.notePage}>Page {h.page + 1}</span>
                        <span className={styles.noteText} style={{ borderColor: COLORS.find((c) => c.key === h.color)?.css }}>
                          {h.text}
                        </span>
                        {h.note && <span className={styles.noteNote}>{h.note}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>Select text on a page and pick a colour to highlight it.</p>
              )}
            </>
          )}

          {tab === "words" && (
            <>
              {words.length ? (
                <ul className={styles.notes}>
                  {words.map((w) => (
                    <li key={w.id}>
                      <button onClick={() => w.page !== undefined && onGo(w.page)}>
                        <span className={styles.wordRow}>
                          <b>{w.word}</b>
                          {w.translation && <span>{w.translation}</span>}
                        </span>
                        {(w.note || w.meanings[0]?.defs[0]) && (
                          <span className={styles.noteNote}>{w.note || w.meanings[0].defs[0]}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>Double-click any word on a page to look it up and save it.</p>
              )}
              <Link href="/readbook/words" className={styles.allWords}>
                All my words & practice →
              </Link>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

function Outline({ items, onGo, current, depth }: { items: OutlineItem[]; onGo: (p: number) => void; current: number; depth: number }) {
  return (
    <ul className={styles.outline} style={{ paddingLeft: depth ? 14 : 0 }}>
      {items.map((it, i) => (
        <li key={`${it.title}-${i}`}>
          <button disabled={it.page === null} onClick={() => it.page !== null && onGo(it.page)} className={depth === 0 ? styles.outlineTop : ""}>
            <span>{it.title}</span>
            {it.page !== null && <small>{it.page + 1}</small>}
          </button>
          {it.items.length > 0 && <Outline items={it.items} onGo={onGo} current={current} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

function JumpTo({ pageCount, onGo }: { pageCount: number; onGo: (p: number) => void }) {
  return (
    <form
      className={styles.jump}
      onSubmit={(e) => {
        e.preventDefault();
        const v = Number(new FormData(e.currentTarget).get("page"));
        if (v >= 1 && v <= pageCount) onGo(v - 1);
      }}
    >
      <label>
        Go to page
        <input name="page" type="number" min={1} max={pageCount} placeholder={`1–${pageCount}`} />
      </label>
      <button type="submit">Go</button>
    </form>
  );
}
