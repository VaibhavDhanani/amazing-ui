"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { put, remove, type Highlight, type HighlightColor, type Word } from "../_lib/db";
import { define, LANGUAGES, speak, translate, type Definition } from "../_lib/dictionary";
import { setPrefs } from "../_lib/prefs";
import styles from "./Reader.module.css";

export const COLORS: { key: HighlightColor; name: string; css: string }[] = [
  { key: "yellow", name: "Yellow", css: "#ffd84d" },
  { key: "green", name: "Green", css: "#8fe07f" },
  { key: "blue", name: "Blue", css: "#7cc4ff" },
  { key: "pink", name: "Pink", css: "#ff8fc0" },
  { key: "orange", name: "Orange", css: "#ffae5c" },
  { key: "purple", name: "Purple", css: "#c69dff" },
];

export interface Anchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A card that floats next to an anchor rect and closes on an outside press. */
export function Floating(props: { anchor: Anchor; onClose: () => void; children: ReactNode; width?: number; label: string }) {
  const { anchor, onClose, children, width = 340, label } = props;
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(width, vw - 16);
      el.style.width = `${w}px`;
      el.style.maxHeight = "";
      const h = el.scrollHeight;
      const cx = (anchor.left + anchor.right) / 2;
      const clampX = (x: number) => Math.min(Math.max(8, x), vw - w - 8);
      const clampY = (y: number) => Math.min(Math.max(8, y), vh - h - 8);
      const below = vh - anchor.bottom - 18;
      const above = anchor.top - 18;
      let left: number;
      let top: number;
      if (h <= below) {
        left = clampX(cx - w / 2);
        top = anchor.bottom + 10;
      } else if (h <= above) {
        left = clampX(cx - w / 2);
        top = anchor.top - 10 - h;
      } else if (vw - anchor.right - 22 >= w) {
        // Beside the selection, so it stays visible.
        left = anchor.right + 14;
        top = clampY((anchor.top + anchor.bottom) / 2 - h / 2);
      } else if (anchor.left - 22 >= w) {
        left = anchor.left - 14 - w;
        top = clampY((anchor.top + anchor.bottom) / 2 - h / 2);
      } else {
        // No room anywhere: use the larger side and scroll inside the card.
        left = clampX(cx - w / 2);
        const room = Math.max(below, above);
        el.style.maxHeight = `${room}px`;
        top = below >= above ? anchor.bottom + 10 : anchor.top - 10 - Math.min(h, room);
      }
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [anchor, width]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current();
    };
    // Defer so the press that opened the card doesn't close it.
    const id = setTimeout(() => document.addEventListener("pointerdown", down, true), 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener("pointerdown", down, true);
    };
  }, []);

  return (
    <div ref={ref} className={styles.floating} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ word card

export function WordCard(props: {
  word: string;
  context?: string;
  page: number;
  bookId: string;
  bookTitle: string;
  saved?: Word;
  lang: string;
}) {
  const { word, context, page, bookId, bookTitle, saved, lang } = props;
  const [def, setDef] = useState<{ word: string; value: Definition | null } | null>(null);
  const [tr, setTr] = useState<{ key: string; value: string | null } | null>(null);
  const [note, setNote] = useState(saved?.note ?? "");
  const trKey = `${lang}|${word}`;

  useEffect(() => {
    let alive = true;
    define(word).then((value) => alive && setDef({ word, value }));
    return () => {
      alive = false;
    };
  }, [word]);

  useEffect(() => {
    let alive = true;
    const key = `${lang}|${word}`;
    translate(word, lang).then((value) => alive && setTr({ key, value }));
    return () => {
      alive = false;
    };
  }, [word, lang]);

  const definition = def?.word === word ? def.value : undefined;
  const translation = tr?.key === trKey ? tr.value : undefined;
  const meanings = definition?.meanings ?? saved?.meanings ?? [];

  const save = () =>
    put("words", {
      id: word.toLowerCase(),
      word: definition?.word ?? word,
      phonetic: definition?.phonetic,
      meanings: definition?.meanings ?? [],
      translation: translation ?? undefined,
      lang,
      note: note.trim(),
      bookId,
      bookTitle,
      page,
      context: context?.slice(0, 240),
      known: false,
      createdAt: Date.now(),
    });

  return (
    <div className={styles.word}>
      <div className={styles.wordHead}>
        <div>
          <div className={styles.wordTitle}>{definition?.word ?? word}</div>
          {(definition?.phonetic ?? saved?.phonetic) && (
            <div className={styles.phonetic}>{definition?.phonetic ?? saved?.phonetic}</div>
          )}
        </div>
        <button
          className={styles.iconBtn}
          onClick={() => (definition?.audio ? new Audio(definition.audio).play().catch(() => speak(word)) : speak(word))}
          aria-label={`Pronounce ${word}`}
          title="Pronounce"
        >
          <SpeakerIcon />
        </button>
      </div>

      <div className={styles.wordSection}>
        <div className={styles.label}>
          Translation
          <select
            className={styles.langSelect}
            value={lang}
            onChange={(e) => setPrefs({ lang: e.target.value })}
            aria-label="Translate to"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.translation}>
          {translation === undefined ? (
            <span className={styles.dim}>Translating…</span>
          ) : translation ? (
            translation
          ) : (
            <span className={styles.dim}>No translation available.</span>
          )}
        </div>
      </div>

      <div className={styles.wordSection}>
        <div className={styles.label}>Meaning</div>
        {definition === undefined && !saved ? (
          <div className={styles.dim}>Looking up…</div>
        ) : meanings.length ? (
          <div className={styles.meanings}>
            {meanings.slice(0, 3).map((m) => (
              <div key={m.pos}>
                <em>{m.pos}</em>
                <ol>
                  {m.defs.slice(0, 2).map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.dim}>No dictionary entry. Add your own meaning below.</div>
        )}
      </div>

      <textarea
        className={styles.note}
        placeholder="Your own meaning or note (optional)"
        value={note}
        rows={2}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => saved && note.trim() !== saved.note && put("words", { ...saved, note: note.trim() })}
      />

      <div className={styles.cardActions}>
        {saved ? (
          <>
            <span className={styles.savedTag}>
              <CheckIcon /> In your words
            </span>
            <button className={styles.ghostBtn} onClick={() => remove("words", saved.id)}>
              Remove
            </button>
          </>
        ) : (
          <button className={styles.primaryBtn} onClick={save} disabled={definition === undefined}>
            <PlusIcon /> Save to my words
          </button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ selection card

export function SelectionCard(props: {
  text: string;
  lang: string;
  onHighlight: (color: HighlightColor, withNote: boolean) => void;
  onDone: () => void;
}) {
  const { text, lang, onHighlight, onDone } = props;
  const [tr, setTr] = useState<string | null | undefined>(undefined);
  const [showTr, setShowTr] = useState(false);

  const doTranslate = () => {
    setShowTr(true);
    translate(text, lang).then(setTr);
  };

  return (
    <div className={styles.selection}>
      <div className={styles.swatches} role="group" aria-label="Highlight colour">
        {COLORS.map((c) => (
          <button
            key={c.key}
            className={styles.swatch}
            style={{ background: c.css }}
            onClick={() => onHighlight(c.key, false)}
            aria-label={`Highlight ${c.name}`}
            title={c.name}
          />
        ))}
      </div>
      <div className={styles.selActions}>
        <button onClick={() => onHighlight("yellow", true)}>
          <NoteIcon /> Note
        </button>
        <button onClick={doTranslate}>
          <GlobeIcon /> Translate
        </button>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(text);
            onDone();
          }}
        >
          <CopyIcon /> Copy
        </button>
      </div>
      {showTr && (
        <div className={styles.selTranslation}>
          {tr === undefined ? <span className={styles.dim}>Translating…</span> : tr ?? <span className={styles.dim}>No translation available.</span>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ highlight card

export function HighlightCard(props: { highlight: Highlight; startEditing?: boolean; onClose: () => void }) {
  const { highlight, startEditing, onClose } = props;
  const [note, setNote] = useState(highlight.note);
  const [color, setColor] = useState(highlight.color);
  const [editing, setEditing] = useState(!!startEditing || !!highlight.note);
  const saveNote = () => {
    if (note.trim() !== highlight.note) void put("highlights", { ...highlight, color, note: note.trim() });
  };

  return (
    <div className={styles.selection}>
      <div className={styles.swatches} role="group" aria-label="Highlight colour">
        {COLORS.map((c) => (
          <button
            key={c.key}
            className={`${styles.swatch} ${c.key === color ? styles.swatchOn : ""}`}
            style={{ background: c.css }}
            onClick={() => {
              setColor(c.key);
              void put("highlights", { ...highlight, color: c.key, note: note.trim() });
            }}
            aria-label={c.name}
            aria-pressed={c.key === color}
          />
        ))}
      </div>
      <blockquote className={styles.quote}>{highlight.text}</blockquote>
      {editing ? (
        <textarea
          className={styles.note}
          placeholder="Write a note…"
          value={note}
          rows={3}
          autoFocus={startEditing}
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNote}
        />
      ) : null}
      <div className={styles.selActions}>
        {!editing && (
          <button onClick={() => setEditing(true)}>
            <NoteIcon /> Add note
          </button>
        )}
        <button onClick={() => void navigator.clipboard?.writeText(highlight.text)}>
          <CopyIcon /> Copy
        </button>
        <button
          className={styles.dangerText}
          onClick={() => {
            void remove("highlights", highlight.id);
            onClose();
          }}
        >
          <TrashIcon /> Delete
        </button>
        {editing && (
          <button
            className={styles.doneBtn}
            onClick={() => {
              saveNote();
              onClose();
            }}
          >
            Done
          </button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ icons

const svg = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const SpeakerIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M4 9v6h4l5 4V5L8 9H4Z" />
    <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);
export const PlusIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const CheckIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </svg>
);
export const NoteIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M5 4h10l4 4v12H5Z" />
    <path d="M9 12h6M9 16h4" />
  </svg>
);
export const GlobeIcon = () => (
  <svg {...svg} aria-hidden>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z" />
  </svg>
);
export const CopyIcon = () => (
  <svg {...svg} aria-hidden>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
  </svg>
);
export const TrashIcon = () => (
  <svg {...svg} aria-hidden>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
  </svg>
);
