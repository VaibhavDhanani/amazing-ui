# Contributing to Amazing UI

Amazing UI is a group of small interactive platforms that live side by side. You can contribute in two ways:

- **Build a new project.** Your own idea, in your own folder, with your name on its card.
- **Improve an existing one.** Fix a bug, add a feature, polish the docs.

This guide covers both. If anything here is unclear, open an issue. That counts as a contribution too.

Amazing UI is [MIT licensed](LICENSE). By opening a pull request, you agree that your contribution is released under the same license.

---

## What makes a good project

A project should be something people **open and play with**, not a component library or a template. Bladestorm (glowing swords that follow your cursor) and ReadBook (PDFs that turn like real books) set the bar:

- **It feels good within ten seconds.** No sign-up, no setup. The first screen already does something.
- **It's complete.** It has a clear purpose, works on desktop and mobile, and handles empty and error states.
- **It's original.** Inspired by something is fine; a copy of an existing product, game, logo or character is not.
- **It respects people.** It doesn't collect personal data, doesn't upload user files, and works without an account.

Not sure if your idea fits? Open an issue titled `Project idea: <name>` with a sentence or two and a sketch or screenshot. You'll get feedback before you put in the work.

---

## Build a new project

### 1. Set up

Requires Node.js 20 or later.

```bash
git clone https://github.com/<you>/amazing-ui.git   # your fork
cd amazing-ui
npm install
git checkout -b project/my-idea
```

### 2. Scaffold

```bash
npm run new-project my-idea -- --name "My Idea" --github your-handle
```

- `my-idea` is the **slug**: lowercase letters, numbers and dashes. It becomes the folder name and the URL (`/my-idea`).
- `--name` is the display name (defaults to the slug in Title Case).
- `--author` defaults to your `git config user.name`. `--github` adds a link to your profile on the card.

This creates the folder below and registers the project in [`src/app/_lib/projects.ts`](src/app/_lib/projects.ts), so it appears on the home page right away.

```
src/app/my-idea/
├── page.tsx                  # the route: /my-idea
├── layout.tsx                # metadata, social cards and structured data from _project.ts
├── _project.ts               # what the home page card shows
├── icon.svg                  # browser tab icon (a placeholder letter; make it yours)
├── README.md                 # your project's docs (fill in the template)
├── _assets/cover.svg         # placeholder cover; replace with a screenshot
└── _components/
    ├── MyIdea.tsx            # start building here
    └── MyIdea.module.css
```

### 3. Build

```bash
npm run dev
```

