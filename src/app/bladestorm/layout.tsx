import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bladestorm",
  description: "Glowing swords, shapes and formations that follow your cursor",
};

export default function BladestormLayout({ children }: LayoutProps<"/bladestorm">) {
  return children;
}
