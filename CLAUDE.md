# CLAUDE.md

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Cloudflare Workers+D1 (SQLite) backend (worker.js), Cloudflare Pages frontend (camusat-auth/ is site root)
- API URL: https://camusat-api.mhamed-skhiri.workers.dev
- Auth: Bearer token hex 64 chars in localStorage as camusat_token
- Worker deploy: npx wrangler deploy — must run separately after git push; Pages auto-deploys, Worker does not
- Git index.lock on Windows: Remove-Item .git\index.lock before commits
- Cloudflare Pages serves camusat-auth/ as root — pages at /entree.html not /camusat-auth/entree.html

### Key Decisions
- Decision: Import fiche btn in form-footer not topbar — Reason: topbar was never rendering due to CSS bug, simpler placement avoids renderTopbar complexity
- Decision: Remove premature close-style at entree.html line 39 — Reason: second close-style at line 130 is correct; content between was outside style block causing CSS as body text
- Decision: Fix escaped backticks to real backticks in confirmImport — Reason: artifact of old code inside template literal moved outside, causing SyntaxError
- Decision: Added camusat-warehouse.pages.dev to getCORS() CORS whitelist in worker.js — Reason: pages.dev origin was rejected, causing network error on login
- Decision: Cloudflare Pages serves camusat-auth/ as site root — Reason: entree.html at /entree.html not /camusat-auth/entree.html

<!-- handoff:learnings:end -->
