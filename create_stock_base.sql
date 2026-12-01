CREATE TABLE IF NOT EXISTS stock_base (
  id            TEXT PRIMARY KEY,
  base_id       TEXT NOT NULL,
  materiel_id   TEXT NOT NULL,
  materiel_nom  TEXT,
  unite         TEXT DEFAULT 'U',
  qte           INTEGER DEFAULT 0,
  updated_at    TEXT,
  UNIQUE(base_id, materiel_id)
);
