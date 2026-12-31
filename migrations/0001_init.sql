-- Live quiz state. `totals` keeps small cumulative counters; `quiz_slot` holds only today's ten.
CREATE TABLE totals (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  shown       INTEGER NOT NULL DEFAULT 0,
  attempted   INTEGER NOT NULL DEFAULT 0,
  scored      INTEGER NOT NULL DEFAULT 0,
  correct     INTEGER NOT NULL DEFAULT 0,
  pool_cursor INTEGER NOT NULL DEFAULT 0
);
INSERT INTO totals (id) VALUES (1);

CREATE TABLE app_state (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  active_version TEXT,
  totals_carried TEXT  -- when earlier totals were brought over; this can happen only once
);
INSERT INTO app_state (id) VALUES (1);

CREATE TABLE quiz_slot (
  day            TEXT    NOT NULL,
  slot           INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 10),
  item_id        TEXT    NOT NULL,
  version        TEXT    NOT NULL,
  pos            INTEGER NOT NULL,
  revealed_at    TEXT,
  choice         TEXT CHECK (choice IN ('A','B','C','D')),
  verdict        TEXT CHECK (verdict IN ('correct','incorrect','pending','withdrawn')),
  correct_choice TEXT CHECK (correct_choice IN ('A','B','C','D')),
  answered_at    TEXT,
  PRIMARY KEY (day, slot),
  UNIQUE (day, item_id)
);

-- Imported source sets. A set is used only when app_state points to it.
CREATE TABLE source_version (
  version         TEXT PRIMARY KEY,
  items           INTEGER NOT NULL,
  assets          INTEGER NOT NULL,
  bytes           INTEGER NOT NULL,
  papers_json     TEXT NOT NULL,
  sources_json    TEXT NOT NULL,
  references_json TEXT NOT NULL,
  created_at      TEXT NOT NULL
);

-- Quiz order (pos starts at 0). The key columns are read only by the server.
CREATE TABLE source_item (
  version       TEXT    NOT NULL,
  pos           INTEGER NOT NULL,
  item_id       TEXT    NOT NULL,
  item_json     TEXT    NOT NULL,
  key_state     TEXT    NOT NULL CHECK (key_state IN ('verified','pending','withdrawn')),
  key_choice    TEXT CHECK (key_choice IN ('A','B','C','D')),
  official_json TEXT,
  asset         TEXT    NOT NULL,
  PRIMARY KEY (version, pos),
  UNIQUE (version, item_id),
  CHECK ((key_state = 'verified') = (key_choice IS NOT NULL))
);

-- Scans for reading only: 'ref/<index>' or 'page/<paper id>/<page>'.
CREATE TABLE source_scan (
  version TEXT NOT NULL,
  name    TEXT NOT NULL,
  asset   TEXT NOT NULL,
  PRIMARY KEY (version, name)
);

-- Private manifest of the KV values that belong to a set. Keys contain the checksum, so a value never changes.
CREATE TABLE source_asset (
  version     TEXT    NOT NULL,
  key         TEXT    NOT NULL,
  bytes       INTEGER NOT NULL,
  sha256      TEXT    NOT NULL,
  original    TEXT,             -- set for pieces of an original PDF
  seq         INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  PRIMARY KEY (version, key)
);
