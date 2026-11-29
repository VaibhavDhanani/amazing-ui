// IndexedDB storage for ReadBook. Everything (PDFs, notes, words) stays in this browser.
// A tiny promise wrapper instead of a dependency; writes broadcast a "readbook:db" event
// so open views can refresh.

export interface Book {
  id: string;
  title: string;
  author?: string;
  fileName: string;
  size: number;
  pageCount: number;
  /** width / height of the first page */
  aspect: number;
  cover?: Blob;
  addedAt: number;
  openedAt?: number;
  /** last page index (0-based) */
  page: number;
  /** seconds spent reading */
  seconds: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  page: number;
  note: string;
  createdAt: number;
}

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "orange" | "purple";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Highlight {
  id: string;
  bookId: string;
  page: number;
  /** rectangles in page-relative units (0..1) */
  rects: Rect[];
  text: string;
  color: HighlightColor;
  note: string;
  createdAt: number;
}

export interface Meaning {
  pos: string;
  defs: string[];
}

export interface Word {
  /** lowercase word */
  id: string;
  word: string;
  phonetic?: string;
  meanings: Meaning[];
  translation?: string;
  lang?: string;
  note: string;
  bookId?: string;
  bookTitle?: string;
  page?: number;
  context?: string;
  known: boolean;
  createdAt: number;
}

type StoreName = "books" | "files" | "bookmarks" | "highlights" | "words";
interface FileRecord {
  id: string;
  blob: Blob;
}
type RecordOf<S extends StoreName> = S extends "books"
  ? Book
  : S extends "files"
    ? FileRecord
    : S extends "bookmarks"
      ? Bookmark
      : S extends "highlights"
        ? Highlight
        : Word;

const DB_NAME = "readbook";
const DB_VERSION = 1;
export const DB_EVENT = "readbook:db";

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("books", { keyPath: "id" });
      db.createObjectStore("files", { keyPath: "id" });
      db.createObjectStore("bookmarks", { keyPath: "id" }).createIndex("bookId", "bookId");
      db.createObjectStore("highlights", { keyPath: "id" }).createIndex("bookId", "bookId");
      db.createObjectStore("words", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function notify(store: StoreName) {
  window.dispatchEvent(new CustomEvent(DB_EVENT, { detail: store }));
}

export async function get<S extends StoreName>(store: S, id: string): Promise<RecordOf<S> | undefined> {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).get(id));
}

export async function all<S extends StoreName>(store: S): Promise<RecordOf<S>[]> {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function byBook<S extends "bookmarks" | "highlights">(store: S, bookId: string): Promise<RecordOf<S>[]> {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).index("bookId").getAll(bookId));
}

export async function put<S extends StoreName>(store: S, value: RecordOf<S>, silent = false): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(value);
  await done(tx);
  if (!silent) notify(store);
}

export async function patch<S extends StoreName>(store: S, id: string, changes: Partial<RecordOf<S>>, silent = false) {
  const current = await get(store, id);
  if (!current) return;
  await put(store, { ...current, ...changes }, silent);
}

export async function remove(store: StoreName, id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await done(tx);
  notify(store);
}

/** Add a book and its PDF in one transaction. */
export async function addBook(book: Book, blob: Blob) {
  const db = await open();
  const tx = db.transaction(["books", "files"], "readwrite");
  tx.objectStore("books").put(book);
  tx.objectStore("files").put({ id: book.id, blob });
  await done(tx);
  notify("books");
}

/** Delete a book with its file, bookmarks and highlights. Saved words are kept. */
export async function deleteBook(id: string) {
  const db = await open();
  const tx = db.transaction(["books", "files", "bookmarks", "highlights"], "readwrite");
  tx.objectStore("books").delete(id);
  tx.objectStore("files").delete(id);
  for (const store of ["bookmarks", "highlights"] as const) {
    const index = tx.objectStore(store).index("bookId");
    const keys = await wrap(index.getAllKeys(id));
    for (const k of keys) tx.objectStore(store).delete(k);
  }
  await done(tx);
  notify("books");
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
