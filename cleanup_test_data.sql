-- Nettoyage des données de test
-- Supprime tous les mouvements (entrées et sorties de test)
DELETE FROM mouvements;

-- Remet toutes les quantités en stock à 0
UPDATE materiels SET qte = 0;

-- Vide le stock par base
DELETE FROM stock_base;
