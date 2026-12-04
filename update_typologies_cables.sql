-- S'assurer que la colonne qte existe dans aktivco_typology_items
ALTER TABLE aktivco_typology_items ADD COLUMN qte REAL DEFAULT 0;

-- Insertion des câbles et petits matériels standards
INSERT OR IGNORE INTO aktivco_typology_items (typology_id, article_id, qte)
SELECT t.id, a.id, 0
FROM aktivco_typologies t
CROSS JOIN aktivco_articles a
WHERE a.id IN (
  'A5-IC1-001', 'A5-IC1-002', 'A5-IC1-003', 'A5-IC1-011', 'A5-IC1-013',
  'A5-IC1-014', 'A5-IC1-018', 'A5-IC1-020', 'A5-IC1-032', 'A5-IC1-034',
  'A5-IC1-035', 'A5-IC1-037', 'A5-IC1-043', 'A5-IC1-044', 'A5-IC1-060',
  'A5-IC1-062', 'A5-IC1-063', 'A6-T63-004'
);