-- ═══════════════════════════════════════════════════════
--  CAMUSAT BF — Migration v3.1 (Security Hardened)
--  À exécuter via : wrangler d1 execute camusat-db --file=migration_v3.1.sql
-- ═══════════════════════════════════════════════════════

-- Table de rate limiting pour le login
-- Stocke les tentatives de connexion échouées
CREATE TABLE IF NOT EXISTS login_attempts (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT    NOT NULL,
  ts    DATETIME DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_email_ts
  ON login_attempts(email, ts);

-- Nettoyage automatique des vieilles tentatives (> 1h)
-- (Ce DELETE peut être exécuté périodiquement ou via un cron Cloudflare)
DELETE FROM login_attempts WHERE ts < datetime('now', '-1 hour');
