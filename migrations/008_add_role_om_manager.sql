CREATE TABLE _bak_sessions AS SELECT * FROM sessions;
CREATE TABLE _bak_demandes_sortie AS SELECT * FROM demandes_sortie;
CREATE TABLE _bak_aktivco_acces AS SELECT * FROM aktivco_acces;

DROP TABLE sessions;
DROP TABLE demandes_sortie;
DROP TABLE aktivco_acces;

CREATE TABLE utilisateurs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  mot_de_passe TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','gestionnaire_stock','chef_projet','om_manager','directeur_operations','fme','regional_manager','backoffice','responsable_visibilite','superviseur_esco','observateur','pm_cm','rollout_manager')),
  actif INTEGER DEFAULT 1,
  premier_connexion INTEGER DEFAULT 0,
  est_demandeur INTEGER DEFAULT 0,
  cree_le DATETIME DEFAULT CURRENT_TIMESTAMP,
  permissions TEXT DEFAULT '[]'
);

INSERT INTO utilisateurs_new (id, nom, email, mot_de_passe, role, actif, premier_connexion, est_demandeur, cree_le, permissions)
SELECT id, nom, email, mot_de_passe, role, actif, premier_connexion, est_demandeur, cree_le, permissions FROM utilisateurs;

DROP TABLE utilisateurs;
ALTER TABLE utilisateurs_new RENAME TO utilisateurs;

UPDATE utilisateurs SET role = 'om_manager' WHERE email = 'eouedraogo@camusat.com';

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  utilisateur_id INTEGER NOT NULL,
  expire_le DATETIME NOT NULL,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id)
);

CREATE TABLE demandes_sortie (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  materiel_id TEXT NOT NULL,
  materiel_nom TEXT NOT NULL,
  quantite INTEGER NOT NULL,
  demandeur_id INTEGER NOT NULL,
  destination TEXT NOT NULL,
  motif TEXT,
  statut TEXT DEFAULT 'en_attente_n1',
  valideur_n1_id INTEGER,
  valide_n1_le DATETIME,
  valideur_n2_id INTEGER,
  valide_n2_le DATETIME,
  cree_le DATETIME DEFAULT CURRENT_TIMESTAMP,
  societe TEXT NOT NULL DEFAULT 'camusat',
  unite TEXT DEFAULT 'unité',
  beneficiaire TEXT DEFAULT '',
  motif_rejet TEXT DEFAULT '',
  destination_type TEXT DEFAULT 'sortie_site',
  base_destination_id TEXT DEFAULT '',
  base_id TEXT DEFAULT '',
  regional_manager TEXT DEFAULT '',
  observations TEXT DEFAULT '',
  bon TEXT DEFAULT '',
  FOREIGN KEY (demandeur_id) REFERENCES utilisateurs(id)
);

CREATE TABLE aktivco_acces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('initiateur','validateur_n1','validateur_final','gestionnaire','admin')),
  actif INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT (datetime('now')),
  UNIQUE(utilisateur_id)
);

INSERT INTO sessions (id, utilisateur_id, expire_le)
SELECT id, utilisateur_id, expire_le FROM _bak_sessions;

INSERT INTO demandes_sortie (id, materiel_id, materiel_nom, quantite, demandeur_id, destination, motif, statut, valideur_n1_id, valide_n1_le, valideur_n2_id, valide_n2_le, cree_le, societe, unite, beneficiaire, motif_rejet, destination_type, base_destination_id, base_id, regional_manager, observations, bon)
SELECT id, materiel_id, materiel_nom, quantite, demandeur_id, destination, motif, statut, valideur_n1_id, valide_n1_le, valideur_n2_id, valide_n2_le, cree_le, societe, unite, beneficiaire, motif_rejet, destination_type, base_destination_id, base_id, regional_manager, observations, bon FROM _bak_demandes_sortie;

INSERT INTO aktivco_acces (id, utilisateur_id, role, actif, created_at)
SELECT id, utilisateur_id, role, actif, created_at FROM _bak_aktivco_acces;

DROP TABLE _bak_sessions;
DROP TABLE _bak_demandes_sortie;
DROP TABLE _bak_aktivco_acces;