import { useCallback, useEffect, useState } from 'react';
import { loadSounds, playSound, type SoundName } from './sounds';

/** The current time, updated every minute so that scores and due dates stay right. */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Shows only the start of a long list, and more on request. Starts over when `resetKey` changes. */
export function usePaged<T>(items: readonly T[], resetKey: string, pageSize = 100) {
  const [page, setPage] = useState({ key: resetKey, size: pageSize });
  const size = page.key === resetKey ? page.size : pageSize;
  return {
    visible: items.slice(0, size),
    remaining: Math.max(0, items.length - size),
    showMore: () => setPage({ key: resetKey, size: size + pageSize }),
  };
}

/** Sound effects, loaded ahead when they are on. */
export function useSounds(enabled: boolean) {
  useEffect(() => {
    if (enabled) loadSounds();
  }, [enabled]);
  return useCallback(
    (name: SoundName) => {
      if (enabled) void playSound(name);
    },
    [enabled],
  );
}
