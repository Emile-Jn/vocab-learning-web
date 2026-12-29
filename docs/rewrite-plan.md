# Rewrite plan: TypeScript + React + Hono + D1, with accounts

Written 28 December 2026. Goals, in order: **reliability, zero running cost, performance**.

## 1. Decisions

| Topic | Decision | Why |
|---|---|---|
| Language | TypeScript everywhere (strict) | Client and server share types, so they can't drift apart |
| Frontend | React + Vite | Keeps the existing design and behaviour |
| API | Hono on one Cloudflare Worker | Small and fast; same origin as the frontend, so no CORS |
| Database | Cloudflare D1 (SQLite) | Real transactions; replaces KV, which allows 1,000 writes/day and can lose concurrent updates |
| Login | Better Auth with Google and GitHub | No passwords, so no hashing that would exceed the free plan's 10 ms of CPU |
| Data flow | Local-first: IndexedDB, then background sync | Quizzes are instant and survive outages or exhausted quotas |
| Tests | Vitest: Worker tests in the real Workers runtime with real D1; client tests in jsdom | Tests exercise the actual SQL rather than a mock |

`@cloudflare/vite-plugin` stays on version 1 for now. Version 2 replaces `wrangler.jsonc` with a new configuration format that is still in beta.

Passwords can be added later through Firebase Authentication, which hashes them outside Cloudflare.

## 2. Project layout

One npm project replaces the separate `frontend/` and `backend/` projects.

```
src/shared/     Types, validation limits, FSRS algorithm, stats: used by client, server and scripts
src/worker/     Hono API: auth, sync
src/client/     React app
  data/         Local store, IndexedDB, sync engine, legacy import
  quiz/         Quiz rules as pure functions
  i18n/         Interface text: English, French, German, Italian, Spanish
  views/        Play, Words, Logs, Settings, Stats, sign-in
migrations/     D1 schema
scripts/        FSRS training
test/           Worker integration tests (client tests sit beside their code)
```

## 3. Data model

Every table is keyed by user, and every query filters on the signed-in user's ID taken from the session, never from the request.

| Table | Primary key | Contents |
|---|---|---|
| `user`, `session`, `account`, `verification` | `id` | Managed by Better Auth |
| `languages` | `(user_id, id)` | Name, hidden flag. `id` is the lower-cased name, so the same language added on two devices merges |
| `words` | `(user_id, id)` | Both sides of the pair, deleted flag |
| `reviews` | `(user_id, id)` | Word, time, correct or not, and whether a miss was close. Never edited |
| `settings` | `user_id` | One JSON object |
| `sync_state` | `user_id` | Per-user change counter |

Word IDs are only unique per user, because the bundled German list ships with fixed IDs.

**Scores are not stored.** Retention, difficulty and revision counts are all calculated from `reviews`. The old app stored both and they could disagree.

## 4. Sync

There is one data endpoint: `POST /api/sync`.

1. The client saves a change to IndexedDB and marks it as pending.
2. A few seconds later it sends the pending changes plus its cursor (the last change number it has seen).
3. In a single D1 transaction, the server raises the user's change counter, stores the changes with that number, and reads everything newer than the cursor.
4. The client applies the response and clears the pending marks.

Rules:

- **Retries are safe.** IDs are created on the client and reviews are insert-or-ignore, so sending twice has no effect.
- **Conflicts:** the most recent edit to a word wins. Reviews never conflict.
- **Deletes** are kept as markers, so they reach other devices.
- **Large data** goes in pages: at most 500 of each kind per upload.
- **Failures** keep changes pending, and retry with increasing delays, on reconnect and on focus.

### Cost per review
One review writes 2 rows (table and index) plus 1 for the counter, and reviews are sent in groups. That is about 30,000 or more reviews per day within the free 100,000 row writes. An idle sync reads a handful of rows.

## 5. Accounts

