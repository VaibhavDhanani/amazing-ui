// Word lookups: English definitions from dictionaryapi.dev and translations from
// MyMemory. Both are free, keyless and CORS-enabled. Only the selected word or
// phrase is sent; results are cached for the session.
import type { Meaning } from "./db";

export interface Definition {
  word: string;
  phonetic?: string;
  audio?: string;
  meanings: Meaning[];
}

export const LANGUAGES: { code: string; name: string }[] = [
  { code: "hi", name: "Hindi" },
  { code: "gu", name: "Gujarati" },
  { code: "mr", name: "Marathi" },
  { code: "bn", name: "Bengali" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "kn", name: "Kannada" },
  { code: "ml", name: "Malayalam" },
  { code: "pa", name: "Punjabi" },
  { code: "ur", name: "Urdu" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh-CN", name: "Chinese" },
  { code: "ar", name: "Arabic" },
  { code: "tr", name: "Turkish" },
  { code: "id", name: "Indonesian" },
];

export const langName = (code?: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code ?? "";

const defCache = new Map<string, Promise<Definition | null>>();
const trCache = new Map<string, Promise<string | null>>();

export function normalizeWord(raw: string) {
  return raw
    .trim()
    .replace(/[’`]/g, "'")
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")
    .replace(/'s$/i, "");
}

export function isSingleWord(text: string) {
  const w = normalizeWord(text);
  return w.length > 0 && w.length <= 40 && /^[\p{L}][\p{L}'-]*$/u.test(w);
}

export function define(word: string): Promise<Definition | null> {
  const key = word.toLowerCase();
  let p = defCache.get(key);
  if (!p) {
    p = fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        type Entry = {
          word: string;
          phonetic?: string;
          phonetics?: { text?: string; audio?: string }[];
          meanings: { partOfSpeech: string; definitions: { definition: string }[] }[];
        };
        const data = (await res.json()) as Entry[];
        if (!Array.isArray(data) || !data.length) return null;
        const byPos = new Map<string, string[]>();
        for (const entry of data)
          for (const m of entry.meanings ?? []) {
            const list = byPos.get(m.partOfSpeech) ?? [];
            for (const d of m.definitions) if (list.length < 3 && !list.includes(d.definition)) list.push(d.definition);
            byPos.set(m.partOfSpeech, list);
          }
        const phonetics = data.flatMap((e) => e.phonetics ?? []);
        return {
          word: data[0].word,
          phonetic: data.find((e) => e.phonetic)?.phonetic ?? phonetics.find((p) => p.text)?.text,
          audio: phonetics.find((p) => p.audio)?.audio || undefined,
          meanings: [...byPos].map(([pos, defs]) => ({ pos, defs })),
        };
      })
      .catch(() => {
        defCache.delete(key);
        return null;
      });
    defCache.set(key, p);
  }
  return p;
}

export function translate(text: string, to: string, from = "en"): Promise<string | null> {
  const q = text.trim().slice(0, 450);
  const key = `${from}|${to}|${q.toLowerCase()}`;
  let p = trCache.get(key);
  if (!p) {
    p = fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${from}|${to}`)
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as { responseStatus: number | string; responseData?: { translatedText?: string } };
        const t = data.responseData?.translatedText;
        if (Number(data.responseStatus) !== 200 || !t || /MYMEMORY WARNING|INVALID/i.test(t)) return null;
        return decodeEntities(t);
      })
      .catch(() => {
        trCache.delete(key);
        return null;
      });
    trCache.set(key, p);
  }
  return p;
}

function decodeEntities(s: string) {
  const el = document.createElement("textarea");
  el.innerHTML = s;
  return el.value;
}

export function speak(text: string) {
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 0.9;
  speechSynthesis.speak(u);
}
