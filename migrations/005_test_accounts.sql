-- Migration 005: Comptes test AKTIVCO (gestionnaire + validateur_n1)
-- Mot de passe : 12346 (SHA-256)

INSERT OR IGNORE INTO aktivco_utilisateurs (nom, email, mot_de_passe, role, actif, premier_connexion)
VALUES
  ('Test Gestionnaire', 'testgestionnaire@camusat.com', '34d128f5b3dede622e107438fbefabdf0519ebab21ac7b6f2075f974d09ce524', 'gestionnaire', 1, 0),
  ('Test Validateur N1', 'testvalidateur@camusat.com',  '34d128f5b3dede622e107438fbefabdf0519ebab21ac7b6f2075f974d09ce524', 'validateur_n1', 1, 0);
