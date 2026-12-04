-- Migration 006: Comptes test workflow complet AKTIVCO
-- Mot de passe : 12346 (SHA-256)

INSERT OR IGNORE INTO aktivco_utilisateurs (nom, email, mot_de_passe, role, actif, premier_connexion)
VALUES
  ('Lksenyo (Initiateur)', 'lksenyo@camusat.com',         '34d128f5b3dede622e107438fbefabdf0519ebab21ac7b6f2075f974d09ce524', 'initiateur',      1, 0),
  ('Test Validateur Final', 'testvalidatfinal@camusat.com','34d128f5b3dede622e107438fbefabdf0519ebab21ac7b6f2075f974d09ce524', 'validateur_final', 1, 0);
