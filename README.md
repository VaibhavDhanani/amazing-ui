# Amazing UI

**Live:** [amazing-ui.vercel.app](https://amazing-ui.vercel.app)

A collection of interactive UI experiments built with **Next.js**, **React** and **three.js**.
Each experiment is a self-contained sub-project with its own route.

| Project | Route | What it is |
| --- | --- | --- |
| [Bladestorm](https://amazing-ui.vercel.app/bladestorm) | `/bladestorm` | Thousands of glowing swords (and other shapes) that follow your cursor, form shapes, and rain from the sky |

Opening `/` redirects to `/bladestorm` for now.

---

## Bladestorm

![Bladestorm: a magic-circle formation made of glowing swords](docs/screenshots/bladestorm-magic-circle.jpg)

A WebGL playground of glowing projectiles that react to your cursor. Everything can be tuned live from the sidebar.

![Bladestorm: a tornado of swords rising from the cursor](docs/screenshots/bladestorm-tornado.jpg)

### Modes

| Mode | Behaviour |
| --- | --- |
| **Swarm** | Swords orbit and flock around the cursor |
| **Linear** | Swords fly in straight lines to the cursor, group by group |
| **Snake** | Swords trace your cursor's path as a slithering snake, with adjustable wave, wavelength, slither speed, spacing and thickness |
| **Formation** | Swords hold a shape around the cursor (see below) |
| **Rain / Snow / Meteor** | Swords fall, drift or streak across the screen; the cursor parts them |
| **Fountain** | Swords spray up from the cursor and arc back down |
| **Tornado** | A spinning funnel rises from the cursor |
| **Gravity** | Swords orbit the cursor like planets; hold to push them away |

In Swarm, Linear and Snake, **hold** the mouse button to gather the swords into a formation and **release** to fire them. With *Launch* set to *Groups* or *One by one*, they move and fire in sequence instead of all at once.

### Formations

- **Classic:** Sunburst, Halo, Spiral, Lotus, Heart (beats), Star, Wings (flap), Wall, Chevron
- **Anime-inspired:** Straw Hat, Fan Crest, Tomoe, Jolly Roger, Crossed Blades, Yin Yang, Sakura, Magic Circle, Ripple Eye, Energy Orb, Leaf Swirl, Crescent Moon

The anime-inspired set is built from generic and traditional motifs, not copies of any official logo.

### Customisation

- **15 shapes + Mixed:** Sword, Kunai, Arrow, Feather, Shuriken, Petal, Spark, Crescent, Butterfly, Heart, Gem, Lightning, Snowflake, Bird, Trident
- **16 colour palettes**, from Jade and Inferno to Neon and Rainbow
- **8 animated backgrounds:** Void, Night, Stars, Nebula, Aurora, Synthwave, Vortex, Mist
- **Tuning:** count (up to 4,000), speed, size, trail length, glow, backdrop brightness
- Adding or removing swords flies them in from, or out to, the screen edges

### Guided tour

On a first visit, a short step-by-step tour highlights each part of the sidebar and explains what it does. It is shown once (remembered in the browser) and can be replayed any time with the **Guide** button at the top of the panel.

### Save & share

- **Link:** the page URL always holds your current settings as a readable hash of only the values you changed, e.g. `/bladestorm#mode=snake&shape=heart&palette=sakura`. **Copy link** shares exactly what you see, and a reload keeps it.
- **JSON:** **Download JSON** saves a preset file, **Import JSON** loads one, **Copy JSON** puts it on the clipboard, and **Reset** returns to the defaults.
- Links and files are validated: unknown keys are ignored, numbers are clamped to the slider ranges, and unknown options are dropped.

### Controls

| Input | Action |
| --- | --- |
| Move | Lead the swords |
| Hold / release | Gather / fire (Swarm, Linear, Snake, Formation) |
| Click | Shockwave (Rain, Snow, Meteor, Fountain, Tornado) |
| Hold | Repel (Gravity) |
| `1`–`9`, `0` | Switch between the 10 modes |
| `H` | Show / hide the sidebar |

Every sidebar section can be collapsed, and collapsed sections show their current value.

### How it works

- **Rendering:** each frame is two instanced draw calls, one for all projectiles and one for all trail segments. Shapes are drawn as signed-distance fields in the fragment shader, so there are no textures or sprites.
- **Simulation:** a struct-of-arrays particle simulation in plain TypeScript, driven by `requestAnimationFrame`. Staggered group movement uses a time-delayed history of cursor positions. The snake follows a history of cursor positions sampled by distance, so it stays laid out when the cursor stops.
- **Post-processing:** an HDR soft clamp, then bloom, then ACES tone mapping. The bloom input runs through a 13-tap Karis-weighted downsample so fast, thin swords don't flicker.
- **Backgrounds:** procedural shaders rendered at CSS resolution and upscaled, which keeps 120 fps on retina displays.
- **Resizing and zoom:** the pixel ratio is re-read and quantised on every resize and capped by a pixel budget. Bloom is sized in CSS pixels so the glow looks the same at any zoom.

---

## Deployment

Hosted on [Vercel](https://vercel.com) and connected to this repository: every push to `main` deploys to production at [amazing-ui.vercel.app](https://amazing-ui.vercel.app), and pull requests get preview deployments. No environment variables are needed.

[Vercel Web Analytics](https://vercel.com/docs/analytics) (cookieless page views) and [Speed Insights](https://vercel.com/docs/speed-insights) (real-user Core Web Vitals) are wired into the root layout and apply to every sub-project. They only report on Vercel deployments, and must be enabled once in the Vercel project's **Analytics** and **Speed Insights** tabs.

## Getting started

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000); it redirects to `/bladestorm`.

Other scripts: `npm run build`, `npm run start`, `npm run lint`.

## Project structure

```
amazing-ui/
├── next.config.ts                 # redirect: /  →  /bladestorm
├── docs/screenshots/              # README images
└── src/app/
    ├── layout.tsx                 # shared shell; page titles become "<Project> · Amazing UI"
    ├── globals.css                # neutral base styles shared by all projects
    └── bladestorm/                # → /bladestorm
        ├── page.tsx
        ├── layout.tsx             # project title and description
        ├── _components/           # SwordField (canvas host + sidebar) and the guided Tour
        └── _lib/
            ├── engine.ts          # simulation, input, render loop, post-processing
            ├── shaders.ts         # projectile + trail shaders (SDF shapes)
            ├── shapes.ts          # shape table; GLSL lookups are generated from it
            ├── formations.ts      # classic formation layouts
            ├── emblems.ts         # anime-inspired formation layouts
            ├── backgrounds.ts     # procedural backdrop shaders
            ├── palettes.ts        # colour palettes
            └── settings-io.ts     # defaults, validation, JSON + share-link encoding
```

Folders prefixed with `_` are [private folders](https://nextjs.org/docs/app/getting-started/project-structure#private-folders) and never become routes.

## Adding a new project

1. Create `src/app/<name>/page.tsx`. It will be served at `/<name>`.
2. Optionally add `src/app/<name>/layout.tsx` with `export const metadata = { title: "<Name>" }`.
3. Keep the project's code in `src/app/<name>/_components` and `src/app/<name>/_lib`.
4. Add a row to the projects table above.

## Tech stack

[Next.js 16](https://nextjs.org) (App Router) · [React 19](https://react.dev) · [three.js](https://threejs.org) · TypeScript · CSS Modules