- Google and GitHub buttons. Only providers with credentials configured are shown.
- **Use without an account** stays possible: data is kept on the device. After signing in, the app offers to move it into the account.
- Provider access tokens are discarded, since only the identity is needed.
- Sign out removes the local copy, after warning about unsynced changes.
- Delete account removes everything on the server.
- If the session expires, the app keeps working locally and asks the user to sign in again.
- A development-only login works on localhost without Google or GitHub. It is compiled out of production builds.

## 6. Moving old data

- Data the old app kept in `localStorage` is imported automatically on first start, in the same browser and at the same address.
- A `vocab_backup.json` from the old **Export (Backup)** button can be imported in Settings. This also covers moving from `localhost` to the live site.

## 7. Bugs in the old app to fix

| # | Bug | Fix |
|---|---|---|
| 1 | Quizzes picked words using stale priorities read from the database | Calculate priorities when the quiz starts |
| 2 | The final score was always full marks: hinted words earned a point when repeated | A word scores only if right the first time |
| 3 | A hinted word was logged as wrong **and** then right, though the README says it counts once | One log per word per quiz |
| 4 | Asking for the hint twice on a word logged it twice and added two repeats | The second hint only shows the answer |
| 5 | Leaving during a hint, or reloading after one, gave credit for the hinted word and overcounted progress | Hint state is part of the saved quiz |
| 6 | Reloading after a finished quiz showed "Quiz Completed! 0 out of 20" | Show the language list |
| 7 | Enter was ignored for 2 seconds after every answer | Only key-repeat and empty answers are ignored |
| 8 | Accented letters could be rejected when typed in a different Unicode form | Normalise both sides |
| 9 | "Incorrect gender!" appeared even if the noun was also wrong | Require the rest to match |
| 10 | Languages such as "Français" or "中文" were refused | Allow any letters, plus spaces |
| 11 | The daily streak could break when clocks change | Count calendar days |
| 12 | Same-day repeats used the long-term FSRS formula | Use the short-term formula, as the reference implementation does |
| 13 | Loading German or a large list slowed down with every log | Index reviews by word |
| 14 | A failed request silently switched to local storage and never synced back | Local-first sync |
| 15 | Browser shortcuts such as Cmd+S also triggered quiz shortcuts | Ignore modified keys |
| 16 | A malformed import could crash the app | Validate every entry; skip exact duplicates |
| 17 | 1,498 `node_modules` files were committed | Removed and ignored |

## 8. Improvements included

- Interface in five languages (from the old to-do list).
- Settings follow the account.
- Accent, spacing and apostrophe feedback; gender feedback beyond German.
- Dialogs and toasts instead of browser pop-ups; keyboard and screen-reader support.
- Long lists load in pages. The font is bundled instead of fetched from Google.
- Security headers, including a strict content security policy.

### Choosing words

A quiz takes words in this order:

1. **Due words**: seen before, with an estimated recall below 90%. Those that gain most from a review come first.
2. **New words**, in the places that are left.
3. **Words that are not due yet**, if there is nothing else.

New words are not weighed against due ones: their expected gain is nearly always higher, so known words would not return until the whole list had been seen. There is no daily limit either, because new words soon become due and then hold back others.

## 9. Order of work

**Part A: local (no Cloudflare account needed)**: done

1. Project setup: TypeScript, Vite, lint, tests
2. Shared code: types, FSRS, stats
3. Database schema, API, login
4. Local store, sync, legacy import
5. Interface
6. Automated tests, then a manual pass in a browser

**Part B: Cloudflare (needs your login)**: see [deployment.md](deployment.md)

1. Create the D1 database and apply the schema
2. Create Google and GitHub OAuth apps
3. Set secrets and deploy
4. Check login CPU time against the 10 ms limit, then test sync between two devices

## 10. Known limits

- Free quotas are hard stops until 00:00 UTC. The app keeps working on local data and syncs later.
- The FSRS weights file is shared by all users. Per-user weights would be a later addition.
- The app needs a connection to load the page itself. Full offline start would need a service worker.
