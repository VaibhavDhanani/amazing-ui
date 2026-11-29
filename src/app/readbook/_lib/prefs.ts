// Reader preferences in localStorage, exposed as an external store for React.
import { useSyncExternalStore } from "react";

export type Theme = "paper" | "white" | "sepia" | "night";

export interface Prefs {
  theme: Theme;
  sound: boolean;
  lang: string;
  underlineWords: boolean;
}

const KEY = "readbook:prefs";

function guessLang(): string {
  if (typeof navigator === "undefined") return "hi";
  for (const l of navigator.languages ?? [navigator.language]) {
    const base = l.split("-")[0];
    if (base !== "en") return base === "zh" ? "zh-CN" : base;
  }
  return "hi";
}

export const DEFAULT_PREFS: Prefs = { theme: "paper", sound: true, lang: "hi", underlineWords: true };

let cache: Prefs | null = null;
const listeners = new Set<() => void>();

function read(): Prefs {
  if (cache) return cache;
  let stored: Partial<Prefs> = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    /* private mode or bad JSON */
  }
  cache = { ...DEFAULT_PREFS, lang: guessLang(), ...stored };
  return cache;
}

export function setPrefs(changes: Partial<Prefs>) {
  cache = { ...read(), ...changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_PREFS);
}
