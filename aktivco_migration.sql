-- ============================================================
-- AKTIVCO — Migration D1 (SQLite)
-- ============================================================

-- Sessions AKTIVCO (séparée de CAMUSAT)
CREATE TABLE IF NOT EXISTS aktivco_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES aktivco_utilisateurs(id),
  expires_at TEXT NOT NULL
);

-- Utilisateurs AKTIVCO
CREATE TABLE IF NOT EXISTS aktivco_utilisateurs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  mot_de_passe TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','initiateur','validateur_n1','validateur_final','gestionnaire')),
  actif INTEGER DEFAULT 1,
  premier_connexion INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Catalogue articles
CREATE TABLE IF NOT EXISTS aktivco_articles (
  id TEXT PRIMARY KEY,          -- ex: A1-PV1-003
  code_escm TEXT,
  libelle TEXT NOT NULL,
  article TEXT,                 -- famille ex: A1
  sous_article TEXT,            -- sous-famille ex: PV1.1
  unite TEXT DEFAULT 'U'
);

-- Lots par article (OG, R, EE, U, S)
CREATE TABLE IF NOT EXISTS aktivco_articles_lots (
  article_id TEXT NOT NULL REFERENCES aktivco_articles(id),
  lot TEXT NOT NULL CHECK(lot IN ('OG','R','EE','U','S')),
  PRIMARY KEY (article_id, lot)
);

-- Typologies de sites
CREATE TABLE IF NOT EXISTS aktivco_typologies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,            -- ex: Good Grid / GE / Solar (12 PV)
  pv_count INTEGER NOT NULL,    -- 12, 18, 24, 42
  cabinet TEXT,                 -- ex: 27KW
  description TEXT
);

-- BOM standard par typologie (pour lot OG / Nouveau Déploiement)
CREATE TABLE IF NOT EXISTS aktivco_typology_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  typology_id INTEGER NOT NULL REFERENCES aktivco_typologies(id),
  article_id TEXT NOT NULL REFERENCES aktivco_articles(id),
  quantite REAL NOT NULL DEFAULT 1,
  unite TEXT
);

-- Demandes de sortie
CREATE TABLE IF NOT EXISTS aktivco_demandes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lot TEXT NOT NULL CHECK(lot IN ('OG','R','EE','U','S')),
  site_nom TEXT NOT NULL,
  projet_code TEXT,
  typology_id INTEGER REFERENCES aktivco_typologies(id),  -- si lot=OG
  statut TEXT NOT NULL DEFAULT 'brouillon'
    CHECK(statut IN ('brouillon','en_attente_n1','en_attente_final','approuve','execute','rejete')),
  initiateur_id INTEGER NOT NULL REFERENCES aktivco_utilisateurs(id),
  validateur_n1_id INTEGER REFERENCES aktivco_utilisateurs(id),
  validateur_final_id INTEGER REFERENCES aktivco_utilisateurs(id),
  gestionnaire_id INTEGER REFERENCES aktivco_utilisateurs(id),
  commentaire_n1 TEXT,
  commentaire_final TEXT,
  commentaire_gestionnaire TEXT,
  date_soumission TEXT,
  date_validation_n1 TEXT,
  date_validation_final TEXT,
  date_execution TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Items de la demande
CREATE TABLE IF NOT EXISTS aktivco_demande_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  demande_id INTEGER NOT NULL REFERENCES aktivco_demandes(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES aktivco_articles(id),
  libelle_override TEXT,  -- si modifié par l'utilisateur
  quantite REAL NOT NULL,
  unite TEXT
);

-- ============================================================
-- Données initiales — Utilisateurs
-- ============================================================
-- Les mots de passe seront définis via l'interface admin
INSERT OR IGNORE INTO aktivco_utilisateurs (nom, email, mot_de_passe, role, premier_connexion) VALUES
  ('Lassina Ksenyo', 'lksenyo@camusat.com', 'CHANGE_ME', 'admin', 1),
  ('A. Batiana', 'abatiana@camusat.com', 'CHANGE_ME', 'initiateur', 1),
  ('Fao Ouedraogo', 'fouedraogo@camusat.com', 'CHANGE_ME', 'validateur_n1', 1),
  ('A. Mangane', 'amangane@camusat.com', 'CHANGE_ME', 'validateur_final', 1),
  ('I. Coulibaly', 'icoulibaly@camusat.com', 'CHANGE_ME', 'gestionnaire', 1);

-- ============================================================
-- Données initiales — Typologies
-- ============================================================
INSERT OR IGNORE INTO aktivco_typologies (id, nom, pv_count, cabinet, description) VALUES
  (1, 'Good Grid / GE / Solar (12 PV)', 12, '27KW', 'Cabinet 27KW — Genset P13.5-6'),
  (2, 'Good Grid / GE / Solar (18 PV)', 18, '27KW', 'Cabinet 27KW — DG Cranking 240F, 24 batteries'),
  (3, 'Hybrid Solar 2 (24 PV)', 24, '27-39KW', 'Cabinet 27 ou 39KW — À compléter'),
  (4, 'Hybrid Solar 3 (42 PV)', 42, '54-57KW', 'Cabinet 54 ou 57KW — Genset P33-3');
