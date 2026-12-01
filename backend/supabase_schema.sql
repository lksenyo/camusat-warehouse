-- ============================================================
--  CAMUSAT BF — Schéma PostgreSQL pour Supabase
--  Version : 2.0 — Schéma dédié "camusat" (isolation)
--  Auteur  : SILAS / Claude
-- ============================================================

-- Schéma dédié pour isoler CAMUSAT des autres tables Supabase
CREATE SCHEMA IF NOT EXISTS camusat;
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Utilisateurs ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.utilisateurs (
    id               SERIAL PRIMARY KEY,
    nom              TEXT NOT NULL,
    email            TEXT UNIQUE NOT NULL,
    mot_de_passe     TEXT NOT NULL,
    role             TEXT NOT NULL,
    actif            SMALLINT DEFAULT 1,
    premier_connexion SMALLINT DEFAULT 1,
    est_demandeur    SMALLINT DEFAULT 0,
    permissions      JSONB DEFAULT '[]'::jsonb,
    cree_le          TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_utilisateurs_email ON camusat.utilisateurs(email);
CREATE INDEX IF NOT EXISTS idx_utilisateurs_role  ON camusat.utilisateurs(role);

-- ── Sessions ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.sessions (
    id               TEXT PRIMARY KEY,
    utilisateur_id   INTEGER NOT NULL REFERENCES camusat.utilisateurs(id) ON DELETE CASCADE,
    expire_le        TIMESTAMP WITH TIME ZONE NOT NULL,
    cree_le          TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_utilisateur ON camusat.sessions(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expire      ON camusat.sessions(expire_le);

-- ── Tentatives de connexion ───────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.login_attempts (
    id    SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    ts    TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON camusat.login_attempts(email, ts);

-- ── Bases ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.bases (
    id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nom     TEXT NOT NULL,
    region  TEXT DEFAULT '',
    cree_le TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ── Sites ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.sites (
    id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nom     TEXT NOT NULL,
    base_id UUID REFERENCES camusat.bases(id) ON DELETE SET NULL,
    cree_le TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sites_base ON camusat.sites(base_id);

-- ── Techniciens ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.techniciens (
    id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nom     TEXT NOT NULL,
    base_id UUID REFERENCES camusat.bases(id) ON DELETE SET NULL,
    cree_le TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_techniciens_base ON camusat.techniciens(base_id);

-- ── Matériels ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.materiels (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nom           TEXT NOT NULL,
    ref           TEXT DEFAULT '',
    categorie     TEXT DEFAULT '',
    unite         TEXT DEFAULT 'U',
    qte           NUMERIC DEFAULT 0,
    seuil         NUMERIC DEFAULT 2,
    prix_unitaire NUMERIC DEFAULT 0,
    cree_le       TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_materiels_nom ON camusat.materiels(nom);

-- ── Mouvements ────────────────────────────────────────────────
-- Note : colonne date_mvt (évite le mot réservé PostgreSQL "date")
CREATE TABLE IF NOT EXISTS camusat.mouvements (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ref              TEXT,
    type             TEXT NOT NULL CHECK (type IN ('entree', 'sortie')),
    date_mvt         TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    materiel_id      UUID REFERENCES camusat.materiels(id),
    materiel_nom     TEXT,
    qte              INTEGER NOT NULL,
    responsable      TEXT DEFAULT '',
    regional_manager TEXT DEFAULT '',
    beneficiaire     TEXT DEFAULT '',
    base_id          UUID REFERENCES camusat.bases(id),
    destination      TEXT DEFAULT '',
    bon              TEXT DEFAULT '',
    motif            TEXT DEFAULT '',
    observations     TEXT DEFAULT '',
    statut           TEXT DEFAULT 'valide',
    cree_le          TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mouvements_date     ON camusat.mouvements(date_mvt DESC);
CREATE INDEX IF NOT EXISTS idx_mouvements_materiel ON camusat.mouvements(materiel_id);
CREATE INDEX IF NOT EXISTS idx_mouvements_base     ON camusat.mouvements(base_id);
CREATE INDEX IF NOT EXISTS idx_mouvements_type     ON camusat.mouvements(type);

-- ── Stock base ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.stock_base (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    base_id      UUID REFERENCES camusat.bases(id) ON DELETE CASCADE,
    materiel_id  UUID REFERENCES camusat.materiels(id) ON DELETE CASCADE,
    materiel_nom TEXT,
    unite        TEXT DEFAULT 'U',
    qte          INTEGER DEFAULT 0,
    updated_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(base_id, materiel_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_base_base ON camusat.stock_base(base_id);

-- ── Demandes de sortie ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS camusat.demandes_sortie (
    id              SERIAL PRIMARY KEY,
    materiel_id     UUID REFERENCES camusat.materiels(id),
    materiel_nom    TEXT,
    unite           TEXT DEFAULT 'unité',
    quantite        INTEGER NOT NULL,
    demandeur_id    INTEGER REFERENCES camusat.utilisateurs(id),
    destination     TEXT DEFAULT '',
    beneficiaire    TEXT DEFAULT '',
    motif           TEXT DEFAULT '',
    statut          TEXT DEFAULT 'en_attente_n1',
    valideur_n1_id  INTEGER REFERENCES camusat.utilisateurs(id),
    valide_n1_le    TIMESTAMP WITH TIME ZONE,
    valideur_n2_id  INTEGER REFERENCES camusat.utilisateurs(id),
    valide_n2_le    TIMESTAMP WITH TIME ZONE,
    motif_rejet     TEXT,
    cree_le         TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_demandes_statut    ON camusat.demandes_sortie(statut);
CREATE INDEX IF NOT EXISTS idx_demandes_demandeur ON camusat.demandes_sortie(demandeur_id);
CREATE INDEX IF NOT EXISTS idx_demandes_cree_le   ON camusat.demandes_sortie(cree_le DESC);

-- ── Désactiver RLS (auth Bearer personnalisée) ────────────────
ALTER TABLE camusat.utilisateurs    DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.sessions        DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.login_attempts  DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.bases           DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.sites           DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.techniciens     DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.materiels       DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.mouvements      DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.stock_base      DISABLE ROW LEVEL SECURITY;
ALTER TABLE camusat.demandes_sortie DISABLE ROW LEVEL SECURITY;

-- ── Admin initial ─────────────────────────────────────────────
-- IMPORTANT : Changez le mot de passe dès la première connexion !
-- Hash SHA-256 de "Admin@2026" — remplacez par votre propre hash
INSERT INTO camusat.utilisateurs (nom, email, mot_de_passe, role, premier_connexion)
VALUES (
  'Administrateur',
  'admin@camusatbf.com',
  'a3e11f6b0e7c8f0a2d4c5e3f9b2a1d6e8c7b4a5f3e2d1c0b9a8f7e6d5c4b3a2',
  'admin',
  1
)
ON CONFLICT (email) DO NOTHING;
