import type { Project } from "../_lib/projects";
import cover from "./_assets/magic-circle.jpg";
import icon from "./icon.svg";

const project: Project = {
  slug: "bladestorm",
  name: "Bladestorm",
  tagline: "Thousands of glowing swords that follow your cursor",
  description:
    "A WebGL playground of up to 4,000 glowing projectiles. Lead them as a swarm or a snake, hold them in formations like a straw hat or a magic circle, or let them fall as rain.",
  tags: ["WebGL", "three.js", "Shaders", "Particles"],
  keywords: ["cursor effect", "interactive particle animation", "flying swords", "glowing particles", "three.js demo", "creative coding"],
  category: "EntertainmentApplication",
  cover,
  icon,
  accent: "#a46bff",
  author: { name: "Vaibhav Dhanani", github: "VaibhavDhanani" },
  added: "2026-11-27",
};

export default project;
