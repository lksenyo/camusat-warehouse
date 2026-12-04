-- Migration 004: Beneficiaire, Superviseurs, per-item LOT (CATEG INVEST)

-- Add beneficiaire fields to aktivco_demandes
ALTER TABLE aktivco_demandes ADD COLUMN beneficiaire_type TEXT;
ALTER TABLE aktivco_demandes ADD COLUMN beneficiaire_id TEXT;
ALTER TABLE aktivco_demandes ADD COLUMN beneficiaire_nom TEXT;

-- Add CATEG INVEST (LOT) per item for gestionnaire assignment
ALTER TABLE aktivco_demande_items ADD COLUMN lot TEXT;

-- Create superviseurs table
CREATE TABLE IF NOT EXISTS aktivco_superviseurs (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nom       TEXT    NOT NULL,
  actif     INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT (datetime('now'))
);
