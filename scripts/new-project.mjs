#!/usr/bin/env node
// Scaffold a new Amazing UI project.
//
//   npm run new-project <slug> [-- --name "Pretty Name" --author "Your Name" --github your-handle]
//
// Creates src/app/<slug>/ with a page, layout, project card metadata, tab icon,
// placeholder cover and README, then registers it in src/app/_lib/projects.ts.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(root, "src", "app");
const registryPath = join(appDir, "_lib", "projects.ts");

const RESERVED = new Set(["api", "static", "public", "favicon", "icon", "apple-icon", "robots", "sitemap", "manifest", "opengraph-image", "twitter-image"]);
const ACCENTS = ["#7cc4ff", "#8fe07f", "#ff8fc0", "#ffae5c", "#c69dff", "#6fe3d0", "#ffd84d"];

function fail(msg) {
  console.error(`\n  ✗ ${msg}\n`);
  process.exit(1);
}

// ------------------------------------------------------------------ arguments
const args = process.argv.slice(2);
const opts = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith("--")) {
    const key = a.slice(2);
    const value = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : "";
    opts[key] = value;
  } else positional.push(a);
}

const slug = (positional[0] ?? "").trim();
if (!slug) fail('Give your project a slug, e.g.  npm run new-project my-idea  (add  -- --name "My Idea"  for a custom name)');
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug) || slug.length > 32)
  fail(`"${slug}" isn't a valid slug. Use lowercase letters, numbers and single dashes, e.g. "pixel-garden".`);
if (RESERVED.has(slug)) fail(`"${slug}" is reserved by Next.js. Pick another name.`);

const dir = join(appDir, slug);
if (existsSync(dir)) fail(`src/app/${slug} already exists.`);

const words = slug.split("-");
const name = opts.name || words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const pascal = name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Project";
const ident = words[0] + words.slice(1).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const gitName = (() => {
  try {
    return execSync("git config user.name", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
})();
const author = opts.author || gitName || "Your Name";
const github = opts.github || "";
const accent = ACCENTS[Math.floor(Math.random() * ACCENTS.length)];
const today = new Date().toISOString().slice(0, 10);
const q = (s) => JSON.stringify(s);

// ------------------------------------------------------------------ files
const files = {
  "page.tsx": `import ${pascal} from "./_components/${pascal}";

export default function ${pascal}Page() {
  return <${pascal} />;
}
`,

  "layout.tsx": `import type { Metadata } from "next";
import { JsonLd, projectJsonLd, projectMetadata } from "../_lib/seo";
import project from "./_project";

// Title, description, canonical URL, social cards and structured data come from _project.ts.
export const metadata: Metadata = projectMetadata(project);

export default function ${pascal}Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={projectJsonLd(project)} />
      {children}
    </>
  );
}
`,

  "_project.ts": `import type { Project } from "../_lib/projects";
import cover from "./_assets/cover.svg";
import icon from "./icon.svg";

const project: Project = {
  slug: ${q(slug)},
  name: ${q(name)},
  tagline: "One line about what it does",
  description: "Two or three sentences for the home page card: what people will see and what they can do with it.",
  tags: ["Tag", "Another tag"],
  keywords: ["phrases people might search for"],
  category: "EntertainmentApplication",
  cover,
  icon,
  accent: ${q(accent)},
  author: { name: ${q(author)}${github ? `, github: ${q(github)}` : ""} },
  added: ${q(today)},
};

export default project;
`,

  [`_components/${pascal}.tsx`]: `"use client";

import styles from "./${pascal}.module.css";

export default function ${pascal}() {
  return (
    <main className={styles.page}>
      <h1>${name}</h1>
      <p>
        Start building in <code>src/app/${slug}/_components/${pascal}.tsx</code>.
      </p>
    </main>
  );
}
`,

  [`_components/${pascal}.module.css`]: `.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: #0b0b10;
  color: #eeeef3;
  text-align: center;
}
.page h1 {
  font-size: clamp(32px, 6vw, 56px);
  letter-spacing: -0.03em;
}
.page p {
  color: #9c9cad;
}
.page code {
  color: ${accent};
  font-family: var(--font-geist-mono), ui-monospace, monospace;
}
`,

  "icon.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#14141c"/>
  <text x="32" y="43" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="${accent}">${name[0].toUpperCase()}</text>
</svg>
`,

  "_assets/cover.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900">
  <defs>
    <radialGradient id="g" cx="50%" cy="40%" r="70%">
      <stop offset="0" stop-color="${accent}" stop-opacity=".35"/>
      <stop offset="1" stop-color="#0b0b10" stop-opacity="1"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="#0b0b10"/>
  <rect width="1600" height="900" fill="url(#g)"/>
  <text x="800" y="470" text-anchor="middle" font-family="system-ui, sans-serif" font-size="120" font-weight="700" fill="#eeeef3">${name.replace(/[<&>]/g, "")}</text>
  <text x="800" y="550" text-anchor="middle" font-family="system-ui, sans-serif" font-size="36" fill="#9c9cad">Replace _assets/cover.svg with a screenshot</text>
</svg>
`,

  "README.md": `# ${name}

**Live:** [amazing-ui.vercel.app/${slug}](https://amazing-ui.vercel.app/${slug})

One or two sentences: what is it, and why is it fun?

![${name}](_assets/cover.svg)

## Features

- What can people do with it?
- What makes it feel good?

## Controls

| Input | Action |
| --- | --- |
| Move | ... |

## How it works

A few bullets on the interesting parts: rendering, data, tricky problems you solved.

## Files

\`\`\`
${slug}/
├── page.tsx              # route: /${slug}
├── layout.tsx            # page title and description
├── _project.ts           # home page card (name, tagline, cover, tags)
├── icon.svg              # browser tab icon
├── _assets/              # cover image and README screenshots
└── _components/          # UI
\`\`\`

## Credits

Built by ${author}${github ? ` ([@${github}](https://github.com/${github}))` : ""}.
`,
};

mkdirSync(join(dir, "_components"), { recursive: true });
mkdirSync(join(dir, "_assets"), { recursive: true });
for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);

// ------------------------------------------------------------------ registry
let registry = readFileSync(registryPath, "utf8");
const importMarker = "// @new-project:imports";
const entryMarker = "  // @new-project:entries";
if (!registry.includes(importMarker) || !registry.includes(entryMarker)) {
  console.warn(`\n  ! Couldn't find the markers in ${relative(root, registryPath)}. Add the project there by hand.`);
} else {
  registry = registry
    .replace(importMarker, `import ${ident} from "../${slug}/_project";\n${importMarker}`)
    .replace(entryMarker, `  ${ident},\n${entryMarker}`);
  writeFileSync(registryPath, registry);
}

console.log(`
  ✓ Created src/app/${slug}/ and added it to the home page.

  Next:
    1. npm run dev, then open http://localhost:3000/${slug}
    2. Build in src/app/${slug}/_components/${pascal}.tsx
    3. Fill in src/app/${slug}/_project.ts (tagline, description, tags)
    4. Replace icon.svg and _assets/cover.svg (a screenshot works best)
    5. Write src/app/${slug}/README.md
    6. npm run lint && npm run build, then open a pull request

  Full guide: CONTRIBUTING.md
`);
