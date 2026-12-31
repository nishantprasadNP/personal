-- Study time and active days: cumulative sums only.
ALTER TABLE totals ADD COLUMN active_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE totals ADD COLUMN study_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_state ADD COLUMN owner_seen_at TEXT; -- first time the real owner got through sign-in

-- Today's timer. One row, replaced at midnight. Only one session can run, so two devices never count twice.
CREATE TABLE study_day (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  day     TEXT    NOT NULL DEFAULT '',
  active  INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  session TEXT,
  beat_at INTEGER
);
INSERT INTO study_day (id) VALUES (1);

-- Mains questions for reading beside a note. `ref_index` points to a reading scan when there is one.
CREATE TABLE source_mains (
  version   TEXT    NOT NULL,
  year      INTEGER NOT NULL,
  paper     TEXT    NOT NULL,
  number    INTEGER NOT NULL,
  subject   TEXT    NOT NULL,
  topic     TEXT    NOT NULL,
  ref_index INTEGER,
  PRIMARY KEY (version, year, paper, number)
);

-- Books the owner supplied. A book is used only when active.
CREATE TABLE book (
  ref     TEXT PRIMARY KEY,
  title   TEXT    NOT NULL,
  edition TEXT    NOT NULL,
  subject TEXT    NOT NULL,
  pages   INTEGER NOT NULL,
  unread  INTEGER NOT NULL,
  active  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE book_page (
  id    INTEGER PRIMARY KEY,
  book  TEXT    NOT NULL,
  page  INTEGER NOT NULL, -- PDF page, from 1
  label TEXT,             -- printed page number
  asset TEXT    NOT NULL,
  UNIQUE (book, page)
);
CREATE VIRTUAL TABLE book_text USING fts5(text, tokenize = 'porter unicode61'); -- rowid = book_page.id

-- Today's notes only.
CREATE TABLE note (
  day        TEXT    NOT NULL,
  topic_key  TEXT    NOT NULL,
  signature  TEXT    NOT NULL, -- source set and books it was made from
  status     TEXT    NOT NULL CHECK (status IN ('working','ready','insufficient','unavailable')),
  body_json  TEXT,
  tries      INTEGER NOT NULL DEFAULT 1,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (day, topic_key)
);

-- The latest news edition only.
CREATE TABLE news (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  published_on TEXT    NOT NULL,
  items_json   TEXT    NOT NULL,
  revision     INTEGER NOT NULL DEFAULT 1,
  status       TEXT    NOT NULL CHECK (status IN ('waiting','working','ready','insufficient','unavailable')),
  brief_json   TEXT,
  tries        INTEGER NOT NULL DEFAULT 0,
  claimed_at   INTEGER NOT NULL DEFAULT 0,
  updated_at   TEXT    NOT NULL
);

-- Workers AI use for the current UTC day, and the last result of each scheduled job. No content.
CREATE TABLE ai_day (day TEXT PRIMARY KEY, calls INTEGER NOT NULL, tokens_in INTEGER NOT NULL, tokens_out INTEGER NOT NULL);
CREATE TABLE job_run (job TEXT PRIMARY KEY, ran_at TEXT NOT NULL, result TEXT NOT NULL);
