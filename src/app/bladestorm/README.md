# Bladestorm

**Live:** [amazing-ui.vercel.app/bladestorm](https://amazing-ui.vercel.app/bladestorm) · part of [Amazing UI](../../../README.md)

Thousands of glowing swords, and other shapes, that follow your cursor. Lead them as a swarm or a snake, hold them in a formation, fire them, or let them fall like rain. Everything can be tuned live from the sidebar.

![Bladestorm: a magic-circle formation made of glowing swords](_assets/magic-circle.jpg)

## Modes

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

![Bladestorm: a tornado of swords rising from the cursor](_assets/tornado.jpg)

## Formations

- **Classic:** Sunburst, Halo, Spiral, Lotus, Heart (beats), Star, Wings (flap), Wall, Chevron
- **Anime-inspired:** Straw Hat, Fan Crest, Tomoe, Jolly Roger, Crossed Blades, Yin Yang, Sakura, Magic Circle, Ripple Eye, Energy Orb, Leaf Swirl, Crescent Moon

The anime-inspired set is built from generic and traditional motifs, not copies of any official logo.

## Customisation

- **15 shapes + Mixed:** Sword, Kunai, Arrow, Feather, Shuriken, Petal, Spark, Crescent, Butterfly, Heart, Gem, Lightning, Snowflake, Bird, Trident
- **16 colour palettes**, from Jade and Inferno to Neon and Rainbow
- **8 animated backgrounds:** Void, Night, Stars, Nebula, Aurora, Synthwave, Vortex, Mist
- **Tuning:** count (up to 4,000), speed, size, trail length, glow, backdrop brightness
- Adding or removing swords flies them in from, or out to, the screen edges

## Guided tour

On a first visit, a short step-by-step tour highlights each part of the sidebar and explains what it does. It is shown once (remembered in the browser) and can be replayed any time with the **Guide** button at the top of the panel.

## Save & share

- **Link:** the page URL always holds your current settings as a readable hash of only the values you changed, e.g. `/bladestorm#mode=snake&shape=heart&palette=sakura`. **Copy link** shares exactly what you see, and a reload keeps it.
- **JSON:** **Download JSON** saves a preset file, **Import JSON** loads one, **Copy JSON** puts it on the clipboard, and **Reset** returns to the defaults.
- Links and files are validated: unknown keys are ignored, numbers are clamped to the slider ranges, and unknown options are dropped.

## Controls

| Input | Action |
| --- | --- |
| Move | Lead the swords |
| Hold / release | Gather / fire (Swarm, Linear, Snake, Formation) |
| Click | Shockwave (Rain, Snow, Meteor, Fountain, Tornado) |
| Hold | Repel (Gravity) |
| `1`–`9`, `0` | Switch between the 10 modes |
| `H` | Show / hide the sidebar |

Every sidebar section can be collapsed, and collapsed sections show their current value.

## How it works

- **Rendering:** each frame is two instanced draw calls, one for all projectiles and one for all trail segments. Shapes are drawn as signed-distance fields in the fragment shader, so there are no textures or sprites.
- **Simulation:** a struct-of-arrays particle simulation in plain TypeScript, driven by `requestAnimationFrame`. Staggered group movement uses a time-delayed history of cursor positions. The snake follows a history of cursor positions sampled by distance, so it stays laid out when the cursor stops.
- **Post-processing:** an HDR soft clamp, then bloom, then ACES tone mapping. The bloom input runs through a 13-tap Karis-weighted downsample so fast, thin swords don't flicker.
- **Backgrounds:** procedural shaders rendered at CSS resolution and upscaled, which keeps 120 fps on retina displays.
- **Resizing and zoom:** the pixel ratio is re-read and quantised on every resize and capped by a pixel budget. Bloom is sized in CSS pixels so the glow looks the same at any zoom.

## Files

```
bladestorm/
├── page.tsx               # route: /bladestorm
├── layout.tsx             # metadata (title, social cards) and structured data
├── _project.ts            # home page card: name, tagline, cover, tags
├── icon.svg               # browser tab icon (apple-icon.png for iOS / Safari)
├── _assets/               # cover and README screenshots
├── _components/
│   ├── SwordField.tsx     # canvas host, sidebar, keyboard shortcuts, save & share
│   └── Tour.tsx           # first-visit guided tour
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

## Contributing

Ideas that fit well: new shapes (add an SDF to `shaders.ts` and a row to `shapes.ts`), new formations (`formations.ts` / `emblems.ts`), palettes and backgrounds. Keep the frame budget in mind: test with 4,000 swords on a laptop. See the [contribution guide](../../../CONTRIBUTING.md).

Built by [Vaibhav Dhanani](https://github.com/VaibhavDhanani).
