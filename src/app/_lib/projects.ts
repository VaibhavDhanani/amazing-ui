// The list of projects shown on the home page. Each project describes itself in
// its own `src/app/<slug>/_project.ts`; this file only collects them.
// `npm run new-project` adds new entries at the markers below.
import type { StaticImageData } from "next/image";

import bladestorm from "../bladestorm/_project";
import readbook from "../readbook/_project";
// @new-project:imports

export interface Project {
  /** URL segment and folder name: `src/app/<slug>` is served at `/<slug>`. */
  slug: string;
  name: string;
  /** One line, shown on the card and as the page description. */
  tagline: string;
  /** Two or three sentences for the home page. */
  description: string;
  /** Short labels such as "WebGL" or "PDF". Three or four is plenty. */
  tags: string[];
  /** Extra search phrases people might use to find it (meta keywords, structured data). */
  keywords?: string[];
  /** schema.org applicationCategory, e.g. "EntertainmentApplication", "EducationalApplication", "DesignApplication". */
  category: string;
  /** Card image, roughly 16:9, under ~300 KB. Usually a screenshot. */
  cover: StaticImageData;
  /** The project's tab icon (`src/app/<slug>/icon.svg`). */
  icon: StaticImageData;
  /** Accent colour used for the card glow, e.g. "#e3ad62". */
  accent: string;
  author: { name: string; github?: string };
  /** Date the project was added, YYYY-MM-DD. Newest projects are listed first. */
  added: string;
}

export const PROJECTS: Project[] = [
  bladestorm,
  readbook,
  // @new-project:entries
].sort((a, b) => b.added.localeCompare(a.added));

export const REPO_URL = "https://github.com/VaibhavDhanani/amazing-ui";
export const projectDocsUrl = (slug: string) => `${REPO_URL}/tree/main/src/app/${slug}#readme`;
