import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Changes, Language, Review, SettingsRecord, Word } from '../../shared/types';

export const GUEST = 'guest';

/** Everything saved on this device for one owner (an account, or the guest). */
export interface Snapshot extends Changes {
  /** The last server change number this device has seen. */
  cursor: number;
  /** Keys of items not yet confirmed by the server, such as `words:abc`. */
  pending: string[];
}

export interface StorageWrite {
  put?: Partial<Changes>;
  addPending?: readonly string[];
  removePending?: readonly string[];
  cursor?: number;
}

export interface VocabStorage {
  load(): Promise<Snapshot>;
  /** All or nothing. */
  write(write: StorageWrite): Promise<void>;
  destroy(): Promise<void>;
}

export const emptySnapshot = (): Snapshot => ({
  languages: [],
  words: [],
  reviews: [],
  settings: null,
  cursor: 0,
  pending: [],
});

interface Schema extends DBSchema {
  languages: { key: string; value: Language };
  words: { key: string; value: Word };
  reviews: { key: string; value: Review };
  meta: { key: string; value: SettingsRecord | number };
  pending: { key: string; value: string };
}

const STORES = ['languages', 'words', 'reviews', 'meta', 'pending'] as const;
const databaseName = (owner: string) => `vocablearning-${owner}`;

class IndexedDbStorage implements VocabStorage {
  private readonly db: IDBPDatabase<Schema>;
  private readonly name: string;

  constructor(db: IDBPDatabase<Schema>, name: string) {
    this.db = db;
    this.name = name;
  }

  async load(): Promise<Snapshot> {
    const tx = this.db.transaction(STORES);
    const [languages, words, reviews, settings, cursor, pending] = await Promise.all([
      tx.objectStore('languages').getAll(),
      tx.objectStore('words').getAll(),
      tx.objectStore('reviews').getAll(),
      tx.objectStore('meta').get('settings'),
      tx.objectStore('meta').get('cursor'),
      tx.objectStore('pending').getAllKeys(),
    ]);
    return {
      languages,
      words,
      reviews,
      settings: typeof settings === 'object' ? settings : null,
      cursor: typeof cursor === 'number' ? cursor : 0,
      pending,
    };
  }

  async write({ put = {}, addPending = [], removePending = [], cursor }: StorageWrite): Promise<void> {
    const tx = this.db.transaction(STORES, 'readwrite');
    const requests: Promise<unknown>[] = [];
    for (const item of put.languages ?? []) requests.push(tx.objectStore('languages').put(item));
    for (const item of put.words ?? []) requests.push(tx.objectStore('words').put(item));
    for (const item of put.reviews ?? []) requests.push(tx.objectStore('reviews').put(item));
    if (put.settings) requests.push(tx.objectStore('meta').put(put.settings, 'settings'));
    if (cursor !== undefined) requests.push(tx.objectStore('meta').put(cursor, 'cursor'));
    for (const key of removePending) requests.push(tx.objectStore('pending').delete(key));
    for (const key of addPending) requests.push(tx.objectStore('pending').put(key, key));
    await Promise.all([...requests, tx.done]);
  }

  async destroy(): Promise<void> {
    this.db.close();
    await deleteDB(this.name);
  }
}

/** Used when the browser refuses IndexedDB. Data then lasts until the page closes. */
export class MemoryStorage implements VocabStorage {
  private snapshot = emptySnapshot();

  load(): Promise<Snapshot> {
    return Promise.resolve(structuredClone(this.snapshot));
  }

  write({ put = {}, addPending = [], removePending = [], cursor }: StorageWrite): Promise<void> {
    const merge = <T extends { id: string }>(current: T[], incoming: readonly T[] = []) => [
      ...new Map([...current, ...incoming].map((item) => [item.id, item])).values(),
    ];
    const removed = new Set(removePending);
    this.snapshot = {
      languages: merge(this.snapshot.languages, put.languages),
      words: merge(this.snapshot.words, put.words),
      reviews: merge(this.snapshot.reviews, put.reviews),
      settings: put.settings ?? this.snapshot.settings,
      cursor: cursor ?? this.snapshot.cursor,
      pending: [...new Set([...this.snapshot.pending.filter((key) => !removed.has(key)), ...addPending])],
    };
    return Promise.resolve();
  }

  destroy(): Promise<void> {
    this.snapshot = emptySnapshot();
    return Promise.resolve();
  }
}

export async function openStorage(owner: string): Promise<{ storage: VocabStorage; durable: boolean }> {
  const name = databaseName(owner);
  try {
    const db = await openDB<Schema>(name, 1, {
      upgrade(database) {
        database.createObjectStore('languages', { keyPath: 'id' });
        database.createObjectStore('words', { keyPath: 'id' });
        database.createObjectStore('reviews', { keyPath: 'id' });
        database.createObjectStore('meta');
        database.createObjectStore('pending');
      },
      // Lets another tab delete the database when the user signs out there.
      blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
    });
    return { storage: new IndexedDbStorage(db, name), durable: true };
  } catch (error) {
    console.error('IndexedDB is not available, so nothing will be saved on this device', error);
    return { storage: new MemoryStorage(), durable: false };
  }
}
