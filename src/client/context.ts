import { createContext, useContext, useSyncExternalStore } from 'react';
import type { User } from './data/api';
import type { VocabState, VocabStore } from './data/store';
import type { SyncEngine, SyncStatus } from './data/sync';

export type Tone = 'info' | 'error';
export type ShowToast = (message: string, tone?: Tone) => void;

export interface Session {
  /** User ID, or `guest`. */
  owner: string;
  user: User | null;
  store: VocabStore;
  sync: SyncEngine | null;
  /** False if this browser refuses to store data. */
  durable: boolean;
}

export const SessionContext = createContext<Session | null>(null);
export const ToastContext = createContext<ShowToast>(() => {});

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionContext');
  return session;
}

export const useToast = () => useContext(ToastContext);

/** The vocabulary data; the component updates when it changes. */
export function useVocab(): VocabState {
  const { store } = useSession();
  return useSyncExternalStore(store.subscribe, store.getState);
}

const noSubscription = () => () => {};

/** The sync status, or null for a guest. */
export function useSyncStatus(): SyncStatus | null {
  const { sync } = useSession();
  return useSyncExternalStore(sync?.subscribe ?? noSubscription, () => sync?.getStatus() ?? null);
}
