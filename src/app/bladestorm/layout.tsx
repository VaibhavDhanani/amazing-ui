import type { Metadata } from "next";
import { JsonLd, projectJsonLd, projectMetadata } from "../_lib/seo";
import project from "./_project";

export const metadata: Metadata = projectMetadata(project);

export default function BladestormLayout({ children }: LayoutProps<"/bladestorm">) {
  return (
    <>
      <JsonLd data={projectJsonLd(project)} />
      {children}
    </>
  );
}
