CREATE TABLE IF NOT EXISTS contributions(
 id TEXT PRIMARY KEY, hash TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, month TEXT NOT NULL, region TEXT NOT NULL, note TEXT NOT NULL,
 photo TEXT NOT NULL CHECK(length(photo)<=466668), photo_bytes INTEGER NOT NULL CHECK(photo_bytes BETWEEN 1 AND 350000),
 received TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 display_title TEXT, display_note TEXT, display_month TEXT, display_region TEXT, moderated TEXT
);
CREATE INDEX IF NOT EXISTS contributions_day ON contributions(day);
CREATE INDEX IF NOT EXISTS contributions_status_received ON contributions(status,received);
