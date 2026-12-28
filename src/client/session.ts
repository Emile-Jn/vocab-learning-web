import type { Session } from './context';
import { fetchUser, signOut, syncTransport, type User } from './data/api';
import { readOldLocalData } from './data/importers';
import { emptySnapshot, GUEST, openStorage, type Snapshot } from './data/storage';
import { VocabStore } from './data/store';
import { SyncEngine } from './data/sync';
import { saveQuiz } from './quiz/quiz';

const USER_KEY = 'vocablearning.user';
const GUEST_KEY = 'vocablearning.guest';
const IMPORTED_KEY = 'vocablearning.importedOldData';
const SIGNING_IN_KEY = 'vocablearning.signingIn';

const channelName = (owner: string) => `vocablearning-${owner}`;
let channel: BroadcastChannel | null = null;

/** Remembers, across the redirect, that a different user may come back. */
export const markSigningIn = () => sessionStorage.setItem(SIGNING_IN_KEY, 'true');

function rememberedUser(): User | null {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as User | null;
    return typeof user?.id === 'string' ? user : null;
  } catch {
    return null;
  }
}

async function openSession(owner: string, user: User | null): Promise<Session> {
  const { storage, durable } = await openStorage(owner);
  const store = await VocabStore.open(storage);
  const sync = user && new SyncEngine(store, syncTransport(user.id));

  // Keeps several open tabs in step.
  channel?.close();
  channel = new BroadcastChannel(channelName(owner));
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  channel.onmessage = ({ data }: MessageEvent<'changed' | 'closed'>) => {
    if (data === 'closed') {
      window.location.reload();
      return;
    }
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void store.reload(), 100);
  };
  const tabs = channel;
  store.onSaved = () => tabs.postMessage('changed');

  return { owner, user, store, sync, durable };
}

/** Moves data that the old app kept in this browser into the guest's storage, once. */
async function importOldData(): Promise<void> {
  if (localStorage.getItem(IMPORTED_KEY)) return;
  const old = readOldLocalData(localStorage, Date.now());
  if (old) {
    const { storage, durable } = await openStorage(GUEST);
    if (!durable) return;
    const store = await VocabStore.open(storage);
    store.merge(old.data, 'newest');
    await store.saved();
    if (store.getState().saveFailed) return; // Try again next time; the old data is still there.
  }
  localStorage.setItem(IMPORTED_KEY, 'true');
}

export type StartResult = { session: Session } | { session: null };

/**
 * Decides whose data to open. A user who signed in before is opened straight
 * from this device, without waiting for the server; sync checks the session.
 */
export async function startSession(): Promise<StartResult> {
  await importOldData();
  const remembered = rememberedUser();
  const signingIn = sessionStorage.getItem(SIGNING_IN_KEY) !== null;
  if (remembered && !signingIn) return { session: await openSession(remembered.id, remembered) };

  const user = await fetchUser().catch((error: unknown) => {
    console.warn('Could not check who is signed in', error);
    return null;
  });
  sessionStorage.removeItem(SIGNING_IN_KEY);
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.removeItem(GUEST_KEY);
    return { session: await openSession(user.id, user) };
  }
  if (remembered) return { session: await openSession(remembered.id, remembered) };
  if (localStorage.getItem(GUEST_KEY)) return { session: await openSession(GUEST, null) };
  return { session: null };
}

export async function startGuestSession(): Promise<Session> {
  const session = await openSession(GUEST, null);
  localStorage.setItem(GUEST_KEY, 'true');
  return session;
}

/** Data created on this device before signing in, or null if there is none. */
export async function loadGuestData(): Promise<Snapshot | null> {
  const { storage } = await openStorage(GUEST);
  const snapshot = await storage.load().catch(emptySnapshot);
  return snapshot.words.some((word) => !word.deleted) || snapshot.reviews.length ? snapshot : null;
}

export async function deleteGuestData(): Promise<void> {
  const { storage } = await openStorage(GUEST);
  await storage.destroy();
}

/** Removes this user's data from the device and starts over. */
export async function forgetUser(session: Session): Promise<void> {
  session.sync?.stop();
  session.store.onSaved = null;
  localStorage.removeItem(USER_KEY);
  saveQuiz(session.owner, null);
  await session.store.destroy();
  channel?.postMessage('closed');
  window.location.assign('/');
}

export async function endSession(session: Session): Promise<void> {
  await signOut();
  await forgetUser(session);
}
