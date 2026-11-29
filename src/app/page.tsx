import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PROJECTS, REPO_URL, projectDocsUrl } from "./_lib/projects";
import { JsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL, absoluteUrl, projectJsonLd } from "./_lib/seo";
import styles from "./_components/Home.module.css";
import ogImage from "./_assets/og-home.jpg";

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

export default function Home() {
  return (
    <div className={styles.page}>
      <JsonLd data={jsonLd} />
      <div className={styles.glow} aria-hidden />

      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <Spark />
          <span>Amazing UI</span>
        </Link>
        <nav className={styles.nav}>
          <a href={`${REPO_URL}/blob/main/CONTRIBUTING.md`} className={styles.navLink}>
            Contribute
          </a>
          <a href={REPO_URL} className={styles.github} aria-label="Amazing UI on GitHub">
            <GitHubIcon />
            <span>GitHub</span>
          </a>
        </nav>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <p className={styles.kicker}>
            {PROJECTS.length} {PROJECTS.length === 1 ? "project" : "projects"} · open source
          </p>
          <h1>
            Small platforms that make the web <em>feel like something.</em>
          </h1>
          <p className={styles.lede}>
            Amazing UI is a growing collection of interactive experiments. Each one is a complete little app with its own
            page, code and docs, and anyone can add the next one.
          </p>
        </section>

        <section className={styles.grid} aria-label="Projects">
          {PROJECTS.map((p, i) => (
            <article key={p.slug} className={styles.card} style={{ ["--accent" as string]: p.accent }}>
              <Link href={`/${p.slug}`} className={styles.coverLink} aria-label={`Open ${p.name}`}>
                <Image
                  src={p.cover}
                  alt={`${p.name}: ${p.tagline}`}
                  placeholder={p.cover.blurDataURL ? "blur" : "empty"}
                  sizes="(max-width: 760px) 100vw, 50vw"
                  className={styles.cover}
                  priority={i < 2}
                />
                <span className={styles.open}>Open {p.name} →</span>
              </Link>
              <div className={styles.body}>
                <div className={styles.titleRow}>
                  <Image src={p.icon} alt="" width={40} height={40} className={styles.icon} />
                  <div>
                    <h2>
                      <Link href={`/${p.slug}`}>{p.name}</Link>
                    </h2>
                    <p className={styles.tagline}>{p.tagline}</p>
                  </div>
                </div>
                <p className={styles.description}>{p.description}</p>
                <ul className={styles.tags}>
                  {p.tags.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <div className={styles.footer}>
                  <span className={styles.author}>
                    by{" "}
                    {p.author.github ? <a href={`https://github.com/${p.author.github}`}>{p.author.name}</a> : p.author.name}
                  </span>
                  <a href={projectDocsUrl(p.slug)} className={styles.docs}>
                    Docs
                  </a>
                </div>
              </div>
            </article>
          ))}

          <article className={`${styles.card} ${styles.next}`}>
            <div className={styles.nextBody}>
              <div className={styles.plus} aria-hidden>
                +
              </div>
              <h2>Build the next one</h2>
              <p>
                Got an idea for an interface that feels alive? Every project lives in its own folder. Scaffold one with a
                single command and open a pull request.
              </p>
              <code className={styles.code}>npm run new-project my-idea</code>
              <a href={`${REPO_URL}/blob/main/CONTRIBUTING.md`} className={styles.cta}>
                Read the contribution guide →
              </a>
            </div>
          </article>
        </section>
      </main>

      <footer className={styles.pageFooter}>
        Built with Next.js · <a href={REPO_URL}>Source on GitHub</a>
      </footer>
    </div>
  );
}

function Spark() {
  return (
    <svg viewBox="0 0 64 64" width="26" height="26" aria-hidden>
      <defs>
        <linearGradient id="home-spark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd38a" />
          <stop offset=".55" stopColor="#c58bff" />
          <stop offset="1" stopColor="#6fe3d0" />
        </linearGradient>
      </defs>
      <path
        d="M28 9c1.6 12.6 4.4 15.4 17 17-12.6 1.6-15.4 4.4-17 17-1.6-12.6-4.4-15.4-17-17 12.6-1.6 15.4-4.4 17-17Z"
        fill="url(#home-spark)"
      />
      <path
        d="M46 38c.8 6.3 2.2 7.7 8.5 8.5-6.3.8-7.7 2.2-8.5 8.5-.8-6.3-2.2-7.7-8.5-8.5 6.3-.8 7.7-2.2 8.5-8.5Z"
        fill="#6fe3d0"
      />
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
