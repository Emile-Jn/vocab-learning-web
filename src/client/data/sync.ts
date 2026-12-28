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

/** The server couldn't be reached, or something else answered in its place. */
class UnreachableError extends Error {}

export type SyncTransport = (request: SyncRequest, options: { leaving: boolean }) => Promise<SyncResponse>;

/** Groups the answers of a few seconds into one upload. */
const CHANGE_DELAY_MS = 4_000;
const RETRY_MIN_MS = 5_000;
/** A lost connection can return at any moment, and the browser doesn't always tell. */
const OFFLINE_RETRY_MAX_MS = 30_000;
/** A server in trouble gets more rest. */
const SERVER_RETRY_MAX_MS = 5 * 60_000;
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
  /** True if the connection came back during a request that may still fail because of the old one. */
  private retryAtOnce = false;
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
      const retry = this.retryAtOnce && this.failures > 0 && this.status !== 'signed-out';
      this.retryAtOnce = false;
      if (retry) {
        void this.syncNow();
        return;
      }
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
        const response = await this.send(
          { cursor: this.store.cursor, changes: upload.changes },
          { leaving },
        ).catch((error: unknown) => {
          throw error instanceof SyncHttpError ? error : new UnreachableError('No answer', { cause: error });
        });
        if (this.stopped) return;
        this.store.applyResponse(upload.changes, response);
        hasMore = upload.hasMore || response.hasMore;
      }
      this.failures = 0;
      this.lastSuccess = Date.now();
      this.setStatus('synced');
    } catch (error) {
      if (error instanceof SyncHttpError && error.status === 401) {
        this.setStatus('signed-out');
        return;
      }
      const unreachable = error instanceof UnreachableError;
      if (!unreachable) console.error(error);
      this.failures++;
      this.setStatus(unreachable ? 'offline' : 'error');
      const longest = unreachable ? OFFLINE_RETRY_MAX_MS : SERVER_RETRY_MAX_MS;
      this.schedule(Math.min(longest, RETRY_MIN_MS * 2 ** (this.failures - 1)));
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
    if (this.status === 'signed-out') return;
    if (this.running) this.retryAtOnce = true;
    else {
      this.failures = 0; // Start again with short waits: the first request often comes too early.
      void this.syncNow();
    }
  };

  private readonly handleVisibility = () => {
    if (this.status === 'signed-out') return;
    if (document.visibilityState === 'hidden') {
      if (this.store.getState().pendingCount) void this.syncNow({ leaving: true });
    } else if (Date.now() - this.lastSuccess > REFRESH_AFTER_MS) void this.syncNow();
  };
}
