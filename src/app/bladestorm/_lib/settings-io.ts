// Save / share Bladestorm settings as JSON files and as URL hashes.
// Everything coming in (files, links) is untrusted: unknown keys are dropped,
// numbers are clamped to the slider ranges and enum values must be known.
import { MAX_SWORDS, MAX_TRAIL, type Mode, type SwordSettings } from "./engine";
import { PALETTES } from "./palettes";
import { SHAPES } from "./shapes";
import { FORMATIONS } from "./formations";
import { BACKGROUNDS } from "./backgrounds";
import { cleanName } from "./text";

// The first view every visitor sees: 4,000 sparks swirling in to spell "Almighty" over the aurora.
export const DEFAULTS: SwordSettings = {
  count: 4000,
  trail: 20,
  size: 1.15,
  glow: 0.5,
  speed: 1,
  mode: "name",
  formation: "strawhat",
  launch: "groups",
  groupSize: 20,
  delay: 70,
  palette: "amethyst",
  shape: "spark",
  background: "aurora",
  bgLevel: 1,
  wave: 45,
  wavelength: 260,
  slither: 4,
  spacing: 12,
  thickness: 2,
  text: "",
};

const MODE_KEYS: readonly Mode[] = [
  "swarm", "linear", "snake", "formation", "name", "rain", "snow", "meteor", "fountain", "tornado", "gravity",
];

type Rule =
  | { kind: "num"; min: number; max: number; int?: boolean }
  | { kind: "enum"; values: readonly string[] }
  | { kind: "text" };

const RULES: Record<keyof SwordSettings, Rule> = {
  count: { kind: "num", min: 50, max: MAX_SWORDS, int: true },
  trail: { kind: "num", min: 0, max: MAX_TRAIL, int: true },
  size: { kind: "num", min: 0.5, max: 2.5 },
  glow: { kind: "num", min: 0, max: 2.5 },
  speed: { kind: "num", min: 0.2, max: 3 },
  mode: { kind: "enum", values: MODE_KEYS },
  formation: { kind: "enum", values: FORMATIONS.map((f) => f.key) },
  launch: { kind: "enum", values: ["all", "groups", "single"] },
  groupSize: { kind: "num", min: 2, max: 200, int: true },
  delay: { kind: "num", min: 0, max: 300, int: true },
  palette: { kind: "enum", values: Object.keys(PALETTES) },
  shape: { kind: "enum", values: [...SHAPES.map((s) => s.key), "mixed"] },
  background: { kind: "enum", values: BACKGROUNDS.map((b) => b.key) },
  bgLevel: { kind: "num", min: 0, max: 2 },
  wave: { kind: "num", min: 0, max: 160 },
  wavelength: { kind: "num", min: 60, max: 800 },
  slither: { kind: "num", min: 0, max: 12 },
  spacing: { kind: "num", min: 4, max: 40, int: true },
  thickness: { kind: "num", min: 1, max: 12, int: true },
  text: { kind: "text" },
};

const KEYS = Object.keys(RULES) as (keyof SwordSettings)[];

/** Keep only known keys with valid values; numbers are clamped (and rounded to 3 dp). */
export function sanitize(input: unknown): Partial<SwordSettings> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const src = input as Record<string, unknown>;
  const out: Record<string, number | string> = {};
  for (const key of KEYS) {
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    const rule = RULES[key];
    const raw = src[key];
    if (rule.kind === "num") {
      const v = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
      if (!Number.isFinite(v)) continue;
      let c = Math.min(rule.max, Math.max(rule.min, v));
      c = rule.int ? Math.round(c) : Math.round(c * 1000) / 1000;
      out[key] = c;
    } else if (rule.kind === "text") {
      // Free text from a link or file: only ever drawn on a canvas, never parsed as markup.
      if (typeof raw === "string") out[key] = cleanName(raw).trim();
    } else if (typeof raw === "string" && rule.values.includes(raw)) {
      out[key] = raw;
    }
  }
  return out as Partial<SwordSettings>;
}

/** Only the settings that differ from the defaults (keeps links short). */
export function diffFromDefaults(s: SwordSettings): Partial<SwordSettings> {
  const out: Record<string, number | string> = {};
  for (const key of KEYS) if (s[key] !== DEFAULTS[key]) out[key] = s[key];
  return out as Partial<SwordSettings>;
}

// ---------------------------------------------------------------- JSON files

const FILE_APP = "bladestorm";
const FILE_VERSION = 1;

export function toJSON(s: SwordSettings): string {
  return JSON.stringify({ app: FILE_APP, version: FILE_VERSION, settings: s }, null, 2);
}

/**
 * Parse a settings file. Accepts `{ app, version, settings }` or a bare settings object.
 * Returns null when nothing usable is inside.
 */
export function fromJSON(text: string): Partial<SwordSettings> | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  if ("app" in obj && obj.app !== FILE_APP) return null;
  const settings = sanitize("settings" in obj ? obj.settings : obj);
  return Object.keys(settings).length ? settings : null;
}

export function fileName(s: SwordSettings) {
  return `bladestorm-${s.mode}-${s.shape}.json`;
}

// ---------------------------------------------------------------- URL hash

/** Readable hash of non-default settings, e.g. "mode=snake&shape=heart&count=900". */
export function toHash(s: SwordSettings): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(diffFromDefaults(s))) params.set(k, String(v));
  return params.toString();
}

export function fromHash(hash: string): Partial<SwordSettings> {
  const clean = hash.replace(/^#/, "");
  if (!clean) return {};
  const raw: Record<string, string> = {};
  new URLSearchParams(clean).forEach((v, k) => {
    raw[k] = v;
  });
  return sanitize(raw);
}
