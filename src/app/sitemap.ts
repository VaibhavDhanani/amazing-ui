import type { MetadataRoute } from "next";
import { PROJECTS } from "./_lib/projects";
import { absoluteUrl } from "./_lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const newest = PROJECTS.map((p) => p.added).sort().at(-1);
  return [
    {
      url: absoluteUrl("/"),
      lastModified: newest,
      changeFrequency: "weekly",
      priority: 1,
      images: PROJECTS.map((p) => absoluteUrl(p.cover.src)),
    },
    ...PROJECTS.map((p) => ({
      url: absoluteUrl(`/${p.slug}`),
      lastModified: p.added,
      changeFrequency: "monthly" as const,
      priority: 0.8,
      images: [absoluteUrl(p.cover.src)],
    })),
  ];
}
