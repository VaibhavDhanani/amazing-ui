import type { Project } from "../_lib/projects";
import cover from "./_assets/page-turn.jpg";
import icon from "./icon.svg";

const project: Project = {
  slug: "readbook",
  name: "ReadBook",
  tagline: "Read your PDFs like real books",
  description:
    "Pages that curl when you drag them, a ribbon bookmark, highlights in six colours, and a word list that remembers every meaning and translation you look up. Your books never leave your browser.",
  tags: ["PDF", "Page flip", "IndexedDB", "Dictionary"],
  keywords: ["PDF reader", "read PDF online", "PDF flipbook", "page turn effect", "highlight PDF", "vocabulary builder", "word translation"],
  category: "EducationalApplication",
  cover,
  icon,
  accent: "#e3ad62",
  author: { name: "Vaibhav Dhanani", github: "VaibhavDhanani" },
  added: "2026-11-30",
};

export default project;
