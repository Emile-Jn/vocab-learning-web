-- 1 if the answer was wrong but close. Earlier reviews did not record it, so they count as plain misses.
ALTER TABLE reviews ADD COLUMN close INTEGER NOT NULL DEFAULT 0;
