import type { Metadata } from "next";
import { Literata } from "next/font/google";
import { JsonLd, projectJsonLd, projectMetadata } from "../_lib/seo";
import project from "./_project";

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  ...projectMetadata(project),
  // Sub-pages read "My words · ReadBook".
  title: { default: `${project.name}: ${project.tagline}`, template: `%s · ${project.name}` },
};

export default function ReadBookLayout({ children }: LayoutProps<"/readbook">) {
  return (
    <div className={literata.variable}>
      <JsonLd data={projectJsonLd(project)} />
      {children}
    </div>
  );
}
