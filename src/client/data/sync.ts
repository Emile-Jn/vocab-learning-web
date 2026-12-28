import type { SyncRequest, SyncResponse } from '../../shared/types';
import type { VocabStore } from './store';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'signed-out' | 'error';

/** Thrown by the transport when the server answers with an error status. */
export class SyncHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Sync failed with status ${status}`);
    this.status = status;
  }
}

export type SyncTransport = (request: SyncRequest, options: { leaving: boolean }) => Promise<SyncResponse>;

/** Groups the answers of a few seconds into one upload. */
const CHANGE_DELAY_MS = 4_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
/** Coming back to the page checks for changes from other devices, at most this often. */
const REFRESH_AFTER_MS = 60_000;

/** Exchanges changes with the server in the background. */
export class SyncEngine {
  private readonly store: VocabStore;
  private readonly send: SyncTransport;
  private status: SyncStatus = 'syncing';
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private failures = 0;
  private lastSuccess = 0;
  private stopped = true;

  constructor(store: VocabStore, send: SyncTransport) {
    this.store = store;
    this.send = send;
  }

  getStatus = (): SyncStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start(): void {
    this.stopped = false;
    this.store.onLocalChange = () => {
      if (this.status !== 'signed-out' && this.failures === 0) this.schedule(CHANGE_DELAY_MS);
    };
    window.addEventListener('online', this.handleOnline);
    document.addEventListener('visibilitychange', this.handleVisibility);
    void this.syncNow();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimer();
    this.store.onLocalChange = null;
    window.removeEventListener('online', this.handleOnline);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }

  /** Never rejects; check the status or the pending count for the outcome. */
  syncNow({ leaving = false } = {}): Promise<void> {
    if (this.stopped) return Promise.resolve();
    this.clearTimer();
    this.running ??= this.run(leaving).finally(() => {
      this.running = null;
      // Something may have changed during the last request.
      if (!this.stopped && this.status === 'synced' && this.store.getState().pendingCount) {
        this.schedule(CHANGE_DELAY_MS);
      }
    });
    return this.running;
  }

  private async run(leaving: boolean): Promise<void> {
    this.setStatus('syncing');
    try {
      let hasMore = true;
      while (hasMore && !this.stopped) {
        const upload = this.store.nextUpload();
        const response = await this.send({ cursor: this.store.cursor, changes: upload.changes }, { leaving });
        if (this.stopped) return;
        this.store.applyResponse(upload.changes, response);
        hasMore = upload.hasMore || response.hasMore;
      }
      this.failures = 0;
      this.lastSuccess = Date.now();
      this.setStatus('synced');
    } catch (error) {
      const status = error instanceof SyncHttpError ? error.status : null;
      if (status === 401) {
        this.setStatus('signed-out');
        return;
      }
      if (status !== null) console.error(error);
      this.failures++;
      // Too many requests and server trouble pass by themselves; other statuses point to a bug.
      this.setStatus(status === null || status === 429 || status >= 500 ? 'offline' : 'error');
      this.schedule(Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** (this.failures - 1)));
    }
  }

  private schedule(delay: number): void {
    if (this.stopped || this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.syncNow();
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private setStatus(status: SyncStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  private readonly handleOnline = () => {
    if (this.status !== 'signed-out') void this.syncNow();
  };

  private readonly handleVisibility = () => {
    if (this.status === 'signed-out') return;
    if (document.visibilityState === 'hidden') {
      if (this.store.getState().pendingCount) void this.syncNow({ leaving: true });
    } else if (Date.now() - this.lastSuccess > REFRESH_AFTER_MS) void this.syncNow();
  };
}
