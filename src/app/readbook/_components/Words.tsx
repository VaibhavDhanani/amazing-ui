"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { all, put, remove, type Word } from "../_lib/db";
import { langName, speak } from "../_lib/dictionary";
import { useDbTick } from "../_lib/hooks";
import { BookIcon } from "./Library";
import { SpeakerIcon, TrashIcon } from "./Popovers";
import lib from "./Library.module.css";
import styles from "./Words.module.css";

type Filter = "all" | "learning" | "known";

export default function Words() {
  const tick = useDbTick("words");
  const [words, setWords] = useState<Word[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [practice, setPractice] = useState<Word[] | null>(null);

  useEffect(() => {
    let alive = true;
    all("words").then((w) => alive && setWords(w.sort((a, b) => b.createdAt - a.createdAt)));
    return () => {
      alive = false;
    };
  }, [tick]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (words ?? []).filter(
      (w) =>
        (filter === "all" || (filter === "known" ? w.known : !w.known)) &&
        (!q ||
          w.word.toLowerCase().includes(q) ||
          w.translation?.toLowerCase().includes(q) ||
          w.note.toLowerCase().includes(q) ||
          w.bookTitle?.toLowerCase().includes(q)),
    );
  }, [words, query, filter]);

  const learning = (words ?? []).filter((w) => !w.known);

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["word", "translation", "language", "meaning", "note", "book", "page", "known", "saved"],
      ...(words ?? []).map((w) => [
        w.word,
        w.translation,
        langName(w.lang),
        w.meanings.map((m) => `${m.pos}: ${m.defs[0]}`).join(" | "),
        w.note,
        w.bookTitle,
        w.page !== undefined ? w.page + 1 : "",
        w.known ? "yes" : "no",
        new Date(w.createdAt).toISOString().slice(0, 10),
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "readbook-words.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className={lib.page}>
      <div className={lib.lamp} aria-hidden />
      <header className={lib.header}>
        <Link href="/readbook" className={lib.logo}>
          <BookIcon />
          <span>ReadBook</span>
        </Link>
        <nav className={lib.nav}>
          <Link href="/readbook" className={lib.navLink}>
            Library
          </Link>
          <button className={lib.primary} onClick={() => setPractice(shuffle(learning))} disabled={!learning.length}>
            Practice{learning.length ? ` (${learning.length})` : ""}
          </button>
        </nav>
      </header>

      <main className={lib.main}>
        <div className={styles.head}>
          <div>
            <h1>My words</h1>
            <p>
              {words === null
                ? " "
                : words.length
                  ? `${words.length} saved · ${words.length - learning.length} known`
                  : "Words you look up and save while reading appear here."}
            </p>
          </div>
          {!!words?.length && (
            <button className={styles.export} onClick={exportCsv}>
              Export CSV
            </button>
          )}
        </div>

        {!!words?.length && (
          <div className={styles.controls}>
            <input
              className={styles.search}
              type="search"
              placeholder="Search words, translations, notes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className={styles.filters} role="tablist">
              {(["all", "learning", "known"] as Filter[]).map((f) => (
                <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? styles.on : ""} onClick={() => setFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </div>
        )}

        {words !== null && !words.length && (
          <div className={styles.empty}>
            <p>
              Open a book and <b>double-click any word</b>. You’ll see its meaning and a translation, and you can save it
              here with your own note.
            </p>
            <Link href="/readbook" className={lib.primary}>
              Go to your library
            </Link>
          </div>
        )}

        <div className={styles.grid}>
          {shown.map((w) => (
            <WordTile key={w.id} w={w} />
          ))}
        </div>
        {!!words?.length && !shown.length && <p className={styles.none}>No words match.</p>}
      </main>

      {practice && <Practice deck={practice} onClose={() => setPractice(null)} />}
    </div>
  );
}

function WordTile({ w }: { w: Word }) {
  return (
    <article className={`${styles.tile} ${w.known ? styles.known : ""}`}>
      <div className={styles.tileHead}>
        <div>
          <h3>{w.word}</h3>
          {w.phonetic && <span className={styles.phon}>{w.phonetic}</span>}
        </div>
        <button className={styles.icon} onClick={() => speak(w.word)} aria-label={`Pronounce ${w.word}`}>
          <SpeakerIcon />
        </button>
      </div>
      {w.translation && (
        <div className={styles.tr}>
          {w.translation} <small>{langName(w.lang)}</small>
        </div>
      )}
      {w.meanings[0] && (
        <p className={styles.def}>
          <em>{w.meanings[0].pos}</em> {w.meanings[0].defs[0]}
        </p>
      )}
      <textarea
        className={styles.note}
        defaultValue={w.note}
        placeholder="Your note…"
        rows={1}
        onBlur={(e) => e.target.value.trim() !== w.note && put("words", { ...w, note: e.target.value.trim() })}
      />
      {w.context && <blockquote className={styles.ctx}>“{w.context}”</blockquote>}
      <div className={styles.tileFoot}>
        {w.bookId && w.bookTitle ? (
          <Link href={`/readbook/read#${w.bookId}${w.page !== undefined ? `@${w.page + 1}` : ""}`} className={styles.from}>
            {w.bookTitle}
            {w.page !== undefined ? ` · p. ${w.page + 1}` : ""}
          </Link>
        ) : (
          <span />
        )}
        <div className={styles.actions}>
          <button className={w.known ? styles.knownBtn : ""} onClick={() => put("words", { ...w, known: !w.known })}>
            {w.known ? "Known ✓" : "Mark known"}
          </button>
          <button className={styles.icon} onClick={() => remove("words", w.id)} aria-label={`Delete ${w.word}`}>
            <TrashIcon />
          </button>
        </div>
      </div>
    </article>
  );
}

function Practice({ deck, onClose }: { deck: Word[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knew, setKnew] = useState(0);
  const w = deck[i];

  const next = (known: boolean) => {
    if (known) {
      setKnew((k) => k + 1);
      void put("words", { ...w, known: true });
    }
    setFlipped(false);
    setI((n) => n + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={styles.practiceBack}>
      <div className={styles.practice} role="dialog" aria-modal aria-label="Practice words">
        <div className={styles.practiceTop}>
          <span>{w ? `${i + 1} / ${deck.length}` : "Done"}</span>
          <button onClick={onClose} aria-label="Close practice">
            ×
          </button>
        </div>
        {w ? (
          <>
            <button className={`${styles.flash} ${flipped ? styles.flipped : ""}`} onClick={() => setFlipped((f) => !f)}>
              <div className={styles.face}>
                <h2>{w.word}</h2>
                {w.context && <p className={styles.ctx}>“{w.context}”</p>}
                <small>Tap to reveal</small>
              </div>
              <div className={`${styles.face} ${styles.backFace}`}>
                {w.translation && <div className={styles.bigTr}>{w.translation}</div>}
                {w.meanings[0] && (
                  <p>
                    <em>{w.meanings[0].pos}</em> {w.meanings[0].defs[0]}
                  </p>
                )}
                {w.note && <p className={styles.yourNote}>{w.note}</p>}
              </div>
            </button>
            <div className={styles.practiceActions}>
              <button onClick={() => next(false)}>Still learning</button>
              <button className={styles.gotIt} onClick={() => next(true)}>
                I know it
              </button>
            </div>
          </>
        ) : (
          <div className={styles.done}>
            <h2>Nice reading.</h2>
            <p>
              You knew {knew} of {deck.length} {deck.length === 1 ? "word" : "words"}.
            </p>
            <button className={lib.primary} onClick={onClose}>
              Back to my words
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function shuffle<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, 30);
}
