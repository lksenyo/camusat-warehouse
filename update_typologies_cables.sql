-- Ajout automatique des câbles et petits matériels standards (qte=0 => à définir par Ismaël) aux typologies existantes
INSERT OR IGNORE INTO aktivco_typology_items (typology_id, article_id, qte)
SELECT t.id, a.id, 0
FROM aktivco_typologies t
CROSS JOIN aktivco_articles a
WHERE a.id IN (
  'A5-IC1-001', -- Cosse de 35/6
  'A5-IC1-002', -- Câble 1x35 mm² Souple Bleu
  'A5-IC1-003', -- Câble 1x35 mm² Souple Rouge
  'A5-IC1-011', -- Connecteur MC4 3-Way
  'A5-IC1-013', -- Câble communication CAT5E
  'A5-IC1-014', -- Connecteur MC4
  'A5-IC1-018', -- Cosse 35/8
  'A5-IC1-020', -- Cosse 95/8
  'A5-IC1-032', -- Embout 1,5 mm²
  'A5-IC1-034', -- Embout 2,5 mm²
  'A5-IC1-035', -- Embout 25 mm²
  'A5-IC1-037', -- Embout 35 mm²
  'A5-IC1-043', -- Câble terre 1x16mm² Jaune/vert
  'A5-IC1-044', -- Câble solaire H1Z2Z2-K 1x10mm²
  'A5-IC1-060', -- Câble solaire 1x4mm²
  'A5-IC1-062', -- Tube gorge 16 mm
  'A5-IC1-063', -- Tube gorge 25 mm
  'A6-T63-004'  -- Collier polyamide 262x9mm
);