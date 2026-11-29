import type { Metadata } from "next";
import Reader from "../_components/Reader";

// Personal, browser-only content: nothing useful for search engines here.
export const metadata: Metadata = { title: "Reading", robots: { index: false, follow: true } };

export default function ReadPage() {
  return <Reader />;
}
