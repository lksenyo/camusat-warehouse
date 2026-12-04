-- Création ou vérification des tables pour les Superviseurs et Sous-traitants
CREATE TABLE IF NOT EXISTS aktivco_superviseurs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS aktivco_soustitrants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT UNIQUE NOT NULL
);

-- Insertion des Superviseurs (communs CAMUSAT & AKTIVCO)
INSERT OR IGNORE INTO aktivco_superviseurs (nom) VALUES 
  ('MINOUGOU Franck'),
  ('OUEDRAOGO François'),
  ('ZOUNGRANA Cédric'),
  ('SOW Papi'),
  ('SAWADOGO Honoré');

-- Insertion des Sous-traitants (uniquement AKTIVCO)
INSERT OR IGNORE INTO aktivco_soustitrants (nom) VALUES 
  ('DIESP'),
  ('XITECH'),
  ('KIMES'),
  ('ORLAND TELECOM'),
  ('ALIKO');