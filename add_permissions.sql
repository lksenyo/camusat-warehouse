-- 1. Ajouter la colonne permissions à la table utilisateurs
ALTER TABLE utilisateurs ADD COLUMN permissions TEXT DEFAULT '[]';

-- 2. Donner tous les droits par défaut aux utilisateurs existants (sauf admin qui a déjà tout)
UPDATE utilisateurs
SET permissions = '["sortie","entree","historique","stock_base","materiels"]'
WHERE permissions IS NULL OR permissions = '[]';
