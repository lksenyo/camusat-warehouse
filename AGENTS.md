# AGENTS.md

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Python 3.11+, FastAPI 0.115, asyncpg 0.30, Supabase PostgreSQL, uvicorn.
- Auth: Bearer token (hex 64 chars) in Authorization header, 8h session expiry, SHA-256 password hashing (hashlib).
- Env vars: DATABASE_URL (postgresql://...), RESEND_API_KEY.
- CORS: ALLOWED_ORIGINS list in main.py must include frontend domain.
- Admin seed password in schema uses placeholder SHA-256; user must change on first login.
- D1 datetime('now') maps to PostgreSQL NOW(). D1 date('now','-Nd') maps to NOW() - INTERVAL 'N days'.

### Key Decisions
- Decision: FastAPI+asyncpg chosen over supabase-py — Reason: full SQL/transaction control, no ORM overhead.
- Decision: asyncpg $1/$2 params (not ?) — Reason: asyncpg placeholder syntax.
- Decision: UUID for materiels/bases/sites/techniciens/mouvements/stock_base IDs; SERIAL for utilisateurs+demandes_sortie — Reason: matches D1 last_row_id.
- Decision: permissions field is JSONB not TEXT — Reason: auto-deserializes in asyncpg.
- Decision: RLS disabled on all tables — Reason: custom Bearer token auth, not Supabase auth.
- Decision: ON CONFLICT DO UPDATE uses EXCLUDED.qte for stock_base upsert.
- Decision: GREATEST(0,...) replaces MAX(0,...) for safe stock decrement.
- Decision: Frontend kept on Cloudflare Pages — Reason: only API_URL constant changes.

<!-- handoff:learnings:end -->
