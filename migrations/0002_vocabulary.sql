-- Every table is keyed by user first. `seq` is the user's change number at the
-- time of writing: clients ask for "everything after seq N" to sync.
-- WITHOUT ROWID keeps a write to one table row plus one index row.

CREATE TABLE sync_state (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE languages (
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE words (
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  language_id TEXT NOT NULL,
  word_a TEXT NOT NULL,
  word_b TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE reviews (
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  word_id TEXT NOT NULL,
  language_id TEXT NOT NULL,
  reviewed_at INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;

CREATE TABLE settings (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  seq INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX languages_by_seq ON languages (user_id, seq);
CREATE INDEX words_by_seq ON words (user_id, seq);
CREATE INDEX reviews_by_seq ON reviews (user_id, seq);
