import type { Metadata } from "next";
import { Instrument_Serif } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { PROJECTS, REPO_URL, projectDocsUrl, type Project } from "./_lib/projects";
import { JsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL, absoluteUrl, projectJsonLd } from "./_lib/seo";
import styles from "./_components/Home.module.css";
import ogImage from "./_assets/og-home.jpg";

// Display face for the hero headline only; the interface stays in Geist.
const display = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-display" });

const og = { url: ogImage.src, width: ogImage.width, height: ogImage.height, alt: `${SITE_NAME} home page` };

// Only the home page uses this image; projects set their own from their cover.
export const metadata: Metadata = {
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    url: "/",
    title: `${SITE_NAME}: ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: [og],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME}: ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: [og],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
    },
    {
      "@type": "ItemList",
      name: `${SITE_NAME} projects`,
      itemListElement: PROJECTS.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: absoluteUrl(`/${p.slug}`),
        item: projectJsonLd(p, false),
      })),
    },
  ],
};

const CONTRIBUTING = `${REPO_URL}/blob/main/CONTRIBUTING.md`;
// Like a museum catalogue: numbered and listed in the order projects joined.
const byAge = [...PROJECTS].sort((a, b) => a.added.localeCompare(b.added));
const numberOf = (p: Project) => String(byAge.indexOf(p) + 1).padStart(2, "0");
const month = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export default function Home() {
  const nextNo = String(PROJECTS.length + 1).padStart(2, "0");
  return (
    <div className={`${styles.page} ${display.variable}`}>
      <JsonLd data={jsonLd} />

      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          Amazing UI
        </Link>
        <nav className={styles.nav} aria-label="Site">
          <a href={CONTRIBUTING} className={styles.navLink}>
            Contribute
          </a>
          <a href={REPO_URL} className={styles.secondary}>
            <GitHubIcon />
            GitHub
          </a>
        </nav>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <h1>Interactive web experiments you can open and play with</h1>
            <p className={styles.lede}>
              Each one is a small, complete app with its own page, code and docs. Anyone can add the next one.
            </p>
            <div className={styles.actions}>
              <a href="#exhibits" className={styles.primary}>
                See the projects
              </a>
              <a href={CONTRIBUTING} className={styles.secondary}>
                Add your own
              </a>
            </div>
          </div>

          <nav className={styles.index} aria-label="Projects in this collection">
            <p className={styles.indexLabel}>In this collection</p>
            <ol>
              {byAge.map((p) => (
                <li key={p.slug}>
                  <Link href={`/${p.slug}`} className={styles.indexRow}>
                    <span className={styles.no}>No. {numberOf(p)}</span>
                    <span className={styles.indexName}>{p.name}</span>
                    <span className={styles.indexLine}>{p.tagline}</span>
                    <ArrowIcon />
                  </Link>
                </li>
              ))}
              <li>
                <a href={CONTRIBUTING} className={`${styles.indexRow} ${styles.indexOpen}`}>
                  <span className={styles.no}>No. {nextNo}</span>
                  <span className={styles.indexName}>Yours</span>
                  <span className={styles.indexLine}>An open slot for the next project</span>
                  <ArrowIcon />
                </a>
              </li>
            </ol>
          </nav>
        </section>

        <section id="exhibits" className={styles.exhibits} aria-label="Projects">
          {byAge.map((p, i) => (
            <article key={p.slug} className={styles.exhibit}>
              <Link href={`/${p.slug}`} className={styles.frame} aria-label={`Open ${p.name}`}>
                <Image
                  src={p.cover}
                  alt={`${p.name}: ${p.tagline}`}
                  placeholder={p.cover.blurDataURL ? "blur" : "empty"}
                  sizes="(max-width: 900px) 100vw, 66vw"
                  className={styles.cover}
                  priority={i === 0}
                />
              </Link>

              <div className={styles.placard}>
                <p className={styles.no}>No. {numberOf(p)}</p>
                <h2>{p.name}</h2>
                <p className={styles.tagline}>{p.tagline}</p>
                <p className={styles.description}>{p.description}</p>
                <dl className={styles.facts}>
                  <div>
                    <dt>Medium</dt>
                    <dd>{p.tags.join(", ")}</dd>
                  </div>
                  <div>
                    <dt>Added</dt>
                    <dd>{month(p.added)}</dd>
                  </div>
                  <div>
                    <dt>Made by</dt>
                    <dd>
                      {p.author.github ? <a href={`https://github.com/${p.author.github}`}>{p.author.name}</a> : p.author.name}
                    </dd>
                  </div>
                </dl>
                <div className={styles.placardActions}>
                  <Link href={`/${p.slug}`} className={styles.secondary}>
                    Open {p.name}
                  </Link>
                  <a href={projectDocsUrl(p.slug)} className={styles.textLink}>
                    Read the docs
                  </a>
                </div>
              </div>
            </article>
          ))}
        </section>

        <section className={styles.next} aria-labelledby="next-title">
          <div>
            <p className={styles.no}>No. {nextNo}</p>
            <h2 id="next-title">Add the next project</h2>
            <p className={styles.description}>
              Every project lives in its own folder with its own page, icon and README. Scaffold one with a single command,
              build it, and open a pull request.
            </p>
            <a href={CONTRIBUTING} className={styles.textLink}>
              Read the contribution guide
            </a>
          </div>
          <ol className={styles.steps}>
            <li>
              <span className={styles.no}>1</span>
              <span>
                Scaffold it
                <code>npm run new-project my-idea</code>
              </span>
            </li>
            <li>
              <span className={styles.no}>2</span>
              <span>
                Build it at <code>localhost:3000/my-idea</code>
              </span>
            </li>
            <li>
              <span className={styles.no}>3</span>
              <span>Fill in its card and README, then open a pull request</span>
            </li>
          </ol>
        </section>
      </main>

      <footer className={styles.footer}>
        <span>Amazing UI</span>
        <span>MIT licensed</span>
        <a href={REPO_URL}>Source on GitHub</a>
      </footer>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="arrow"
    >
      <path d="M3.5 8h9M8.5 4l4 4-4 4" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
