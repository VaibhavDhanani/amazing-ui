# Amazing UI

**Live:** [amazing-ui.vercel.app](https://amazing-ui.vercel.app)

A growing collection of small interactive platforms. Each project is a complete little app with its own page, code, icon and docs, and they all live side by side in one Next.js codebase. Anyone can add the next one.

## Projects

| | Project | What it is | Docs |
| --- | --- | --- | --- |
| <img src="src/app/readbook/icon.svg" width="40" alt=""> | [**ReadBook**](https://amazing-ui.vercel.app/readbook) | Read your PDFs like real books: page turns, ribbon bookmarks, highlights in six colours, and a word list with meanings and translations | [README](src/app/readbook/README.md) |
| <img src="src/app/bladestorm/icon.svg" width="40" alt=""> | [**Bladestorm**](https://amazing-ui.vercel.app/bladestorm) | Thousands of glowing swords that follow your cursor, hold formations and fall like rain | [README](src/app/bladestorm/README.md) |

<table>
  <tr>
    <td><a href="https://amazing-ui.vercel.app/readbook"><img src="src/app/readbook/_assets/page-turn.jpg" alt="ReadBook: a page turning in a two-page spread"></a></td>
    <td><a href="https://amazing-ui.vercel.app/bladestorm"><img src="src/app/bladestorm/_assets/magic-circle.jpg" alt="Bladestorm: a magic circle made of glowing swords"></a></td>
  </tr>
</table>

The home page at [`/`](https://amazing-ui.vercel.app) lists every project. It reads from [`src/app/_lib/projects.ts`](src/app/_lib/projects.ts), so a new project appears there as soon as it is registered.

## Build your own project

Have an idea for an interface that feels alive? Scaffold it with one command:

```bash
npm install
npm run new-project my-idea -- --name "My Idea"
npm run dev        # open http://localhost:3000/my-idea
```

This creates `src/app/my-idea/` with a page, layout, tab icon, cover placeholder and README, and adds it to the home page. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for the full guide: project rules, the folder layout, and the pull request checklist.

## Getting started

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build (also type-checks) |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run new-project <slug>` | Scaffold a new project |

## How the repository is organised

Every project owns one folder under `src/app/`. The folder name is the URL.

```
amazing-ui/
├── CONTRIBUTING.md            # how to add or improve a project
├── scripts/new-project.mjs    # project scaffold
└── src/app/
    ├── page.tsx               # home page: the project gallery
    ├── layout.tsx             # shared shell, site-wide metadata, analytics
    ├── globals.css            # minimal base styles shared by all projects
    ├── icon.svg               # Amazing UI tab icon
    ├── sitemap.ts, robots.ts, manifest.ts
    ├── _lib/
    │   ├── projects.ts        # the project registry shown on the home page
    │   └── seo.tsx            # shared metadata + structured-data helpers
    ├── _components/           # home page styles
    ├── bladestorm/            # → /bladestorm   (see its README)
    └── readbook/              # → /readbook     (see its README)
```

Inside a project folder:

```
<slug>/
├── page.tsx         # the route
├── layout.tsx       # metadata from _project.ts
├── _project.ts      # name, tagline, description, cover, tags for the home page
├── icon.svg         # browser tab icon for every page of the project
├── README.md        # the project's own docs
├── _assets/         # cover image and screenshots
├── _components/     # UI
└── _lib/            # logic
```

Folders starting with `_` are [private folders](https://nextjs.org/docs/app/getting-started/project-structure#private-folders) and never become routes.

## SEO

- Site-wide metadata, canonical URLs, Open Graph and Twitter cards are set in [`layout.tsx`](src/app/layout.tsx). Every project gets its own title, description, social image (its cover) and [JSON-LD](https://schema.org/WebApplication) structured data from `_project.ts` through [`seo.tsx`](src/app/_lib/seo.tsx).
- `sitemap.xml` and `robots.txt` are generated from the project registry. Pages that only show personal, browser-stored data (like ReadBook's word list) are marked `noindex`.
- Set `NEXT_PUBLIC_SITE_URL` if the site is served from another domain. It defaults to `https://amazing-ui.vercel.app`.

## Deployment

Hosted on [Vercel](https://vercel.com) and connected to this repository: every push to `main` deploys to production, and pull requests get preview deployments. No environment variables are required.

[Vercel Web Analytics](https://vercel.com/docs/analytics) (cookieless page views) and [Speed Insights](https://vercel.com/docs/speed-insights) (real-user Core Web Vitals) are wired into the root layout and cover every project.

## Tech stack

[Next.js 16](https://nextjs.org) (App Router) · [React 19](https://react.dev) · TypeScript · CSS Modules. Projects add what they need: Bladestorm uses [three.js](https://threejs.org); ReadBook uses [pdf.js](https://mozilla.github.io/pdf.js/) and [StPageFlip](https://github.com/Nodlik/StPageFlip).

## License

[MIT](LICENSE). Contributions are released under the same license.
