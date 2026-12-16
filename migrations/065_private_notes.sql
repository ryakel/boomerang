-- Private notes (BOOM-66). Their own tables, read and written only by
-- server/privateStore.js. Deliberately NOT in app_data: the dev reseed empties
-- app_data, and nothing that rides the whole-blob sync may ever carry these.
CREATE TABLE IF NOT EXISTS private_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private_notes (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL DEFAULT 'grid',
  name TEXT NOT NULL,
  config_json TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private_cards (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  quadrant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  labels_json TEXT NOT NULL DEFAULT '[]',
  order_text TEXT NOT NULL DEFAULT '',
  order_sort REAL,
  position REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_private_cards_note ON private_cards (note_id, quadrant_id);
