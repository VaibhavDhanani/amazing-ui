// Single source of truth for every projectile shape. The GLSL lookup tables in
// shaders.ts are generated from this list, so keep the order stable.
//
// scale  – length multiplier relative to a sword
// aspect – quad width / length
// gain   – brightness multiplier (big filled shapes need less)
// core   – thickness of the white-hot centre, in length units
// back   – where the trail starts, as a fraction of length behind the centre
// trail  – trail half-width, as a fraction of length
// motion – 0 none, 1 fast spin, 2 tumble, 3 wing flap, 4 slow spin, 5 upright + sway

export interface ShapeDef {
  key: string;
  label: string;
  scale: number;
  aspect: number;
  gain: number;
  core: number;
  back: number;
  trail: number;
  motion: 0 | 1 | 2 | 3 | 4 | 5;
}

export const SHAPES = [
  { key: "sword", label: "Sword", scale: 1.0, aspect: 0.26, gain: 1.0, core: 0.012, back: 0.42, trail: 0.05, motion: 0 },
  { key: "kunai", label: "Kunai", scale: 0.85, aspect: 0.26, gain: 1.0, core: 0.016, back: 0.4, trail: 0.05, motion: 0 },
  { key: "arrow", label: "Arrow", scale: 1.1, aspect: 0.2, gain: 1.0, core: 0.006, back: 0.45, trail: 0.035, motion: 0 },
  { key: "feather", label: "Feather", scale: 0.9, aspect: 0.32, gain: 0.75, core: 0.02, back: 0.4, trail: 0.06, motion: 0 },
  { key: "shuriken", label: "Shuriken", scale: 0.7, aspect: 1.0, gain: 0.6, core: 0.06, back: 0.0, trail: 0.12, motion: 1 },
  { key: "petal", label: "Petal", scale: 0.68, aspect: 0.75, gain: 0.55, core: 0.08, back: 0.0, trail: 0.1, motion: 2 },
  { key: "spark", label: "Spark", scale: 0.8, aspect: 1.0, gain: 0.85, core: 0.05, back: 0.0, trail: 0.08, motion: 4 },
  { key: "crescent", label: "Crescent", scale: 0.75, aspect: 1.0, gain: 0.6, core: 0.03, back: 0.15, trail: 0.14, motion: 0 },
  { key: "butterfly", label: "Butterfly", scale: 0.95, aspect: 1.0, gain: 0.55, core: 0.04, back: 0.0, trail: 0.07, motion: 3 },
  { key: "heart", label: "Heart", scale: 0.75, aspect: 1.0, gain: 0.55, core: 0.06, back: 0.0, trail: 0.1, motion: 5 },
  { key: "gem", label: "Gem", scale: 0.7, aspect: 0.55, gain: 0.7, core: 0.04, back: 0.1, trail: 0.08, motion: 0 },
  { key: "lightning", label: "Lightning", scale: 0.95, aspect: 0.45, gain: 0.9, core: 0.02, back: 0.3, trail: 0.05, motion: 0 },
  { key: "snowflake", label: "Snowflake", scale: 0.8, aspect: 1.0, gain: 0.7, core: 0.02, back: 0.0, trail: 0.06, motion: 4 },
  { key: "bird", label: "Bird", scale: 0.9, aspect: 1.0, gain: 0.75, core: 0.02, back: 0.0, trail: 0.05, motion: 3 },
  { key: "trident", label: "Trident", scale: 1.05, aspect: 0.3, gain: 1.0, core: 0.012, back: 0.42, trail: 0.045, motion: 0 },
] as const satisfies readonly ShapeDef[];

export type ShapeKey = (typeof SHAPES)[number]["key"] | "mixed";

export const SHAPE_INDEX: Record<string, number> = Object.fromEntries(SHAPES.map((s, i) => [s.key, i]));
