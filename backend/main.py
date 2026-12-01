"""
CAMUSAT BF — API FastAPI v1.0
Migration : Cloudflare Workers + D1  →  Python FastAPI + Supabase (PostgreSQL)
Auteur : SILAS / Claude
"""

import hashlib
import json
import re
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import asyncpg
import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
import os

load_dotenv()

# ═══════════════════════════════════════════════════════════════
#  Configuration
# ═══════════════════════════════════════════════════════════════
DATABASE_URL   = os.getenv("DATABASE_URL")
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
FROM_EMAIL     = "noreply@camusatbf.com"
APP_URL        = "https://warehouse.camusatbf.com"

ALLOWED_ORIGINS = [
    "https://warehouse.camusatbf.com",
    "http://localhost",
    "http://localhost:3000",
    "http://localhost:5500",
    "http://127.0.0.1",
    "http://127.0.0.1:5500",
]

ROLES = {
    "admin":                  "Administrateur",
    "gestionnaire_stock":     "Gestionnaire de Stock",
    "chef_projet":            "Chef Projet ESCO (S1)",
    "directeur_operations":   "Directeur des Opérations (S2)",
    "fme":                    "FME",
    "regional_manager":       "Régional Manager",
    "backoffice":             "Backoffice",
    "responsable_visibilite": "Responsable Visibilité",
    "superviseur_esco":       "Superviseur ESCO",
    "observateur":            "Observateur",
    "pm_cm":                  "PM/CM Planner",
    "rollout_manager":        "Rollout Manager",
}

PERMS_DEFS = {
    "sortie":     "Sortie de stock",
    "entree":     "Entrée de stock",
    "historique": "Historique des mouvements",
    "stock_base": "Stock Base",
    "materiels":  "Gestion des matériels",
    "demandes":   "Demandes de sortie",
}

DEMANDEURS   = ["fme", "regional_manager", "backoffice", "responsable_visibilite",
                "superviseur_esco", "pm_cm", "rollout_manager"]
VALIDEURS_N1 = ["chef_projet"]
VALIDEURS_N2 = ["directeur_operations"]
EXECUTANTS   = ["gestionnaire_stock"]

SEC_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}

# ═══════════════════════════════════════════════════════════════
#  Pool PostgreSQL (Supabase)
# ═══════════════════════════════════════════════════════════════
pool: asyncpg.Pool = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global pool
    pool = await asyncpg.create_pool(
        DATABASE_URL, min_size=2, max_size=10,
        server_settings={"search_path": "camusat"}
    )
    yield
    await pool.close()

