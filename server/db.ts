import Database from "better-sqlite3";

export type Db = Database.Database;

/**
 * Local SQLite store. `totals` holds small cumulative counters that survive midnight.
 * `quiz_slot` holds only the current IST day's ten slots; older rows are deleted.
 */
export function openDatabase(file: string): Db {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS totals (
      id          INTEGER PRIMARY KEY CHECK (id = 1),
      shown       INTEGER NOT NULL DEFAULT 0,
      attempted   INTEGER NOT NULL DEFAULT 0,
      scored      INTEGER NOT NULL DEFAULT 0,
      correct     INTEGER NOT NULL DEFAULT 0,
      pool_cursor INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO totals (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS quiz_slot (
      day            TEXT    NOT NULL,
      slot           INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 10),
      item_id        TEXT    NOT NULL,
      item_json      TEXT    NOT NULL,
      revealed_at    TEXT,
      choice         TEXT CHECK (choice IN ('A','B','C','D')),
      verdict        TEXT CHECK (verdict IN ('correct','incorrect','pending','withdrawn')),
      correct_choice TEXT CHECK (correct_choice IN ('A','B','C','D')),
      answered_at    TEXT,
      PRIMARY KEY (day, slot),
      UNIQUE (day, item_id)
    );
  `);
  return db;
}
