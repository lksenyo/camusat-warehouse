-- Migration: table aktivco_acces
-- Lie les utilisateurs CAMUSAT à un rôle AKTIVCO
-- Exécuter: npx wrangler d1 execute camusat-stock-db --file=aktivco_acces_migration.sql --remote

CREATE TABLE IF NOT EXISTS aktivco_acces (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id  INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK(role IN ('initiateur','validateur_n1','validateur_final','gestionnaire','admin')),
  actif           INTEGER NOT NULL DEFAULT 1,
  created_at      DATETIME DEFAULT (datetime('now')),
  UNIQUE(utilisateur_id)
);
