// Shared SEO helpers: site constants, per-project metadata and JSON-LD.
import type { Metadata } from "next";
import type { Project } from "./projects";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://amazing-ui.vercel.app").replace(/\/$/, "");
export const SITE_NAME = "Amazing UI";
export const SITE_TAGLINE = "Interactive UI experiments you can open and play with";
export const SITE_DESCRIPTION =
  "Amazing UI is an open-source collection of interactive web experiments: glowing WebGL particle effects, a PDF reader with real page turns, and more. Each project is a small, complete app.";

export const absoluteUrl = (path = "/") => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/** Title, description, canonical URL, Open Graph and Twitter card for a project's layout. */
export function projectMetadata(p: Project): Metadata {
  const image = {
    url: p.cover.src,
    width: p.cover.width,
    height: p.cover.height,
    alt: `${p.name}: ${p.tagline}`,
  };
  return {
    title: `${p.name}: ${p.tagline}`,
    description: p.description,
    keywords: [...p.tags, ...(p.keywords ?? [])],
    authors: [{ name: p.author.name, url: p.author.github ? `https://github.com/${p.author.github}` : undefined }],
    alternates: { canonical: `/${p.slug}` },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url: `/${p.slug}`,
      title: `${p.name}: ${p.tagline}`,
      description: p.description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: `${p.name}: ${p.tagline}`,
      description: p.description,
      images: [image],
    },
  };
}

/** schema.org description of a project as a free web app. Nest it with `withContext: false`. */
export function projectJsonLd(p: Project, withContext = true) {
  return {
    ...(withContext ? { "@context": "https://schema.org" } : {}),
    "@type": "WebApplication",
    name: p.name,
    alternateName: `${p.name} by ${SITE_NAME}`,
    description: p.description,
    url: absoluteUrl(`/${p.slug}`),
    image: absoluteUrl(p.cover.src),
    applicationCategory: p.category,
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    keywords: [...p.tags, ...(p.keywords ?? [])].join(", "),
    datePublished: p.added,
    author: {
      "@type": "Person",
      name: p.author.name,
      ...(p.author.github ? { url: `https://github.com/${p.author.github}` } : {}),
    },
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
  };
}

/** Renders structured data. `<` is escaped so content can't close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
  );
}
