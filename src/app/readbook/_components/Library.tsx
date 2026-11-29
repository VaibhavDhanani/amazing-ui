"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { addBook, all, deleteBook, patch, uid, type Book } from "../_lib/db";
import { formatBytes, formatDuration, timeAgo, useDbTick, useObjectUrl } from "../_lib/hooks";
import { inspectPdf } from "../_lib/pdf";
import styles from "./Library.module.css";

const MAX_BYTES = 300 * 1024 * 1024;

const progressOf = (b: Book) => (b.pageCount > 1 ? Math.min(1, b.page / (b.pageCount - 1)) : 0);

export default function Library() {
  const tick = useDbTick("books", "words");
  const [books, setBooks] = useState<Book[] | null>(null);
  const [wordCount, setWordCount] = useState(0);
  const [busy, setBusy] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirm, setConfirm] = useState<Book | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([all("books"), all("words")]).then(([b, w]) => {
      if (!alive) return;
      setBooks(b.sort((x, y) => (y.openedAt ?? y.addedAt) - (x.openedAt ?? x.addedAt)));
      setWordCount(w.length);
    });
    navigator.storage?.estimate?.().then((e) => alive && setUsage(e.usage ?? null));
    return () => {
      alive = false;
    };
  }, [tick]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const pdfs = [...files].filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!pdfs.length) {
      setError("That isn't a PDF. ReadBook opens .pdf files.");
      return;
    }
    setError(null);
    // Ask the browser not to evict the library under storage pressure.
    navigator.storage?.persist?.().catch(() => {});
    for (const file of pdfs) {
      if (file.size > MAX_BYTES) {
        setError(`"${file.name}" is larger than ${formatBytes(MAX_BYTES)}.`);
        continue;
      }
      setBusy((b) => [...b, file.name]);
      try {
        const info = await inspectPdf(file);
        await addBook(
          {
            id: uid(),
            title: info.title,
            author: info.author,
            fileName: file.name,
            size: file.size,
            pageCount: info.pageCount,
            aspect: info.aspect,
            cover: info.cover,
            addedAt: Date.now(),
            page: 0,
            seconds: 0,
          },
          file,
        );
      } catch (e) {
        console.error(e);
        setError(`Couldn't open "${file.name}". It may be damaged or password-protected.`);
      } finally {
        setBusy((b) => b.filter((n) => n !== file.name));
      }
    }
  }, []);

  // Drop a PDF anywhere on the page.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer?.files.length) void addFiles(e.dataTransfer.files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [addFiles]);

  const recent = books?.find((b) => b.openedAt);
  const pick = () => inputRef.current?.click();

  return (
    <div className={styles.page}>
      <div className={styles.lamp} aria-hidden />
      <header className={styles.header}>
        <Link href="/readbook" className={styles.logo}>
          <BookIcon />
          <span>ReadBook</span>
        </Link>
        <nav className={styles.nav}>
          <Link href="/readbook/words" className={styles.navLink}>
            My words{wordCount ? <span className={styles.badge}>{wordCount}</span> : null}
          </Link>
          <button className={styles.primary} onClick={pick}>
            <PlusIcon /> Add PDF
          </button>
        </nav>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </header>

      <main className={styles.main}>
        <h1 className="sr-only">ReadBook: read your PDFs like real books, with page turns, bookmarks, highlights and word meanings</h1>
        {error && (
          <div className={styles.error} role="alert">
            {error}
            <button onClick={() => setError(null)} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        {books === null ? null : books.length === 0 && !busy.length ? (
          <Empty onPick={pick} />
        ) : (
          <>
            {recent && <Continue book={recent} />}

            <section>
              <div className={styles.sectionHead}>
                <h2>Your shelf</h2>
                <span>
                  {books.length} {books.length === 1 ? "book" : "books"}
                </span>
              </div>
              <div className={styles.shelf}>
                {books.map((b) => (
                  <BookCard key={b.id} book={b} onDelete={() => setConfirm(b)} />
                ))}
                {busy.map((name) => (
                  <div key={name} className={styles.card}>
                    <div className={`${styles.cover} ${styles.loading}`}>
                      <span>Preparing…</span>
                    </div>
                    <div className={styles.meta}>
                      <div className={styles.title}>{name.replace(/\.pdf$/i, "")}</div>
                    </div>
                  </div>
                ))}
                <button className={`${styles.card} ${styles.addCard}`} onClick={pick}>
                  <div className={styles.addCover}>
                    <PlusIcon />
                    <span>Add a PDF</span>
                    <small>or drop it anywhere</small>
                  </div>
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className={styles.footer}>
        <LockIcon /> Your books, notes and words are stored only in this browser
        {usage !== null && usage > 0 ? ` · ${formatBytes(usage)} used` : ""}.
      </footer>

      {dragging && (
        <div className={styles.drop}>
          <div>
            <BookIcon />
            <p>Drop to add to your shelf</p>
          </div>
        </div>
      )}

      {confirm && (
        <div className={styles.modalBack} onClick={() => setConfirm(null)}>
          <div className={styles.modal} role="alertdialog" aria-modal onClick={(e) => e.stopPropagation()}>
            <h3>Remove “{confirm.title}”?</h3>
            <p>The PDF, its bookmarks and highlights will be deleted from this browser. Saved words are kept.</p>
            <div className={styles.modalActions}>
              <button onClick={() => setConfirm(null)} autoFocus>
                Cancel
              </button>
              <button
                className={styles.danger}
                onClick={() => {
                  void deleteBook(confirm.id);
                  setConfirm(null);
                }}
              >
                Remove book
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Cover({ book, className }: { book: Book; className?: string }) {
  const url = useObjectUrl(book.cover);
  return (
    <div className={`${styles.cover} ${className ?? ""}`} style={{ aspectRatio: String(book.aspect || 0.7) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" draggable={false} /> : <span>{book.title}</span>}
    </div>
  );
}

function BookCard({ book, onDelete }: { book: Book; onDelete: () => void }) {
  const p = progressOf(book);
  const [editing, setEditing] = useState(false);
  const rename = (value: string) => {
    setEditing(false);
    const title = value.trim();
    if (title && title !== book.title) void patch("books", book.id, { title });
  };
  return (
    <div className={styles.card}>
      <Link href={`/readbook/read#${book.id}`} className={styles.cardLink} aria-label={`Read ${book.title}`}>
        <Cover book={book} />
      </Link>
      <div className={styles.meta}>
        {editing ? (
          <input
            className={styles.rename}
            defaultValue={book.title}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") rename(e.currentTarget.value);
              if (e.key === "Escape") setEditing(false);
            }}
            aria-label="Book title"
          />
        ) : (
          <div className={styles.title} title={`${book.title} (double-click to rename)`} onDoubleClick={() => setEditing(true)}>
            {book.title}
          </div>
        )}
        <div className={styles.sub}>
          {book.page > 0 ? `${Math.round(p * 100)}% · ` : ""}
          {book.pageCount} pages
        </div>
        <div className={styles.bar}>
          <div style={{ width: `${p * 100}%` }} />
        </div>
      </div>
      <div className={styles.cardTools}>
        <button onClick={() => setEditing(true)} aria-label={`Rename ${book.title}`} title="Rename">
          <PencilIcon />
        </button>
        <button className={styles.removeBtn} onClick={onDelete} aria-label={`Remove ${book.title}`} title="Remove">
          <TrashIcon />
        </button>
      </div>
    </div>
  );
}

function Continue({ book }: { book: Book }) {
  const p = progressOf(book);
  return (
    <section className={styles.continue}>
      <Link href={`/readbook/read#${book.id}`} className={styles.continueCover}>
        <Cover book={book} />
      </Link>
      <div className={styles.continueBody}>
        <div className={styles.kicker}>Continue reading</div>
        <h2>{book.title}</h2>
        {book.author && <div className={styles.author}>{book.author}</div>}
        <div className={styles.continueStats}>
          Page {book.page + 1} of {book.pageCount} · {formatDuration(book.seconds)} · opened {timeAgo(book.openedAt)}
        </div>
        <div className={`${styles.bar} ${styles.bigBar}`}>
          <div style={{ width: `${p * 100}%` }} />
        </div>
        <Link href={`/readbook/read#${book.id}`} className={styles.primary}>
          Open book →
        </Link>
      </div>
    </section>
  );
}

function Empty({ onPick }: { onPick: () => void }) {
  return (
    <section className={styles.empty}>
      <div className={styles.emptyBook} aria-hidden>
        <div className={styles.emptyLeft} />
        <div className={styles.emptyRight} />
        <div className={styles.emptyFlip} />
      </div>
      <h2>Read your PDFs like real books</h2>
      <p>
        Pages that turn, a ribbon bookmark, highlights in six colours, and a word list that remembers every meaning you
        look up.
      </p>
      <button className={styles.primary} onClick={onPick}>
        <PlusIcon /> Add your first PDF
      </button>
      <small>or drop a file anywhere on this page</small>
      <ul className={styles.features}>
        <li>
          <b>Turn pages</b>
          Drag a corner, click the edge, or use the arrow keys
        </li>
        <li>
          <b>Look up words</b>
          Double-click any word for its meaning and translation
        </li>
        <li>
          <b>Highlight & note</b>
          Select text and pick a colour
        </li>
        <li>
          <b>Private</b>
          Nothing is uploaded. Books stay on your device
        </li>
      </ul>
    </section>
  );
}

export function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z" />
      <path d="M12 6.5v13" />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M12 5v14M5 12h14" strokeLinecap="round" />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
