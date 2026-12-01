# ReadBook

**Live:** [amazing-ui.vercel.app/readbook](https://amazing-ui.vercel.app/readbook) · part of [Amazing UI](../../../README.md)

Read your PDFs like real books. Upload a PDF and it opens on a desk: pages curl as they turn, covers are hard, the page stack grows on the left as you read, and each turn makes a soft paper sound. Look up any word, save its meaning, highlight in six colours and drop a ribbon bookmark.

![ReadBook: a page turning in a two-page spread](_assets/page-turn.jpg)

## Features

- **Library:** a bookshelf of your PDFs with cover thumbnails, progress, time read, and a *Continue reading* card. Drop PDFs anywhere on the page. Rename a book with the pencil icon or by double-clicking its title.
- **Turning pages:** use <kbd>←</kbd> <kbd>→</kbd> / <kbd>Space</kbd>, the arrows in the bottom bar, or the page slider; on touch screens, swipe. The mouse never turns pages, so you can select text anywhere on a page. Wide screens show a two-page spread; narrow screens show one page.
- **Look up words:** double-click any word to see its English meaning (with pronunciation) and a translation into one of 22 languages. Save it with your own note. Saved words get a dotted underline in every book, and clicking one shows what you saved.
- **Highlights & notes:** select text and pick one of six colours (yellow, green, blue, pink, orange, purple), or add a note. Click a highlight to recolour, annotate, copy or delete it.
- **Bookmarks:** a red ribbon hangs from bookmarked pages. Click the faint ribbon at the top of any page or press <kbd>B</kbd>.
- **Panel:** table of contents (from the PDF outline), bookmarks with labels, highlights filtered by colour, and the words saved from this book.
- **Page colours:** Paper, White, Sepia and Night.
- **Calm reading:** the top and bottom bars fade out after a few seconds without mouse movement.
- **My words:** every saved word with search, Learning/Known filters, CSV export and flashcard practice. Each word links back to the page it came from.

![ReadBook: green and pink highlights on a spread](_assets/highlights.jpg)

## Privacy

Books, bookmarks, highlights and words are stored in IndexedDB in your own browser. Nothing is uploaded. The only network requests are for the single word or phrase you look up, sent to [dictionaryapi.dev](https://dictionaryapi.dev) (meanings) and [MyMemory](https://mymemory.translated.net) (translations). Your library is tied to the browser you use; it doesn't sync between devices.

## Controls

| Input | Action |
| --- | --- |
| <kbd>←</kbd> <kbd>→</kbd>, <kbd>Space</kbd>, <kbd>PageUp</kbd> <kbd>PageDown</kbd> | Previous / next page |
| <kbd>Home</kbd> / <kbd>End</kbd> | First / last page |
| Double-click a word | Meaning and translation |
| Select text | Highlight, note, translate, copy |
| <kbd>B</kbd> | Bookmark the open pages |
| <kbd>F</kbd> | Full screen |
| <kbd>Esc</kbd> | Close cards and panels |

## Limitations

- Scanned PDFs (pictures of pages without a text layer) can be read and turned, but words can't be selected, looked up or highlighted.
- Meanings are English only; translations work from English into 22 languages.
- Very large PDFs are capped at 300 MB per file, and browsers may limit total storage.

## How it works

- [pdf.js](https://mozilla.github.io/pdf.js/) renders pages in a Web Worker. Only pages near the one you're reading are rendered, at the screen's pixel density, and pages far away are released.
- [StPageFlip](https://github.com/Nodlik/StPageFlip) provides the page-curl physics. Pages are `<img>` elements rather than canvases, because StPageFlip clones page elements while flipping and a cloned canvas is blank.
- pdf.js's text layer sits over each page so text can be selected. StPageFlip's mouse and touch input is turned off, so clicking or dragging on a page never turns it; ReadBook adds its own swipe for touch screens. The text layer is scaled with one CSS variable, so resizing needs no re-render.
- Highlights are stored as page-relative rectangles and drawn in a layer inside the page, so they flip with it. Bookmark ribbons work the same way.
- The page-turn sound is synthesised with the Web Audio API, so there are no audio files.

## Files

```
readbook/
├── page.tsx               # route: /readbook (library)
├── read/page.tsx          # route: /readbook/read#<book id>[@<page>]
├── words/page.tsx         # route: /readbook/words
├── layout.tsx             # Literata font, metadata, structured data
├── _project.ts            # home page card: name, tagline, cover, tags
├── icon.svg               # browser tab icon (apple-icon.png for iOS / Safari)
├── _assets/               # cover and README screenshots
├── _components/
│   ├── Library.tsx        # bookshelf, upload, continue reading
│   ├── Reader.tsx         # desk, toolbar, selection, keyboard, overlays
│   ├── Popovers.tsx       # word card, selection menu, highlight editor
│   ├── SidePanel.tsx      # contents, bookmarks, highlights, words
│   └── Words.tsx          # saved words and flashcards
└── _lib/
    ├── book-engine.ts     # StPageFlip + pdf.js pages, lazy rendering, input zones
    ├── db.ts              # IndexedDB: books, files, bookmarks, highlights, words
    ├── pdf.ts             # pdf.js loading, page rendering, outline
    ├── dictionary.ts      # meanings + translations
    ├── geometry.ts        # selection → highlight rectangles
    ├── prefs.ts           # reader preferences (localStorage)
    └── sound.ts           # synthesised page-turn sound
```

## Contributing

Good next steps: search inside a book, export highlights as Markdown, EPUB support, and more page themes. Keep everything local-first: no accounts and no uploads. See the [contribution guide](../../../CONTRIBUTING.md).

Built by [Vaibhav Dhanani](https://github.com/VaibhavDhanani).
