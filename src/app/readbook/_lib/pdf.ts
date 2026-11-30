// pdf.js helpers. The library is loaded lazily on the client only.
import type { PDFDocumentProxy, PDFPageProxy, PDFWorker } from "pdfjs-dist";

type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;
let worker: PDFWorker | null = null;

export function pdfjs(): Promise<PdfJs> {
  if (!lib) lib = import("pdfjs-dist");
  return lib;
}

/**
 * One long-lived pdf.js worker shared by every document.
 *
 * It is passed to getDocument() explicitly instead of via GlobalWorkerOptions.workerPort:
 * pdf.js caches one PDFWorker per port and lets *any* loading task destroy it, so closing
 * one document (the upload's cover thumbnail, or React's dev double-mount) killed the
 * worker under every other open document ("Worker was destroyed"). A worker we pass in
 * is never owned, and so never destroyed, by a document.
 */
function sharedWorker(m: PdfJs): PDFWorker {
  if (!worker || worker.destroyed) {
    const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    worker = m.PDFWorker.create({ port });
  }
  return worker;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  return m.getDocument({ data, worker: sharedWorker(m) }).promise;
}

/** Render a page to an image blob `targetWidth` device pixels wide. */
export async function renderPage(page: PDFPageProxy, targetWidth: number, type = "image/webp", quality = 0.92) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: targetWidth / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  canvas.width = canvas.height = 0; // free GPU memory early (Safari)
  if (!blob) throw new Error("Could not encode page");
  return blob;
}

export interface PdfInfo {
  title: string;
  author?: string;
  pageCount: number;
  aspect: number;
  cover: Blob;
}

/** Read title, page count, page shape and a cover thumbnail from a new upload. */
export async function inspectPdf(file: File): Promise<PdfInfo> {
  const doc = await openPdf(await file.arrayBuffer());
  try {
    const first = await doc.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    const cover = await renderPage(first, 480, "image/jpeg", 0.85);
    let title = file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim();
    let author: string | undefined;
    try {
      const meta = await doc.getMetadata();
      const info = meta.info as { Title?: string; Author?: string };
      if (info.Title && info.Title.trim().length > 1 && !/^untitled|^microsoft|\.(html?|docx?|pdf|indd|txt|rtf)$/i.test(info.Title.trim()))
        title = info.Title.trim();
      if (info.Author?.trim()) author = info.Author.trim();
    } catch {
      /* metadata is optional */
    }
    return { title, author, pageCount: doc.numPages, aspect: vp.width / vp.height, cover };
  } finally {
    await doc.destroy();
  }
}

export interface OutlineItem {
  title: string;
  page: number | null;
  items: OutlineItem[];
}

/** The PDF's table of contents with destinations resolved to page indexes. */
export async function getOutline(doc: PDFDocumentProxy): Promise<OutlineItem[]> {
  const raw = await doc.getOutline();
  if (!raw) return [];
  type RawItem = { title: string; dest: string | unknown[] | null; items: RawItem[] };
  const resolve = async (item: RawItem): Promise<OutlineItem> => {
    let page: number | null = null;
    try {
      const dest = typeof item.dest === "string" ? await doc.getDestination(item.dest) : item.dest;
      const ref = Array.isArray(dest) ? dest[0] : null;
      if (ref && typeof ref === "object") page = await doc.getPageIndex(ref as Parameters<PDFDocumentProxy["getPageIndex"]>[0]);
      else if (typeof ref === "number") page = ref;
    } catch {
      page = null;
    }
    return { title: item.title, page, items: await Promise.all((item.items ?? []).map(resolve)) };
  };
  return Promise.all((raw as RawItem[]).map(resolve));
}
