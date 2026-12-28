import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRequest, SyncResponse } from '../../shared/types';
import { MemoryStorage } from './storage';
import { VocabStore } from './store';
import { SyncEngine, SyncHttpError, type SyncTransport } from './sync';

const reply = (cursor = 1, hasMore = false): SyncResponse => ({
  cursor,
  hasMore,
  changes: { languages: [], words: [], reviews: [], settings: null },
});

let store: VocabStore;
let engine: SyncEngine;
const send = vi.fn<SyncTransport>();
const uploads = () => send.mock.calls.map(([request]: [SyncRequest, unknown]) => request.changes);
/** Lets time pass, and promises settle. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  send.mockReset().mockResolvedValue(reply());
  store = await VocabStore.open(new MemoryStorage());
  engine = new SyncEngine(store, send);
});

afterEach(() => {
  engine.stop();
  vi.useRealTimers();
});

describe('SyncEngine', () => {
  it('syncs at the start, and sends changes together a few seconds later', async () => {
    engine.start();
    await pass(0);
    expect(engine.getStatus()).toBe('synced');
    store.addLanguage('Deutsch');
    store.addLanguage('Italiano');
    await pass(1000);
    expect(send).toHaveBeenCalledTimes(1);
    await pass(5000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(uploads()[1]?.languages).toHaveLength(2);
    expect(store.getState().pendingCount).toBe(0);
  });

  it('asks for more pages until it has everything', async () => {
    send.mockResolvedValueOnce(reply(5, true)).mockResolvedValueOnce(reply(9));
    engine.start();
    await pass(0);
    expect(send.mock.calls.map(([request]) => request.cursor)).toEqual([0, 5]);
    expect(store.cursor).toBe(9);
  });

  it('keeps changes while offline, waits longer after each failure, and recovers', async () => {
    send.mockRejectedValue(new TypeError('Failed to fetch'));
    store.addLanguage('Deutsch');
    engine.start();
    await pass(0);
    expect(engine.getStatus()).toBe('offline');
    await pass(5_000);
    expect(send).toHaveBeenCalledTimes(2);
    await pass(5_000);
    expect(send).toHaveBeenCalledTimes(2);
    await pass(5_000);
    expect(send).toHaveBeenCalledTimes(3);

    send.mockResolvedValue(reply());
    window.dispatchEvent(new Event('online'));
    await pass(0);
    expect(engine.getStatus()).toBe('synced');
    expect(store.getState().pendingCount).toBe(0);
  });

  it('stops when the session has ended, and keeps the changes', async () => {
    send.mockRejectedValue(new SyncHttpError(401));
    engine.start();
    await pass(0);
    store.addLanguage('Deutsch');
    window.dispatchEvent(new Event('online'));
    await pass(3_600_000);
    expect(engine.getStatus()).toBe('signed-out');
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.getState().pendingCount).toBe(1);
  });

  it.each([
    [429, 'error'],
    [500, 'error'],
    [400, 'error'],
  ])('answers status %i with "%s"', async (status, expected) => {
    send.mockRejectedValue(new SyncHttpError(status));
    engine.start();
    await pass(0);
    expect(engine.getStatus()).toBe(expected);
  });

  it('recovers within half a minute of a long outage, without an event from the browser', async () => {
    send.mockRejectedValue(new TypeError('Failed to fetch'));
    engine.start();
    await pass(20 * 60_000);
    send.mockResolvedValue(reply());
    await pass(30_000);
    expect(engine.getStatus()).toBe('synced');
  });

  it('retries soon if the first request after reconnecting comes too early', async () => {
    send.mockRejectedValue(new TypeError('Failed to fetch'));
    engine.start();
    await pass(20 * 60_000);
    window.dispatchEvent(new Event('online'));
    await pass(0);
    send.mockResolvedValue(reply());
    await pass(5_000);
    expect(engine.getStatus()).toBe('synced');
  });

  it('tries again at once if the connection returned during a request that then fails', async () => {
    let fail: (error: Error) => void = () => {};
    send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    engine.start();
    window.dispatchEvent(new Event('online'));
    fail(new TypeError('Failed to fetch'));
    await pass(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(engine.getStatus()).toBe('synced');
  });

  it('keeps longer waits when the server is in trouble', async () => {
    send.mockRejectedValue(new SyncHttpError(500));
    engine.start();
    await pass(20 * 60_000);
    send.mockClear();
    await pass(5 * 60_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not call its own errors "offline"', async () => {
    send.mockResolvedValue({ cursor: 1 } as SyncResponse);
    engine.start();
    await pass(0);
    expect(engine.getStatus()).toBe('error');
    expect(console.error).toHaveBeenCalled();
  });

  it('sends pending changes when the page is hidden', async () => {
    engine.start();
    await pass(0);
    store.addLanguage('Deutsch');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);
    expect(send).toHaveBeenLastCalledWith(expect.anything(), { leaving: true });
  });

  it('ignores an answer that arrives after sign-out', async () => {
    let finish: (response: SyncResponse) => void = () => {};
    send.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    engine.start();
    engine.stop();
    finish(reply(99));
    await pass(0);
    expect(store.cursor).toBe(0);
  });
});
