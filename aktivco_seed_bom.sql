-- ============================================================
-- AKTIVCO — BOM Typologies (Nouveau Déploiement)
-- À ajuster selon les configurations réelles des sites
-- ============================================================

-- ---- Typologie 1 : Good Grid / GE / Solar (12 PV) ----
INSERT OR IGNORE INTO aktivco_typology_items (typology_id, article_id, quantite, unite) VALUES
  (1, 'A1-PV1-003', 12,  'U'),   -- PV Panel 595W
  (1, 'A1-PV2-002', 1,   'LOT'), -- PV Structure 12PVs
  (1, 'A2-P21-004', 1,   'PCS'), -- Cabinet Type 1 (27KW)
  (1, 'A2-P22-011', 3,   'U'),   -- Rectifier 3KW x3
  (1, 'A2-P22-007', 1,   'U'),   -- Modem RUT956
  (1, 'A3-B35-002', 4,   'PCS'), -- Battery Li 48V 100AH x4
  (1, 'A3-BC1-003', 1,   'PCS'), -- Battery Cabinet
  (1, 'A4-G41-001', 1,   'PCS'), -- Genset P13.5-6 600L
  (1, 'A4-G43-003', 1,   'PCS'); -- Fuel Level Sensor

-- ---- Typologie 2 : Good Grid / GE / Solar (18 PV) ----
INSERT OR IGNORE INTO aktivco_typology_items (typology_id, article_id, quantite, unite) VALUES
  (2, 'A1-PV1-003', 18,  'U'),   -- PV Panel 595W
  (2, 'A1-PV2-003', 1,   'LOT'), -- PV Structure 24PVs (plus grand)
  (2, 'A2-P21-004', 1,   'PCS'), -- Cabinet Type 1 (27KW)
  (2, 'A2-P22-015', 3,   'U'),   -- Solar Charger 3KW x3
  (2, 'A2-P22-002', 1,   'PCS'), -- Battery Sub-Monitor
  (2, 'A2-P22-007', 1,   'U'),   -- Modem RUT956
  (2, 'A3-B35-002', 24,  'PCS'), -- Battery Li 48V 100AH x24
  (2, 'A3-BC1-003', 3,   'PCS'), -- Battery Cabinet x3
  (2, 'A4-G43-002', 1,   'PCS'); -- DG Cranking 240F

-- ---- Typologie 3 : Hybrid Solar 2 (24 PV) — à compléter ----
-- (vide pour l'instant, à remplir via admin)

-- ---- Typologie 4 : Hybrid Solar 3 (42 PV) ----
INSERT OR IGNORE INTO aktivco_typology_items (typology_id, article_id, quantite, unite) VALUES
  (4, 'A1-PV1-003', 42,  'U'),   -- PV Panel 595W
  (4, 'A1-PV2-004', 6,   'LOT'), -- PV Structure 6PVs x6 (=36PV)
  (4, 'A1-PV2-001', 1,   'PCS'), -- Extension Kit 6PV (+6PV = 42)
  (4, 'A2-P21-003', 1,   'PCS'), -- Cabinet Type 2 (54KW)
  (4, 'A2-P22-015', 7,   'U'),   -- Solar Charger 3KW x7
  (4, 'A2-P22-002', 1,   'PCS'), -- Battery Sub-Monitor
  (4, 'A2-P22-007', 1,   'U'),   -- Modem RUT956
  (4, 'A3-B35-002', 24,  'PCS'), -- Battery Li 48V 100AH x24
  (4, 'A3-BC1-003', 3,   'PCS'), -- Battery Cabinet x3
  (4, 'A4-G41-002', 1,   'PCS'), -- Genset P33-3 1000L
  (4, 'A4-G43-002', 1,   'PCS'), -- DG Cranking 240F
  (4, 'A4-G43-003', 1,   'PCS'); -- Fuel Level Sensor
