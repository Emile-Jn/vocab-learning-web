import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_ITEMS_PER_PUSH } from '../src/shared/limits.ts';
import type { Changes, Review, Word } from '../src/shared/types.ts';
import { syncRequestSchema } from '../src/worker/schema.ts';
import { PULL_PAGE_SIZE, syncUser } from '../src/worker/sync.ts';
import { changes, createUser, language, review, settingsRecord, word } from './helpers.ts';

let user: string;
let counter = 0;

beforeEach(async () => {
  user = await createUser(`user-${counter++}-${crypto.randomUUID()}`);
});

const sync = (partial: Partial<Changes> = {}, cursor = 0, userId = user) =>
  syncUser(env.DB, userId, { cursor, changes: changes(partial) });

describe('syncUser', () => {
  it('returns nothing for a new user', async () => {
    expect(await sync()).toEqual({ cursor: 0, hasMore: false, changes: changes() });
  });

  it('stores every kind of change and returns it unchanged', async () => {
    const sent = changes({
      languages: [language()],
      words: [word()],
      reviews: [review(), review({ id: 'r2', correct: false }), review({ id: 'r3', correct: false, close: true })],
      settings: settingsRecord(1000),
    });
    await sync(sent);
    expect(await sync()).toEqual({ cursor: 1, hasMore: false, changes: sent });
  });

  it('only returns what changed after the cursor', async () => {
    const first = await sync({ words: [word()] });
    const second = await sync({ words: [word({ id: 'w2' })] }, first.cursor);
    expect(second.changes.words.map((w) => w.id)).toEqual(['w2']);
    expect((await sync({}, second.cursor)).changes).toEqual(changes());
  });

  it('is safe to retry: the same upload changes nothing', async () => {
    const upload = { words: [word()], reviews: [review()] };
    await sync(upload);
    await sync(upload);
    const { changes: all } = await sync();
    expect(all.words).toHaveLength(1);
    expect(all.reviews).toHaveLength(1);
  });

  it('never rewrites a review', async () => {
    await sync({ reviews: [review({ correct: true })] });
    await sync({ reviews: [review({ correct: false })] });
    expect((await sync()).changes.reviews).toEqual([review({ correct: true })]);
  });

  it('keeps the newest edit and sends it back to the device that lost', async () => {
    await sync({ words: [word({ wordB: 'newer', updatedAt: 2000 })] });
    const losing = await sync({ words: [word({ wordB: 'older', updatedAt: 1500 })] });
    expect(losing.changes.words[0]?.wordB).toBe('newer');

    await sync({ words: [word({ wordB: 'newest', updatedAt: 3000 })] });
    expect((await sync()).changes.words[0]?.wordB).toBe('newest');
  });

  it('syncs the theme, and accepts settings from before themes existed', async () => {
    const { value } = settingsRecord(1000);
    await sync({ settings: { value: { ...value, theme: 'velvet' }, updatedAt: 1000 } });
    expect((await sync()).changes.settings?.value.theme).toBe('velvet');
    const request = {
      cursor: 0,
      changes: { ...changes(), settings: { value: { ...value, theme: undefined }, updatedAt: 2000 } },
    };
    await syncUser(env.DB, user, v.parse(syncRequestSchema, JSON.parse(JSON.stringify(request))));
    expect((await sync()).changes.settings).toEqual({ value: { ...value, theme: 'obsidian' }, updatedAt: 2000 });
  });

  it('accepts reviews from before close misses were recorded', async () => {
    const request = { cursor: 0, changes: changes({ reviews: [review({ correct: false, close: undefined })] }) };
    await syncUser(env.DB, user, v.parse(syncRequestSchema, JSON.parse(JSON.stringify(request))));
    expect((await sync()).changes.reviews).toEqual([review({ correct: false, close: false })]);
  });

  it('keeps the newest settings', async () => {
    await sync({ settings: settingsRecord(2000, 30) });
    await sync({ settings: settingsRecord(1000, 10) });
    expect((await sync()).changes.settings?.value.listSize).toBe(30);
  });

  it('passes deletions on to other devices', async () => {
    const { cursor } = await sync({ words: [word()] });
    await sync({ words: [word({ deleted: true, updatedAt: 2000 })] });
    expect((await sync({}, cursor)).changes.words[0]?.deleted).toBe(true);
  });

  it('caps times from a device whose clock runs ahead', async () => {
    const now = 10_000;
    await syncUser(env.DB, user, { cursor: 0, changes: changes({ words: [word({ updatedAt: 9e12 })] }) }, now);
    expect((await sync()).changes.words[0]?.updatedAt).toBe(now);
  });

  it("keeps users apart, even when their words share IDs", async () => {
    const other = await createUser(`other-${crypto.randomUUID()}`);
    await sync({ words: [word({ wordB: 'mine' })] });
    await sync({ words: [word({ wordB: 'theirs', updatedAt: 5000 })] }, 0, other);
    expect((await sync()).changes.words).toEqual([word({ wordB: 'mine' })]);
    expect((await sync({}, 0, other)).changes.words[0]?.wordB).toBe('theirs');
  });

  it('delivers every row exactly once across pages', async () => {
    const total = PULL_PAGE_SIZE + MAX_ITEMS_PER_PUSH + 10;
    for (let start = 0; start < total; start += MAX_ITEMS_PER_PUSH) {
      const ids = Array.from({ length: Math.min(MAX_ITEMS_PER_PUSH, total - start) }, (_, i) => start + i);
      const reviews: Review[] = ids.map((i) => review({ id: `r${i}` }));
      const words: Word[] = start === 0 ? [word()] : [];
      await sync({ reviews, words }, 1e9);
    }
    const seen: string[] = [];
    let cursor = 0;
    let pages = 0;
    for (let more = true; more; pages++) {
      const page = await sync({}, cursor);
      seen.push(...page.changes.reviews.map((r) => r.id));
      expect(page.cursor).toBeGreaterThan(cursor);
      cursor = page.cursor;
      more = page.hasMore;
    }
    expect(pages).toBeGreaterThan(1);
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
  });

  it('loses nothing when two devices write at once', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => sync({ reviews: [review({ id: `r${i}` })] })));
    expect((await sync()).changes.reviews).toHaveLength(10);
  });

  it('writes at most 3 rows for one review', async () => {
    await sync({ words: [word()] });
    let written = 0;
    const counting = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: async (statements: D1PreparedStatement[]) => {
        const results = await env.DB.batch(statements);
        written = results.reduce((sum, r) => sum + r.meta.rows_written, 0);
        return results;
      },
    } as unknown as D1Database;
    await syncUser(counting, user, { cursor: 0, changes: changes({ reviews: [review()] }) });
    expect(written).toBeGreaterThan(0);
    expect(written).toBeLessThanOrEqual(3);
  });

  it('deletes all of a user\'s data with the user', async () => {
    await sync({ languages: [language()], words: [word()], reviews: [review()], settings: settingsRecord(1000) });
    await env.DB.prepare('DELETE FROM "user" WHERE id = ?').bind(user).run();
    for (const table of ['sync_state', 'languages', 'words', 'reviews', 'settings']) {
      const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id = ?`).bind(user).first('n');
      expect(row, table).toBe(0);
    }
  });
});