app = FastAPI(lifespan=lifespan, title="CAMUSAT BF API", version="1.0.0", docs_url=None, redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

# ═══════════════════════════════════════════════════════════════
#  Helpers
# ═══════════════════════════════════════════════════════════════
def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def gen_token() -> str:
    return secrets.token_hex(32)

def valid_email(email: str) -> bool:
    return bool(re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$', email))

def to_serializable(obj: Any) -> Any:
    """Convertit les objets asyncpg (datetime, UUID, etc.) en types JSON-sérialisables."""
    if isinstance(obj, dict):
        return {k: to_serializable(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [to_serializable(i) for i in obj]
    elif isinstance(obj, datetime):
        return obj.isoformat()
    elif isinstance(obj, uuid.UUID):
        return str(obj)
    else:
        return obj

def row_to_dict(row) -> dict:
    if row is None:
        return None
    return to_serializable(dict(row))

def rows_to_list(rows) -> list:
    return [row_to_dict(r) for r in rows]

def ok_resp(data: dict, status: int = 200) -> JSONResponse:
    return JSONResponse(content=data, status_code=status, headers=SEC_HEADERS)

def err_resp(msg: str, status: int = 400) -> JSONResponse:
    return JSONResponse(content={"ok": False, "error": msg}, status_code=status, headers=SEC_HEADERS)

def get_token(request: Request) -> Optional[str]:
    auth = request.headers.get("Authorization", "")
    return auth.replace("Bearer ", "").strip() or None

async def get_session(token: str) -> Optional[dict]:
    if not token:
        return None
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """SELECT s.id, s.utilisateur_id,
                      u.id as uid, u.nom, u.email, u.role,
                      u.premier_connexion, u.est_demandeur, u.permissions
               FROM sessions s
               JOIN utilisateurs u ON s.utilisateur_id = u.id
               WHERE s.id = $1 AND s.expire_le > NOW()""",
            token
        )
        return row_to_dict(row)

def has_perm(session: dict, perm: str) -> bool:
    if not session:
        return False
    if session.get("role") == "admin":
        return True
    perms = session.get("permissions") or []
    if isinstance(perms, str):
        perms = json.loads(perms)
    if not perms:
        return True
    return perm in perms or "all" in perms

# ═══════════════════════════════════════════════════════════════
#  Emails (Resend)
# ═══════════════════════════════════════════════════════════════
async def send_email(to: str, subject: str, html: str) -> bool:
    if not RESEND_API_KEY:
        return False
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {RESEND_API_KEY}", "Content-Type": "application/json"},
                json={"from": f"CAMUSAT BF Stock <{FROM_EMAIL}>", "to": to, "subject": subject, "html": html},
            )
            return res.is_success
    except Exception:
        return False

def email_bienvenue(nom, email, mot_de_passe, role):
    return f"""<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:24px;text-align:center;">
      <h1 style="color:white;margin:0;font-size:22px;">CAMUSAT Burkina Faso</h1>
      <p style="color:rgba(255,255,255,.6);font-size:13px;margin:6px 0 0;">Système de gestion de stock — Magasin</p>
    </div>
    <div style="padding:28px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:28px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin:0 0 8px;text-align:center;">Bienvenue, {nom} !</h2>
        <p style="color:#64748b;text-align:center;margin:0 0 24px;">Votre compte a été créé sur la plateforme CAMUSAT BF Stock.</p>
        <div style="background:#E8EFF8;border-radius:8px;padding:16px;margin-bottom:20px;">
          <p style="margin:0 0 10px;font-weight:600;color:#003366;">Vos identifiants :</p>
          <table style="width:100%;">
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;width:40%;">Email</td><td style="font-weight:600;color:#1a202c;font-size:13px;">{email}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Mot de passe</td><td style="font-weight:600;color:#1a202c;font-size:13px;">{mot_de_passe}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Rôle</td><td style="font-weight:600;color:#1a202c;font-size:13px;">{ROLES.get(role, role)}</td></tr>
          </table>
        </div>
        <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:12px;margin-bottom:20px;font-size:12.5px;color:#92400e;">
          ⚠️ <strong>Important :</strong> Changez votre mot de passe lors de votre première connexion.
        </div>
        <div style="text-align:center;">
          <a href="{APP_URL}/login.html" style="background:#003366;color:white;padding:13px 32px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;display:inline-block;">Se connecter →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;">
      <p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p>
    </div>
  </div>"""

def email_nouvelle_demande_s1(demande, demandeur, valideur):
    dem_id = str(demande['id']).zfill(4)
    return f"""<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin-top:0;">Nouvelle demande de matériel</h2>
        <p>Bonjour <strong>{valideur['nom']}</strong>, une nouvelle demande nécessite votre validation (S1).</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-{dem_id}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">{demande.get('materiel_nom','')}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">{demande.get('quantite',0)} {demande.get('unite','unité(s)')}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">{demandeur.get('nom','')} ({ROLES.get(demandeur.get('role',''), demandeur.get('role',''))})</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Destination</td><td style="padding:9px;font-size:13px;">{demande.get('destination','—')}</td></tr>
        </table>
        <div style="text-align:center;margin-top:20px;">
          <a href="{APP_URL}/validation.html?id={demande['id']}&action=valider&niveau=1" style="background:#1a7a45;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;margin-right:10px;">✓ Valider</a>
          <a href="{APP_URL}/validation.html?id={demande['id']}&action=rejeter&niveau=1" style="background:#E31E24;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;">✗ Rejeter</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>"""

def email_nouvelle_demande_s2(demande, demandeur, valideur_n1, valideur_n2):
    dem_id = str(demande['id']).zfill(4)
    return f"""<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin-top:0;">Validation finale requise (S2)</h2>
        <p>Bonjour <strong>{valideur_n2['nom']}</strong>, une demande approuvée par S1 nécessite votre validation finale.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-{dem_id}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">{demande.get('materiel_nom','')}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">{demande.get('quantite',0)} {demande.get('unite','unité(s)')}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Validé S1 par</td><td style="padding:9px;color:#1a7a45;font-weight:700;font-size:13px;">✓ {valideur_n1.get('nom','')}</td></tr>
        </table>
        <div style="text-align:center;margin-top:20px;">
          <a href="{APP_URL}/validation.html?id={demande['id']}&action=valider&niveau=2" style="background:#1a7a45;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;margin-right:10px;">✓ Approuver</a>
          <a href="{APP_URL}/validation.html?id={demande['id']}&action=rejeter&niveau=2" style="background:#E31E24;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;">✗ Rejeter</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>"""

def email_gestionnaire(demande, demandeur, gestionnaire):
    dem_id = str(demande['id']).zfill(4)
    return f"""<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <div style="text-align:center;font-size:48px;margin-bottom:12px;">📦</div>
        <h2 style="color:#003366;margin:0 0 8px;text-align:center;">Demande prête à exécuter</h2>
        <p style="text-align:center;color:#64748b;margin:0 0 20px;">Bonjour <strong>{gestionnaire['nom']}</strong>, une demande a été approuvée et est prête pour la sortie.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-{dem_id}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">{demande.get('materiel_nom','')}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">{demande.get('quantite',0)} {demande.get('unite','unité(s)')}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">{demandeur.get('nom','')}</td></tr>
        </table>
        <div style="text-align:center;">
          <a href="{APP_URL}/sortie.html" style="background:#003366;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;">Accéder au magasin →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>"""

def email_statut_demandeur(demande, demandeur, statut, motif_rejet=None):
    ok = statut in ["valide", "approuve_s1", "approuve_s2"]
    msgs = {
        "approuve_s1": {"titre": "Demande approuvée par S1",              "msg": "Votre demande a été approuvée par le Chef Projet ESCO. Elle est maintenant en attente de validation S2."},
        "approuve_s2": {"titre": "Demande approuvée — En attente sortie", "msg": "Votre demande a été approuvée par le Directeur des Opérations. Le gestionnaire va procéder à la sortie."},
        "valide":      {"titre": "✅ Demande exécutée",                   "msg": "Votre demande a été entièrement validée et le matériel a été sorti du magasin."},
        "rejete":      {"titre": "❌ Demande rejetée",                    "msg": f"Votre demande a été rejetée{f' : \"{motif_rejet}\"' if motif_rejet else '.'}"},
    }
    info = msgs.get(statut, {"titre": "Mise à jour de votre demande", "msg": ""})
    dem_id = str(demande['id']).zfill(4)
    color = "#1a7a45" if ok else "#E31E24"
    return f"""<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:{color};margin-top:0;text-align:center;">{info['titre']}</h2>
        <p style="text-align:center;color:#64748b;">{info['msg']}</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-{dem_id}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">{demande.get('materiel_nom','')}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;font-size:13px;">{demande.get('quantite',0)}</td></tr>
        </table>
        <div style="text-align:center;margin-top:16px;">
          <a href="{APP_URL}/mes-demandes.html" style="background:#003366;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;">Voir mes demandes →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>"""


# ═══════════════════════════════════════════════════════════════
#  Routes API
# ═══════════════════════════════════════════════════════════════

# ── POST /api/login ───────────────────────────────────────────
@app.post("/api/login")
async def login(request: Request):
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    email      = (body.get("email") or "").strip()
    mot_de_passe = body.get("mot_de_passe") or ""
    if not email or not mot_de_passe:
        return err_resp("Email et mot de passe requis.")
    if not valid_email(email):
        return err_resp("Format email invalide.")
    async with pool.acquire() as conn:
        # Rate limiting
        try:
            count = await conn.fetchval(
                "SELECT COUNT(*) FROM login_attempts WHERE email = $1 AND ts > NOW() - INTERVAL '15 minutes'",
                email
            )
            if count >= 10:
                return err_resp("Trop de tentatives échouées. Réessayez dans 15 minutes.", 429)
        except Exception:
            pass
        # Connexion SHA-256
        hashed = hash_password(mot_de_passe)
        user = row_to_dict(await conn.fetchrow(
            "SELECT * FROM utilisateurs WHERE email = $1 AND mot_de_passe = $2 AND actif = 1",
            email, hashed
        ))
        # Fallback texte clair → migration auto
        if not user:
            user = row_to_dict(await conn.fetchrow(
                "SELECT * FROM utilisateurs WHERE email = $1 AND mot_de_passe = $2 AND actif = 1",
                email, mot_de_passe
            ))
            if user:
                await conn.execute(
                    "UPDATE utilisateurs SET mot_de_passe = $1 WHERE id = $2",
                    hashed, user["id"]
                )
        if not user:
            try:
                await conn.execute("INSERT INTO login_attempts (email) VALUES ($1)", email)
            except Exception:
                pass
            return err_resp("Email ou mot de passe incorrect.", 401)
        # Nettoyage tentatives
        try:
            await conn.execute(
                "DELETE FROM login_attempts WHERE email = $1 OR ts < NOW() - INTERVAL '1 hour'",
                email
            )
        except Exception:
            pass
        # Création session
        token   = gen_token()
        expires = datetime.now(timezone.utc) + timedelta(hours=8)
        stmts = [
            (
                "INSERT INTO sessions (id, utilisateur_id, expire_le) VALUES ($1, $2, $3)",
                token, user["id"], expires
            )
        ]
        import random
        if random.random() < 0.05:
            stmts.append(("DELETE FROM sessions WHERE expire_le < NOW()",))
        for stmt in stmts:
            await conn.execute(stmt[0], *stmt[1:])
        perms = user.get("permissions") or []
        if isinstance(perms, str):
            perms = json.loads(perms)
        return ok_resp({
            "ok": True,
            "token": token,
            "premier_connexion": user["premier_connexion"] == 1,
            "user": {
                "id": user["id"],
                "nom": user["nom"],
                "email": user["email"],
                "role": user["role"],
                "est_demandeur": user.get("est_demandeur") or 0,
                "permissions": perms,
            }
        })

# ── GET /api/me ───────────────────────────────────────────────
@app.get("/api/me")
async def get_me(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    perms = session.get("permissions") or []
    if isinstance(perms, str):
        perms = json.loads(perms)
    return ok_resp({"ok": True, "user": {
        "id": session["uid"], "nom": session["nom"],
        "email": session["email"], "role": session["role"],
        "permissions": perms,
    }})

# ── POST /api/logout ──────────────────────────────────────────
@app.post("/api/logout")
async def logout(request: Request):
    token = get_token(request)
    if token:
        async with pool.acquire() as conn:
            await conn.execute("DELETE FROM sessions WHERE id = $1", token)
    return ok_resp({"ok": True})

# ── PUT /api/me/password ──────────────────────────────────────
@app.put("/api/me/password")
async def change_password(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    ancien  = body.get("ancien_mot_de_passe") or ""
    nouveau = body.get("nouveau_mot_de_passe") or ""
    if not ancien or not nouveau:
        return err_resp("Champs manquants.")
    if len(nouveau) < 6:
        return err_resp("Le mot de passe doit contenir au moins 6 caractères.")
    hashed_old = hash_password(ancien)
    hashed_new = hash_password(nouveau)
    async with pool.acquire() as conn:
        user = await conn.fetchrow(
            "SELECT * FROM utilisateurs WHERE id = $1 AND mot_de_passe = $2",
            session["uid"], hashed_old
        )
        if not user:
            user = await conn.fetchrow(
                "SELECT * FROM utilisateurs WHERE id = $1 AND mot_de_passe = $2",
                session["uid"], ancien
            )
        if not user:
            return err_resp("Mot de passe actuel incorrect.", 403)
        current_token = get_token(request)
        async with conn.transaction():
            await conn.execute(
                "UPDATE utilisateurs SET mot_de_passe = $1, premier_connexion = 0 WHERE id = $2",
                hashed_new, session["uid"]
            )
            await conn.execute(
                "DELETE FROM sessions WHERE utilisateur_id = $1 AND id != $2",
                session["uid"], current_token
            )
    return ok_resp({"ok": True, "message": "Mot de passe mis à jour. Autres sessions révoquées."})

# ── GET /api/utilisateurs ─────────────────────────────────────
@app.get("/api/utilisateurs")
async def list_utilisateurs(request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT id, nom, email, role, actif, cree_le, permissions FROM utilisateurs ORDER BY nom"
        )
    return ok_resp({"ok": True, "utilisateurs": rows_to_list(rows)})

# ── POST /api/utilisateurs ────────────────────────────────────
@app.post("/api/utilisateurs")
async def create_utilisateur(request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    nom         = body.get("nom", "").strip()
    email       = body.get("email", "").strip()
    mot_de_passe = body.get("mot_de_passe", "")
    role        = body.get("role", "")
    permissions = body.get("permissions") or ["sortie", "entree", "historique", "stock_base", "materiels", "demandes"]
    if not nom or not email or not mot_de_passe or not role:
        return err_resp("Tous les champs sont requis.")
    if not valid_email(email):
        return err_resp("Format email invalide.")
    if len(mot_de_passe) < 6:
        return err_resp("Le mot de passe doit contenir au moins 6 caractères.")
    # Envoi email bienvenue (non bloquant)
    await send_email(
        email,
        "🎉 Bienvenue sur CAMUSAT BF — Stock Magasin",
        email_bienvenue(nom, email, mot_de_passe, role)
    )
    hashed = hash_password(mot_de_passe)
    async with pool.acquire() as conn:
        try:
            await conn.execute(
                "INSERT INTO utilisateurs (nom, email, mot_de_passe, role, premier_connexion, permissions) VALUES ($1, $2, $3, $4, 1, $5)",
                nom, email, hashed, role, json.dumps(permissions)
            )
        except asyncpg.UniqueViolationError:
            return err_resp("Email déjà utilisé.")
    return ok_resp({"ok": True, "message": "Utilisateur créé. Email de bienvenue envoyé."})

# ── PUT /api/utilisateurs/{id} ────────────────────────────────
@app.put("/api/utilisateurs/{user_id}")
async def update_utilisateur(user_id: int, request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    nom    = body.get("nom")
    email  = body.get("email")
    role   = body.get("role")
    actif  = body.get("actif", 1)
    mot_de_passe = body.get("mot_de_passe")
    async with pool.acquire() as conn:
        if mot_de_passe:
            if len(mot_de_passe) < 6:
                return err_resp("Le mot de passe doit contenir au moins 6 caractères.")
            hashed = hash_password(mot_de_passe)
            await conn.execute(
                "UPDATE utilisateurs SET nom=$1, email=$2, role=$3, actif=$4, mot_de_passe=$5, premier_connexion=0 WHERE id=$6",
                nom, email, role, actif, hashed, user_id
            )
        else:
            await conn.execute(
                "UPDATE utilisateurs SET nom=$1, email=$2, role=$3, actif=$4 WHERE id=$5",
                nom, email, role, actif, user_id
            )
    return ok_resp({"ok": True, "message": "Utilisateur mis à jour."})

# ── PUT /api/utilisateurs/{id}/permissions ────────────────────
@app.put("/api/utilisateurs/{user_id}/permissions")
async def update_permissions(user_id: int, request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    permissions = body.get("permissions") or []
    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE utilisateurs SET permissions = $1 WHERE id = $2",
            json.dumps(permissions), user_id
        )
    return ok_resp({"ok": True, "message": "Droits mis à jour."})

# ── DELETE /api/utilisateurs/{id} ────────────────────────────
@app.delete("/api/utilisateurs/{user_id}")
async def delete_utilisateur(user_id: int, request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("UPDATE utilisateurs SET actif=0 WHERE id=$1", user_id)
            await conn.execute("DELETE FROM sessions WHERE utilisateur_id=$1", user_id)
    return ok_resp({"ok": True, "message": "Utilisateur désactivé et sessions révoquées."})

# ── GET /api/permissions-defs ─────────────────────────────────
@app.get("/api/permissions-defs")
async def permissions_defs():
    return ok_resp({"ok": True, "permissions": PERMS_DEFS})

# ── GET /api/stats ────────────────────────────────────────────
@app.get("/api/stats")
async def stats(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    async with pool.acquire() as conn:
        tot_mat   = await conn.fetchval("SELECT COUNT(*) FROM materiels")
        low_stock = await conn.fetchval("SELECT COUNT(*) FROM materiels WHERE qte <= seuil")
        stock_val = await conn.fetchval("SELECT COALESCE(SUM(qte), 0) FROM materiels")
        mv_month  = await conn.fetchval("SELECT COUNT(*) FROM mouvements WHERE date_mvt >= NOW() - INTERVAL '30 days'")
        sorties30 = await conn.fetchval("SELECT COUNT(*) FROM mouvements WHERE type='sortie' AND date_mvt >= NOW() - INTERVAL '30 days'")
        entrees30 = await conn.fetchval("SELECT COUNT(*) FROM mouvements WHERE type='entree' AND date_mvt >= NOW() - INTERVAL '30 days'")
        pending   = await conn.fetchval("SELECT COUNT(*) FROM demandes_sortie WHERE statut IN ('en_attente_n1','en_attente_n2')")
        mv7d_rows = await conn.fetch("""
            SELECT DATE(date_mvt) as jour, type, COUNT(*) as cnt, SUM(qte) as total_qte
            FROM mouvements WHERE date_mvt >= NOW() - INTERVAL '7 days'
            GROUP BY DATE(date_mvt), type ORDER BY DATE(date_mvt)
        """)
        top5_rows = await conn.fetch("""
            SELECT materiel_nom, SUM(qte) as total
            FROM mouvements WHERE type='sortie' AND date_mvt >= NOW() - INTERVAL '30 days'
            GROUP BY materiel_nom ORDER BY total DESC LIMIT 5
        """)
    mv7d = [{"jour": str(r["jour"]), "type": r["type"], "cnt": r["cnt"], "total_qte": r["total_qte"]} for r in mv7d_rows]
    top5 = [{"materiel_nom": r["materiel_nom"], "total": r["total"]} for r in top5_rows]
    return ok_resp({
        "ok": True,
        "stats": {
            "total_materiels": tot_mat,
            "alertes_stock": low_stock,
            "valeur_stock": float(stock_val) if stock_val else 0,
            "mouvements_mois": mv_month,
            "sorties_30j": sorties30,
            "entrees_30j": entrees30,
            "demandes_pending": pending,
        },
        "mv7d": mv7d,
        "top5": top5,
    })

# ── POST /api/send-welcome-emails ─────────────────────────────
@app.post("/api/send-welcome-emails")
async def send_welcome_emails(request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    users = body.get("users") or []
    results = []
    for u in users:
        sent = await send_email(
            u["email"],
            "🎉 Bienvenue sur CAMUSAT BF — Stock Magasin",
            email_bienvenue(u.get("nom", ""), u.get("email", ""), u.get("mot_de_passe", ""), u.get("role", ""))
        )
        results.append({"email": u["email"], "sent": sent})
    return ok_resp({"ok": True, "results": results})

# ── GET /api/bases ────────────────────────────────────────────
@app.get("/api/bases")
async def list_bases(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT * FROM bases ORDER BY nom")
    return ok_resp({"ok": True, "bases": rows_to_list(rows)})

# ── GET /api/sites ────────────────────────────────────────────
@app.get("/api/sites")
async def list_sites(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    base_id = request.query_params.get("base")
    async with pool.acquire() as conn:
        if base_id:
            rows = await conn.fetch(
                "SELECT s.*, b.nom as base_nom FROM sites s LEFT JOIN bases b ON s.base_id = b.id WHERE s.base_id = $1 ORDER BY s.nom",
                uuid.UUID(base_id)
            )
        else:
            rows = await conn.fetch(
                "SELECT s.*, b.nom as base_nom FROM sites s LEFT JOIN bases b ON s.base_id = b.id ORDER BY s.nom"
            )
    return ok_resp({"ok": True, "sites": rows_to_list(rows)})

# ── GET /api/techniciens ──────────────────────────────────────
@app.get("/api/techniciens")
async def list_techniciens(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    base_id = request.query_params.get("base")
    async with pool.acquire() as conn:
        if base_id:
            rows = await conn.fetch(
                "SELECT * FROM techniciens WHERE base_id = $1 ORDER BY nom",
                uuid.UUID(base_id)
            )
        else:
            rows = await conn.fetch("SELECT * FROM techniciens ORDER BY nom")
    return ok_resp({"ok": True, "techniciens": rows_to_list(rows)})

# ── GET /api/materiels ────────────────────────────────────────
@app.get("/api/materiels")
async def list_materiels(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT * FROM materiels ORDER BY nom")
    return ok_resp({"ok": True, "materiels": rows_to_list(rows)})

# ── POST /api/materiels ───────────────────────────────────────
@app.post("/api/materiels")
async def create_materiel(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    if not has_perm(session, "materiels"):
        return err_resp("Droits insuffisants.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    nom           = body.get("nom", "").strip()
    if not nom:
        return err_resp("Nom requis.")
    ref           = body.get("ref") or ""
    categorie     = body.get("categorie") or ""
    unite         = body.get("unite") or "U"
    qte           = float(body.get("qte") or 0)
    seuil         = float(body.get("seuil") or 2)
    prix_unitaire = float(body.get("prix_unitaire") or 0)
    new_id = uuid.uuid4()
    async with pool.acquire() as conn:
        await conn.execute(
            "INSERT INTO materiels (id, nom, ref, categorie, unite, qte, seuil, prix_unitaire) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            new_id, nom, ref, categorie, unite, qte, seuil, prix_unitaire
        )
    return ok_resp({"ok": True, "id": str(new_id), "message": "Matériel créé."})

# ── PUT /api/materiels/{id} ───────────────────────────────────
@app.put("/api/materiels/{mat_id}")
async def update_materiel(mat_id: str, request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    if not has_perm(session, "materiels"):
        return err_resp("Droits insuffisants.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    nom           = body.get("nom") or ""
    ref           = body.get("ref") or ""
    categorie     = body.get("categorie") or ""
    unite         = body.get("unite") or "U"
    qte           = float(body.get("qte") or 0)
    seuil         = float(body.get("seuil") or 2)
    prix_unitaire = float(body.get("prix_unitaire") or 0)
    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE materiels SET nom=$1, ref=$2, categorie=$3, unite=$4, qte=$5, seuil=$6, prix_unitaire=$7 WHERE id=$8",
            nom, ref, categorie, unite, qte, seuil, prix_unitaire, uuid.UUID(mat_id)
        )
    return ok_resp({"ok": True, "message": "Matériel mis à jour."})

# ── DELETE /api/materiels/{id} ────────────────────────────────
@app.delete("/api/materiels/{mat_id}")
async def delete_materiel(mat_id: str, request: Request):
    session = await get_session(get_token(request))
    if not session or session.get("role") != "admin":
        return err_resp("Accès refusé.", 403)
    async with pool.acquire() as conn:
        await conn.execute("DELETE FROM materiels WHERE id=$1", uuid.UUID(mat_id))
    return ok_resp({"ok": True, "message": "Matériel supprimé."})

# ── GET /api/mouvements ───────────────────────────────────────
@app.get("/api/mouvements")
async def list_mouvements(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    qp     = request.query_params
    type_  = qp.get("type")
    limit  = min(500, max(1, int(qp.get("limit") or 100)))
    mat_id = qp.get("materiel")
    base_id= qp.get("base")
    clauses = ["1=1"]
    params  = []
    idx = 1
    if type_:
        clauses.append(f"m.type = ${idx}"); params.append(type_); idx += 1
    if mat_id:
        clauses.append(f"m.materiel_id = ${idx}"); params.append(uuid.UUID(mat_id)); idx += 1
    if base_id:
        clauses.append(f"m.base_id = ${idx}"); params.append(uuid.UUID(base_id)); idx += 1
    where = " AND ".join(clauses)
    sql = f"SELECT m.*, b.nom as base_nom FROM mouvements m LEFT JOIN bases b ON m.base_id = b.id WHERE {where} ORDER BY m.date_mvt DESC LIMIT {limit}"
    async with pool.acquire() as conn:
        rows = await conn.fetch(sql, *params)
    return ok_resp({"ok": True, "mouvements": rows_to_list(rows)})

# ── POST /api/mouvements ──────────────────────────────────────
@app.post("/api/mouvements")
async def create_mouvement(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    type_         = body.get("type") or ""
    materiel_id   = body.get("materiel_id")
    materiel_nom  = body.get("materiel_nom") or ""
    qte           = body.get("qte")
    responsable   = body.get("responsable") or session.get("nom", "")
    beneficiaire  = body.get("beneficiaire") or ""
    destination   = body.get("destination") or ""
    bon           = body.get("bon") or ""
    motif         = body.get("motif") or ""
    observations  = body.get("observations") or ""
    date_         = body.get("date")
    base_id       = body.get("base_id") or None
    regional_manager = body.get("regional_manager") or ""

    if not has_perm(session, type_):
        return err_resp(f"Vous n'avez pas le droit d'enregistrer des {type_}s.", 403)

    try:
        qte_num = int(qte)
    except (TypeError, ValueError):
        return err_resp("Quantité invalide (doit être un entier entre 1 et 100 000).")
    if not materiel_id or not type_:
        return err_resp("Champs obligatoires manquants.")
    if qte_num <= 0 or qte_num > 100000:
        return err_resp("Quantité invalide (doit être un entier entre 1 et 100 000).")

    try:
        mat_uuid = uuid.UUID(materiel_id)
    except ValueError:
        return err_resp("ID matériel invalide.")

    async with pool.acquire() as conn:
        mat = row_to_dict(await conn.fetchrow("SELECT * FROM materiels WHERE id=$1", mat_uuid))
        if not mat:
            return err_resp("Matériel introuvable.")
        if type_ == "sortie" and float(mat.get("qte") or 0) < qte_num:
            return err_resp(f"Stock insuffisant : {int(mat.get('qte', 0))} disponibles.")

        new_id  = uuid.uuid4()
        ref_val = bon or f"{'BS' if type_ == 'sortie' else 'BE'}-{secrets.token_hex(4).upper()}"
        if date_:
            try:
                mv_date = datetime.fromisoformat(date_.replace("Z", "+00:00"))
            except Exception:
                mv_date = datetime.now(timezone.utc)
        else:
            mv_date = datetime.now(timezone.utc)
        new_qte = float(mat["qte"]) - qte_num if type_ == "sortie" else float(mat["qte"]) + qte_num
        base_uuid = uuid.UUID(base_id) if base_id else None

        async with conn.transaction():
            await conn.execute("UPDATE materiels SET qte=$1 WHERE id=$2", new_qte, mat_uuid)

            if type_ == "sortie" and base_uuid:
                sb_id = uuid.uuid4()
                await conn.execute("""
                    INSERT INTO stock_base (id, base_id, materiel_id, materiel_nom, unite, qte, updated_at)
                    VALUES ($1, $2, $3, $4, $5, $6, NOW())
                    ON CONFLICT(base_id, materiel_id) DO UPDATE SET
                      qte = stock_base.qte + EXCLUDED.qte, updated_at = NOW()
                """, sb_id, base_uuid, mat_uuid, materiel_nom or mat["nom"], mat.get("unite") or "U", qte_num)

            if type_ == "entree" and base_uuid:
                await conn.execute("""
                    UPDATE stock_base SET qte = GREATEST(0, qte - $1), updated_at = NOW()
                    WHERE base_id = $2 AND materiel_id = $3
                """, qte_num, base_uuid, mat_uuid)

            await conn.execute("""
                INSERT INTO mouvements
                  (id, ref, type, date_mvt, materiel_id, materiel_nom, qte, responsable, regional_manager,
                   beneficiaire, base_id, destination, bon, motif, observations, statut)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
            """, new_id, ref_val, type_, mv_date, mat_uuid, materiel_nom or mat["nom"], qte_num,
                responsable, regional_manager, beneficiaire,
                base_uuid, destination, bon or ref_val, motif, observations, "valide")

    return ok_resp({"ok": True, "ref": ref_val, "id": str(new_id), "new_qte": new_qte, "qte": qte_num})

# ── GET /api/stock-base ───────────────────────────────────────
@app.get("/api/stock-base")
async def list_stock_base(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    base_filter = request.query_params.get("base")
    async with pool.acquire() as conn:
        if base_filter:
            rows = await conn.fetch(
                "SELECT sb.*, b.nom as base_nom FROM stock_base sb LEFT JOIN bases b ON sb.base_id = b.id WHERE sb.base_id = $1 ORDER BY b.nom, sb.materiel_nom",
                uuid.UUID(base_filter)
            )
        else:
            rows = await conn.fetch(
                "SELECT sb.*, b.nom as base_nom FROM stock_base sb LEFT JOIN bases b ON sb.base_id = b.id ORDER BY b.nom, sb.materiel_nom"
            )
    return ok_resp({"ok": True, "stock": rows_to_list(rows)})

# ── POST /api/demandes ────────────────────────────────────────
@app.post("/api/demandes")
async def create_demande(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    peut_demander = (
        session.get("role") in DEMANDEURS or
        session.get("est_demandeur") == 1 or
        has_perm(session, "demandes")
    )
    if not peut_demander:
        return err_resp("Vous n'avez pas le droit de créer des demandes.", 403)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    materiel_id  = body.get("materiel_id")
    materiel_nom = body.get("materiel_nom") or ""
    unite        = body.get("unite") or "unité"
    quantite     = body.get("quantite")
    destination  = body.get("destination") or ""
    beneficiaire = body.get("beneficiaire") or ""
    motif        = body.get("motif") or ""
    if not materiel_id or not materiel_nom or not quantite or not destination:
        return err_resp("Champs manquants.")
    async with pool.acquire() as conn:
        demande_id = await conn.fetchval(
            "INSERT INTO demandes_sortie (materiel_id, materiel_nom, unite, quantite, demandeur_id, destination, beneficiaire, motif) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
            uuid.UUID(materiel_id), materiel_nom, unite, int(quantite),
            session["uid"], destination, beneficiaire, motif
        )
        s1 = row_to_dict(await conn.fetchrow(
            "SELECT * FROM utilisateurs WHERE role='chef_projet' AND actif=1 LIMIT 1"
        ))
    demande = {"id": demande_id, "materiel_nom": materiel_nom, "unite": unite,
               "quantite": quantite, "destination": destination, "beneficiaire": beneficiaire, "motif": motif}
    if s1:
        await send_email(
            s1["email"],
            f"[Action requise] Demande #DEM-{str(demande_id).zfill(4)} — {materiel_nom}",
            email_nouvelle_demande_s1(demande, {"nom": session["nom"], "role": session["role"]}, s1)
        )
    return ok_resp({"ok": True, "id": demande_id, "message": "Demande créée. Notification envoyée au Chef Projet."})

# ── GET /api/demandes ─────────────────────────────────────────
@app.get("/api/demandes")
async def list_demandes(request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    est_demandeur = session.get("role") in DEMANDEURS or session.get("est_demandeur") == 1
    sql = """SELECT d.*, u.nom as demandeur_nom, u.email as demandeur_email, u.role as demandeur_role,
              v1.nom as valideur_n1_nom, v2.nom as valideur_n2_nom
              FROM demandes_sortie d
              JOIN utilisateurs u ON d.demandeur_id = u.id
              LEFT JOIN utilisateurs v1 ON d.valideur_n1_id = v1.id
              LEFT JOIN utilisateurs v2 ON d.valideur_n2_id = v2.id"""
    async with pool.acquire() as conn:
        if est_demandeur and session.get("role") != "admin":
            rows = await conn.fetch(sql + " WHERE d.demandeur_id = $1 ORDER BY d.cree_le DESC", session["uid"])
        else:
            rows = await conn.fetch(sql + " ORDER BY d.cree_le DESC")
    return ok_resp({"ok": True, "demandes": rows_to_list(rows)})

# ── POST /api/demandes/{id}/valider ───────────────────────────
@app.post("/api/demandes/{demande_id}/valider")
async def valider_demande(demande_id: int, request: Request):
    session = await get_session(get_token(request))
    if not session:
        return err_resp("Non authentifié.", 401)
    try:
        body = await request.json()
    except Exception:
        return err_resp("Corps JSON invalide.")
    action      = body.get("action") or ""
    motif_rejet = body.get("motif_rejet") or ""

    async with pool.acquire() as conn:
        demande = row_to_dict(await conn.fetchrow("SELECT * FROM demandes_sortie WHERE id=$1", demande_id))
        if not demande:
            return err_resp("Demande introuvable.", 404)
        demandeur = row_to_dict(await conn.fetchrow("SELECT * FROM utilisateurs WHERE id=$1", demande["demandeur_id"]))

        role = session.get("role")

        # S1 — Chef projet
        if role in VALIDEURS_N1 and demande["statut"] == "en_attente_n1":
            if action == "rejeter":
                await conn.execute(
                    "UPDATE demandes_sortie SET statut='rejete', valideur_n1_id=$1, valide_n1_le=NOW(), motif_rejet=$2 WHERE id=$3",
                    session["uid"], motif_rejet, demande_id
                )
                await send_email(demandeur["email"], f"❌ Demande rejetée — {demande['materiel_nom']}",
                                 email_statut_demandeur(demande, demandeur, "rejete", motif_rejet))
                return ok_resp({"ok": True, "message": "Demande rejetée."})
            await conn.execute(
                "UPDATE demandes_sortie SET statut='en_attente_n2', valideur_n1_id=$1, valide_n1_le=NOW() WHERE id=$2",
                session["uid"], demande_id
            )
            s2 = row_to_dict(await conn.fetchrow("SELECT * FROM utilisateurs WHERE role='directeur_operations' AND actif=1 LIMIT 1"))
            if s2:
                await send_email(s2["email"],
                                 f"[Validation S2] Demande #DEM-{str(demande['id']).zfill(4)} — {demande['materiel_nom']}",
                                 email_nouvelle_demande_s2(demande, demandeur, {"nom": session["nom"]}, s2))
            await send_email(demandeur["email"], f"✓ Demande approuvée S1 — {demande['materiel_nom']}",
                             email_statut_demandeur(demande, demandeur, "approuve_s1"))
            return ok_resp({"ok": True, "message": "Validé S1. Notifications envoyées."})

        # S2 — Directeur opérations
        if role in VALIDEURS_N2 and demande["statut"] == "en_attente_n2":
            if action == "rejeter":
                await conn.execute(
                    "UPDATE demandes_sortie SET statut='rejete', valideur_n2_id=$1, valide_n2_le=NOW(), motif_rejet=$2 WHERE id=$3",
                    session["uid"], motif_rejet, demande_id
                )
                await send_email(demandeur["email"], f"❌ Demande rejetée — {demande['materiel_nom']}",
                                 email_statut_demandeur(demande, demandeur, "rejete", motif_rejet))
                return ok_resp({"ok": True, "message": "Demande rejetée."})
            await conn.execute(
                "UPDATE demandes_sortie SET statut='approuve', valideur_n2_id=$1, valide_n2_le=NOW() WHERE id=$2",
                session["uid"], demande_id
            )
            gestionnaire = row_to_dict(await conn.fetchrow("SELECT * FROM utilisateurs WHERE role='gestionnaire_stock' AND actif=1 LIMIT 1"))
            if gestionnaire:
                await send_email(gestionnaire["email"],
                                 f"📦 Demande prête — #DEM-{str(demande['id']).zfill(4)} — {demande['materiel_nom']}",
                                 email_gestionnaire(demande, demandeur, gestionnaire))
            await send_email(demandeur["email"], f"✓ Demande approuvée S2 — {demande['materiel_nom']}",
                             email_statut_demandeur(demande, demandeur, "approuve_s2"))
            return ok_resp({"ok": True, "message": "Validé S2. Gestionnaire notifié."})

        # Exécution — Gestionnaire stock
        if role in EXECUTANTS and demande["statut"] == "approuve":
            await conn.execute("UPDATE demandes_sortie SET statut='valide' WHERE id=$1", demande_id)
            await send_email(demandeur["email"], f"✅ Matériel sorti — {demande['materiel_nom']}",
                             email_statut_demandeur(demande, demandeur, "valide"))
            return ok_resp({"ok": True, "message": "Demande exécutée. Demandeur notifié."})

        # Resoumission par le demandeur
        if role in DEMANDEURS and demande["statut"] == "rejete" and demande["demandeur_id"] == session["uid"]:
            await conn.execute(
                "UPDATE demandes_sortie SET statut='en_attente_n1', motif_rejet=NULL, valideur_n1_id=NULL, valide_n1_le=NULL, valideur_n2_id=NULL, valide_n2_le=NULL WHERE id=$1",
                demande_id
            )
            s1 = row_to_dict(await conn.fetchrow("SELECT * FROM utilisateurs WHERE role='chef_projet' AND actif=1 LIMIT 1"))
            if s1:
                await send_email(s1["email"],
                                 f"[Resoumission] Demande #DEM-{str(demande['id']).zfill(4)} — {demande['materiel_nom']}",
                                 email_nouvelle_demande_s1(demande, demandeur, s1))
            return ok_resp({"ok": True, "message": "Demande resoumise."})

    return err_resp("Action non autorisée.", 403)


# ── Health check ──────────────────────────────────────────────
@app.get("/health")
async def health():
    return ok_resp({"ok": True, "service": "CAMUSAT BF API", "version": "1.0.0"})
