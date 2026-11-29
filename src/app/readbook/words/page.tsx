import type { Metadata } from "next";
import Words from "../_components/Words";

// Personal, browser-only content: nothing useful for search engines here.
export const metadata: Metadata = { title: "My words", robots: { index: false, follow: true } };

export default function WordsPage() {
  return <Words />;
}
