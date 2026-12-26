"use client";

import * as React from "react";

/** State persisted to localStorage so input survives a dropped connection or reload. */
export function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = React.useState<T>(initial);
  const loaded = React.useRef(false);
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      // Restoring from localStorage must happen after hydration to match the server render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setValue({ ...initial, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  React.useEffect(() => {
    if (!loaded.current) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or unavailable */
    }
  }, [key, value]);
  const clear = React.useCallback(() => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }, [key]);
  return [value, setValue, clear] as const;
}

export function parseNum(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