Open [http://localhost:3000/my-idea](http://localhost:3000/my-idea) and start in `_components/MyIdea.tsx`. Add a `_lib/` folder for logic that isn't UI. Extra routes go in subfolders, e.g. `src/app/my-idea/settings/page.tsx` → `/my-idea/settings`.

> **Next.js 16 is newer than most tutorials.** APIs and conventions have changed. When in doubt, check the docs bundled with the installed version in `node_modules/next/dist/docs/`, and heed deprecation warnings. This repo has `cacheComponents` enabled: read browser-only things (`window`, `localStorage`, `location.hash`) in effects or client event handlers, not during render.

### 4. Fill in the card: `_project.ts`

| Field | What to write |
| --- | --- |
| `name` | Display name |
| `tagline` | One line, under ~60 characters. Used on the card and in the page title. |
| `description` | Two or three sentences: what people see and what they can do. Used on the card, in search results and in link previews. |
| `tags` | Three or four short labels, e.g. `"WebGL"`, `"Audio"`, `"Game"` |
| `keywords` | Phrases people might search for, e.g. `"pixel art editor"` |
| `category` | A [schema.org applicationCategory](https://schema.org/applicationCategory) such as `EntertainmentApplication`, `EducationalApplication`, `DesignApplication`, `GameApplication` |
| `cover` | Import of an image in `_assets/`: a screenshot, roughly 16:9, at least 1200 px wide, under ~300 KB (JPEG or WebP) |
| `icon` | Import of `./icon.svg` |
| `accent` | A colour that matches your project (card glow and tags) |
| `author` | Your name and GitHub handle |
| `added` | Date the project was added (`YYYY-MM-DD`). Newest projects are listed first. |

### 5. Icon and cover

- **`icon.svg`** shows in the browser tab on every page of your project. Use a 64×64 `viewBox` with a rounded square background so it reads at 16 px. For iOS home screens and Safari, add a 180×180 **`apple-icon.png`** next to it.
- **`_assets/cover.jpg`** is your card image and link preview. Use a real screenshot of the project doing its best thing, then point `_project.ts` at it and delete the placeholder `cover.svg`.

### 6. Write the README

`README.md` in your folder is your project's page on GitHub. The scaffold gives you a template. Cover:

1. A one-paragraph pitch and the live link
2. A screenshot or two from `_assets/`
3. Features and controls
4. How it works: the interesting technical parts
5. Limitations, if any
6. A file map of your folder

See [Bladestorm](src/app/bladestorm/README.md) and [ReadBook](src/app/readbook/README.md) for examples.

### 7. Check and open a pull request

```bash
npm run lint
npm run build
```

Both must pass. Then push your branch and open a pull request. The PR template has a checklist; every PR gets a Vercel preview link to share.

---

## Project rules

These keep many projects healthy in one repository.

### Stay in your folder

- All of a project's code, styles, assets and docs live in `src/app/<slug>/`.
- The only shared file a new project should change is the registry, `src/app/_lib/projects.ts` (the scaffold does this for you).
- Don't import from another project's folder. If two projects need the same helper, propose moving it to `src/app/_lib/` in its own PR.
- Changes to shared files (`layout.tsx`, `globals.css`, `next.config.ts`, `package.json`, the home page) need a short explanation in the PR of why.

### Styling

- Use CSS Modules (`*.module.css`). Don't add global selectors that could leak into other projects. `:global(...)` is fine when it's scoped under one of your own classes.
- The root layout provides Geist Sans/Mono (`--font-geist-sans`, `--font-geist-mono`). Load other fonts with `next/font` in your project's `layout.tsx`, like ReadBook does with Literata.
- Pages are dark by default (`color-scheme: dark`). Set your own background on your page's root element.

### Dependencies

- Prefer the platform and small libraries. Every dependency is installed for every project.
- Load heavy libraries (three.js, pdf.js, audio engines) only inside your project, and in client components or with dynamic `import()`, so the home page and other projects don't pay for them.
- Name the new dependency and why you need it in your PR description.

### Performance

- Aim for 60 fps on a mid-range laptop and stay usable on a phone.
- Pause animation loops when the tab is hidden (`document.visibilityState`) and clean up listeners, workers and WebGL contexts on unmount.
- Keep images in `_assets/` reasonably sized. No videos in the repo. Link to them instead.

### Accessibility

- Everything works with a keyboard, and focus is visible.
- Respect `prefers-reduced-motion` for large or flashing movement.
- Interactive controls have labels (`aria-label` on icon buttons), and text has enough contrast.
- Each page has one `<h1>`. Use the global `sr-only` class if the visual design has no visible heading.

### Privacy and data

- No tracking beyond the site-wide Vercel Analytics. No third-party scripts that follow users.
- Keep user content on the device (IndexedDB, `localStorage`). If you must call an external API, send only what the feature needs and say so in your README.
- Prefix storage keys with your slug, e.g. `localStorage["my-idea:settings"]` or an IndexedDB database named `my-idea`.
- Never commit secrets. Projects must work without environment variables.

### SEO

You get this for free from `_project.ts`: page title, description, canonical URL, Open Graph and Twitter images, JSON-LD and a sitemap entry. If your project has pages with only personal data (like a saved-items list), mark them `robots: { index: false, follow: true }` in their metadata.

### Originality and assets

- Only include code, images, fonts and sounds you made yourself or that have a license allowing it. Credit them in your README.
- Don't use other brands' logos, characters or trademarks. "Inspired by" is fine; recreations are not.

---

## Improve an existing project

1. Read the project's README to learn how it's put together.
2. For bugs and small fixes, open a PR directly. For larger features, open an issue first so you can agree on the approach with the project's author (on the card and in its README).
3. Keep the PR focused on one project and one change.
4. Update the project's README if you change features, controls or files.

---

## Pull request checklist

- [ ] `npm run lint` and `npm run build` pass
- [ ] The project works on desktop and on a phone-sized screen
- [ ] Keyboard and reduced-motion users are considered
- [ ] Changes stay inside the project folder, or shared-file changes are explained
- [ ] `_project.ts`, `icon.svg`, the cover and `README.md` are filled in (new projects)
- [ ] New dependencies are named and justified
- [ ] No secrets, tracking or uploads of user data

### Commits

Write commit messages that say what changed, in the imperative mood: `Add rain mode to Bladestorm`, `Fix highlight offset in ReadBook`. Prefix with the project name when it helps.

---

## Be kind

Review code, not people. Assume good intent, explain the why behind suggestions, and help newcomers land their first project. Maintainers may close contributions that are hostile or that break the rules above.
