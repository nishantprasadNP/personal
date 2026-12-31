-- The complete past-paper bank (2016-2026), beside the imported source set. Nothing existing is changed by it.
-- paper_id is year and paper, such as 2016-P1 (Prelims GS I) or 2016-M2 (Mains GS II).
CREATE TABLE bank_paper (
  id        TEXT PRIMARY KEY,
  year      INTEGER NOT NULL,
  stage     TEXT    NOT NULL CHECK (stage IN ('Prelims','Mains')),
  paper     TEXT    NOT NULL,
  series    TEXT,
  questions INTEGER NOT NULL,
  source    TEXT    NOT NULL -- the original paper on upsc.gov.in
) WITHOUT ROWID;

-- One original page. The scan itself is in KV under its checksum.
CREATE TABLE bank_scan (paper_id TEXT NOT NULL, page INTEGER NOT NULL, asset TEXT NOT NULL, PRIMARY KEY (paper_id, page)) WITHOUT ROWID;

CREATE TABLE bank_question (
  paper_id     TEXT    NOT NULL,
  number       INTEGER NOT NULL,
  status       TEXT    NOT NULL CHECK (status IN ('scored','dropped','provisional','reading')),
  pages_json   TEXT    NOT NULL,
  locator_json TEXT,             -- [column, height on the page], approximate
  PRIMARY KEY (paper_id, number)
) WITHOUT ROWID;

-- Server only. Sent to the browser one question at a time, after an answer.
-- 'verified' needs a final key sheet that was checked letter by letter. 'provisional' is never used for scoring.
CREATE TABLE bank_answer (
  paper_id     TEXT    NOT NULL,
  number       INTEGER NOT NULL,
  state        TEXT    NOT NULL CHECK (state IN ('verified','withdrawn','provisional')),
  mark         TEXT CHECK (mark IN ('A','B','C','D')),
  key_url      TEXT    NOT NULL,
  key_host     TEXT    NOT NULL,
  why          TEXT,
  options_json TEXT,
  refs_json    TEXT,
  PRIMARY KEY (paper_id, number),
  CHECK (state <> 'verified' OR mark IS NOT NULL),
  CHECK (state <> 'withdrawn' OR mark IS NULL)
) WITHOUT ROWID;

-- An existing quiz question that was matched to its exact original. `asset` replaces a clip that was cut off.
CREATE TABLE bank_link (item_id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, number INTEGER NOT NULL, asset TEXT, UNIQUE (paper_id, number)) WITHOUT ROWID;
