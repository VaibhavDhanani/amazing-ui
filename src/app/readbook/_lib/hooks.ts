"use client";

import { useEffect, useMemo, useState } from "react";
import { DB_EVENT } from "./db";

/** A counter that bumps whenever one of the given stores is written to. */
export function useDbTick(...stores: string[]) {
  const [tick, setTick] = useState(0);
  const key = stores.join(",");
  useEffect(() => {
    const names = key.split(",");
    const on = (e: Event) => {
      if (names.includes((e as CustomEvent<string>).detail)) setTick((t) => t + 1);
    };
    window.addEventListener(DB_EVENT, on);
    return () => window.removeEventListener(DB_EVENT, on);
  }, [key]);
  return tick;
}

/** An object URL for a blob that is revoked when the blob changes or the component unmounts. */
export function useObjectUrl(blob?: Blob | null) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

export function formatDuration(seconds: number) {
  const m = Math.round(seconds / 60);
  if (m < 1) return "just started";
  if (m < 60) return `${m} min read`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m read`;
}

export function timeAgo(ts?: number) {
  if (!ts) return "never opened";
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ts).toLocaleDateString();
}

export function formatBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
