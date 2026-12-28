import { useCallback, useEffect, useRef, useState } from 'react';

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

/** Sound effects, loaded once. */
export function useSounds(enabled: boolean) {
  const sounds = useRef(new Map<string, HTMLAudioElement>());
  return useCallback(
    (name: 'applepay' | 'wrong') => {
      if (!enabled) return;
      const audio = sounds.current.get(name) ?? new Audio(`/sounds/${name}.mp3`);
      sounds.current.set(name, audio);
      audio.currentTime = 0;
      audio.play().catch((error: unknown) => console.warn('The browser blocked a sound', error));
    },
    [enabled],
  );
}
