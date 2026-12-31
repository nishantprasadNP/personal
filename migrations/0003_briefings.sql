-- Daily current affairs briefings read from the owner's one Google Sheet. Kept for revision: midnight never touches them.
CREATE TABLE briefing (
  date            TEXT PRIMARY KEY, -- India date written in the sheet
  source_date     TEXT,             -- Vision IAS publication date, only when the links agree on one
  body            TEXT NOT NULL,    -- the briefing exactly as checked
  urls_json       TEXT NOT NULL,
  mode            TEXT NOT NULL CHECK (mode IN ('original','independent','unknown')),
  content_hash    TEXT NOT NULL,
  imported_at     TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  source_changed  INTEGER NOT NULL DEFAULT 0, -- the sheet row differs now; the saved version is kept
  talk_status     TEXT NOT NULL DEFAULT 'waiting' CHECK (talk_status IN ('waiting','working','ready','insufficient','unavailable')),
  talk_json       TEXT,
  talk_tries      INTEGER NOT NULL DEFAULT 0,
  talk_claimed_at INTEGER NOT NULL DEFAULT 0
);

-- The last check of the sheet, and the limits on manual refresh. One row.
CREATE TABLE sheet_sync (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  status          TEXT NOT NULL DEFAULT 'PENDING',
  reason          TEXT,
  checked_at      TEXT,
  last_success_at TEXT,
  claimed_at      INTEGER NOT NULL DEFAULT 0,
  refresh_at      INTEGER NOT NULL DEFAULT 0,
  refresh_day     TEXT NOT NULL DEFAULT '',
  refresh_count   INTEGER NOT NULL DEFAULT 0
);
INSERT INTO sheet_sync (id) VALUES (1);

-- What was refused and when. A fixed code only, never the text that caused it.
CREATE TABLE security_event (id INTEGER PRIMARY KEY, at TEXT NOT NULL, code TEXT NOT NULL);
