// ═══════════════════════════════════════════════════════
//  CAMUSAT BF — Worker API v3.3  (fix SQLITE_MISMATCH: id omis de INSERT mouvements)
// ═══════════════════════════════════════════════════════

var FROM_EMAIL = "noreply@camusatbf.com";
var APP_URL    = "https://warehouse.camusatbf.com";

var ROLES = {
  admin:                  "Administrateur",
  gestionnaire_stock:     "Gestionnaire de Stock",
  chef_projet:            "Chef Projet ESCO",
  om_manager:             "O&M (S1)",
  directeur_operations:   "Directeur des Opérations (S2)",
  fme:                    "FME",
  regional_manager:       "Régional Manager",
  backoffice:             "Backoffice",
  responsable_visibilite: "Responsable Visibilité",
  superviseur_esco:       "Superviseur ESCO",
  observateur:            "Observateur",
  pm_cm:                  "PM/CM Planner",
  rollout_manager:        "Rollout Manager",
  chef_projet_gc:         "Chef Projet GC",
  chef_projet_fo:         "Chef Projet FO",
};

var PERMS_DEFS = {
  sortie:     "Sortie de stock",
  entree:     "Entrée de stock",
  historique: "Historique des mouvements",
  stock_base: "Stock Base",
  materiels:  "Gestion des matériels",
  demandes:   "Demandes de sortie",
};

var DEMANDEURS   = ["fme","regional_manager","backoffice","responsable_visibilite","superviseur_esco","pm_cm","rollout_manager","chef_projet_gc","chef_projet_fo"];
var VALIDEURS_N1 = ["om_manager"];
var VALIDEURS_N2 = ["directeur_operations"];
var EXECUTANTS   = ["gestionnaire_stock"];

async function hashSha256Legacy(password) {
  const data = new TextEncoder().encode(password);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2,"0")).join("");
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2,"0")).join("");
  const hashHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2,"0")).join("");
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  if (stored.startsWith("pbkdf2$")) {
    const parts = stored.split("$");
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const salt = new Uint8Array(parts[2].match(/.{2}/g).map(h => parseInt(h, 16)));
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
    const hashHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2,"0")).join("");
    return hashHex === parts[3];
  }
  if (/^[a-f0-9]{64}$/i.test(stored)) {
    return (await hashSha256Legacy(password)) === stored;
  }
  return false;
}

function getCORS(request) {
  const origin = request?.headers?.get("Origin") || "";
  const isAllowed =
    origin === "https://warehouse.camusatbf.com" ||
    origin === "https://camusat-warehouse.pages.dev" ||
    /^https:\/\/[a-z0-9]+\.camusat-warehouse\.pages\.dev$/.test(origin) ||
    /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin);
  return {
    "Access-Control-Allow-Origin":  isAllowed ? origin : "https://warehouse.camusatbf.com",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function genToken() {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2,"0")).join("");
}

function hasPerm(session, perm) {
  if (!session) return false;
  if (session.role === "admin") return true;
  const perms = JSON.parse(session.permissions || "[]");
  if (!perms.length) return true;
  return perms.includes(perm) || perms.includes("all");
}

async function sendEmail(to, subject, html, apiKey) {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: `CAMUSAT BF Stock <${FROM_EMAIL}>`, to, subject, html }),
    });
    return res.ok;
  } catch(e) { return false; }
}

function emailBienvenue({ nom, email, mot_de_passe, role }) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:24px;text-align:center;">
      <h1 style="color:white;margin:0;font-size:22px;">CAMUSAT Burkina Faso</h1>
      <p style="color:rgba(255,255,255,.6);font-size:13px;margin:6px 0 0;">Système de gestion de stock — Magasin</p>
    </div>
    <div style="padding:28px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:28px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin:0 0 8px;text-align:center;">Bienvenue, ${nom} !</h2>
        <p style="color:#64748b;text-align:center;margin:0 0 24px;">Votre compte a été créé sur la plateforme CAMUSAT BF Stock.</p>
        <div style="background:#E8EFF8;border-radius:8px;padding:16px;margin-bottom:20px;">
          <p style="margin:0 0 10px;font-weight:600;color:#003366;">Vos identifiants :</p>
          <table style="width:100%;">
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;width:40%;">Email</td><td style="font-weight:600;color:#1a202c;font-size:13px;">${email}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Mot de passe</td><td style="font-weight:600;color:#1a202c;font-size:13px;">${mot_de_passe}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Rôle</td><td style="font-weight:600;color:#1a202c;font-size:13px;">${ROLES[role] || role}</td></tr>
          </table>
        </div>
        <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:12px;margin-bottom:20px;font-size:12.5px;color:#92400e;">
          ⚠️ <strong>Important :</strong> Changez votre mot de passe lors de votre première connexion.
        </div>
        <div style="text-align:center;">
          <a href="${APP_URL}/login.html" style="background:#003366;color:white;padding:13px 32px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;display:inline-block;">Se connecter →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;">
      <p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p>
    </div>
  </div>`;
}

function emailNouvelleDemandeS1(demande, demandeur, valideur) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin-top:0;">Nouvelle demande de matériel</h2>
        <p>Bonjour <strong>${valideur.nom}</strong>, une nouvelle demande nécessite votre validation (S1).</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-${String(demande.id).padStart(4,"0")}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.materiel_nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">${demande.quantite} ${demande.unite || "unité(s)"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">${demandeur.nom} (${ROLES[demandeur.role] || demandeur.role})</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Bénéficiaire</td><td style="padding:9px;font-size:13px;">${demande.beneficiaire || "—"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Destination</td><td style="padding:9px;font-size:13px;">${demande.destination}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Motif</td><td style="padding:9px;font-size:13px;">${demande.motif || "—"}</td></tr>
        </table>
        <div style="text-align:center;margin-top:20px;">
          <a href="${APP_URL}/validation.html?id=${demande.id}&action=valider&niveau=1" style="background:#1a7a45;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;margin-right:10px;">✓ Valider</a>
          <a href="${APP_URL}/validation.html?id=${demande.id}&action=rejeter&niveau=1" style="background:#E31E24;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;">✗ Rejeter</a>
        </div>
        <p style="text-align:center;color:#8a94a6;font-size:11px;margin-top:14px;">Ou connectez-vous sur <a href="${APP_URL}">${APP_URL}</a></p>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>`;
}

function emailNouvelleDemandeS2(demande, demandeur, valideurN1, valideurN2) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:#003366;margin-top:0;">Validation finale requise (S2)</h2>
        <p>Bonjour <strong>${valideurN2.nom}</strong>, une demande approuvée par S1 nécessite votre validation finale.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-${String(demande.id).padStart(4,"0")}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.materiel_nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">${demande.quantite} ${demande.unite || "unité(s)"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">${demandeur.nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Validé S1 par</td><td style="padding:9px;color:#1a7a45;font-weight:700;font-size:13px;">✓ ${valideurN1.nom}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Destination</td><td style="padding:9px;font-size:13px;">${demande.destination}</td></tr>
        </table>
        <div style="text-align:center;margin-top:20px;">
          <a href="${APP_URL}/validation.html?id=${demande.id}&action=valider&niveau=2" style="background:#1a7a45;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;margin-right:10px;">✓ Approuver</a>
          <a href="${APP_URL}/validation.html?id=${demande.id}&action=rejeter&niveau=2" style="background:#E31E24;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:700;">✗ Rejeter</a>
        </div>
        <p style="text-align:center;color:#8a94a6;font-size:11px;margin-top:14px;">Ou connectez-vous sur <a href="${APP_URL}">${APP_URL}</a></p>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>`;
}

function emailNouvelleDemandeGestionnaire(demande, demandeur, gestionnaire) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <div style="text-align:center;font-size:48px;margin-bottom:12px;">🔔</div>
        <h2 style="color:#003366;margin:0 0 8px;text-align:center;">Nouvelle demande de sortie</h2>
        <p style="text-align:center;color:#64748b;margin:0 0 20px;">Bonjour <strong>${gestionnaire.nom}</strong>, une nouvelle demande vient d'être soumise. Commencez à préparer le matériel.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-${String(demande.id).padStart(4,"0")}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.materiel_nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.quantite} ${demande.unite||""}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">${demandeur.nom} (${ROLES[demandeur.role]||demandeur.role})</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Destination</td><td style="padding:9px;font-size:13px;">${demande.destination||"—"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Motif</td><td style="padding:9px;font-size:13px;">${demande.motif||"—"}</td></tr>
        </table>
        <p style="color:#92400e;background:#fef3c7;border-radius:8px;padding:12px;font-size:13px;margin-top:16px;">⏳ La demande est en cours de validation. Préparez le matériel afin d'être prêt à l'exécuter dès approbation.</p>
      </div>
    </div>
  </div>`;
}

function emailGestionnaire(demande, demandeur, gestionnaire) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <div style="text-align:center;font-size:48px;margin-bottom:12px;">📦</div>
        <h2 style="color:#003366;margin:0 0 8px;text-align:center;">Demande prête à exécuter</h2>
        <p style="text-align:center;color:#64748b;margin:0 0 20px;">Bonjour <strong>${gestionnaire.nom}</strong>, une demande a été approuvée et est prête pour la sortie.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-${String(demande.id).padStart(4,"0")}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.materiel_nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">${demande.quantite} ${demande.unite || "unité(s)"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Demandeur</td><td style="padding:9px;font-size:13px;">${demandeur.nom} (${ROLES[demandeur.role] || demandeur.role})</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Bénéficiaire</td><td style="padding:9px;font-size:13px;">${demande.beneficiaire || "—"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Destination</td><td style="padding:9px;font-size:13px;">${demande.destination}</td></tr>
        </table>
        <div style="background:#e6f4ed;border:1px solid #a8d5bb;border-radius:8px;padding:12px;margin-bottom:16px;font-size:12.5px;color:#1a7a45;text-align:center;">
          ✅ Approuvé par S1 et S2 — Vous pouvez procéder à la sortie du matériel.
        </div>
        <div style="text-align:center;">
          <a href="${APP_URL}/sortie.html" style="background:#003366;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;">Accéder au magasin →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>`;
}

function emailStatutDemandeur(demande, demandeur, statut, etape, motifRejet) {
  const ok = ["valide","approuve_s1","approuve_s2"].includes(statut);
  const msgs = {
    approuve_s1: { titre: "Demande approuvée par S1",           msg: "Votre demande a été approuvée par le Chef Projet ESCO. Elle est maintenant en attente de validation S2." },
    approuve_s2: { titre: "Demande approuvée — En attente sortie", msg: "Votre demande a été approuvée par le Directeur des Opérations. Le gestionnaire va procéder à la sortie." },
    valide:      { titre: "✅ Demande exécutée",                 msg: "Votre demande a été entièrement validée et le matériel a été sorti du magasin." },
    rejete:      { titre: "❌ Demande rejetée",                  msg: `Votre demande a été rejetée${motifRejet ? ` : "${motifRejet}"` : "."}` },
  };
  const info = msgs[statut] || { titre: "Mise à jour de votre demande", msg: "" };
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Stock Magasin</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:1px solid #dde1e9;">
        <h2 style="color:${ok?"#1a7a45":"#E31E24"};margin-top:0;text-align:center;">${info.titre}</h2>
        <p style="text-align:center;color:#64748b;">${info.msg}</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Réf.</td><td style="padding:9px;font-weight:600;font-size:13px;">#DEM-${String(demande.id).padStart(4,"0")}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:600;font-size:13px;">${demande.materiel_nom}</td></tr>
          <tr style="background:#f7f8fa;"><td style="padding:9px;color:#64748b;font-size:13px;">Quantité</td><td style="padding:9px;font-weight:700;font-size:13px;">${demande.quantite} ${demande.unite || "unité(s)"}</td></tr>
        </table>
        ${statut === "rejete" ? `<p style="color:#E31E24;font-size:12.5px;text-align:center;">Vous pouvez modifier et resoumettre votre demande.</p>` : ""}
        <div style="text-align:center;margin-top:16px;">
          <a href="${APP_URL}/mes-demandes.html" style="background:#003366;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;">Voir mes demandes →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>`;
}

function emailAlerteStock({ nom, ref, qte, seuil, unite }) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#003366;padding:20px;text-align:center;"><h1 style="color:white;margin:0;font-size:20px;">CAMUSAT BF — Alerte Stock</h1></div>
    <div style="padding:24px;background:#f7f8fa;">
      <div style="background:white;border-radius:12px;padding:24px;border:2px solid #E31E24;">
        <h2 style="color:#E31E24;margin-top:0;text-align:center;">⚠️ Stock critique détecté</h2>
        <p style="text-align:center;color:#64748b;">Un matériel a atteint ou dépassé son seuil d'alerte.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <tr style="background:#fef2f2;"><td style="padding:9px;color:#64748b;width:40%;font-size:13px;">Matériel</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:13px;">${nom}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Référence</td><td style="padding:9px;font-size:13px;">${ref||"—"}</td></tr>
          <tr style="background:#fef2f2;"><td style="padding:9px;color:#64748b;font-size:13px;">Stock actuel</td><td style="padding:9px;font-weight:700;color:#E31E24;font-size:14px;">${qte} ${unite||"unité(s)"}</td></tr>
          <tr><td style="padding:9px;color:#64748b;font-size:13px;">Seuil d'alerte</td><td style="padding:9px;font-size:13px;">${seuil} ${unite||"unité(s)"}</td></tr>
        </table>
        <div style="text-align:center;margin-top:16px;">
          <a href="${APP_URL}/index.html" style="background:#E31E24;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;">Voir le stock →</a>
        </div>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;"><p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso</p></div>
  </div>`;
}

function emailBonDeSortie(demande, demandeur, valideurN1, valideurN2) {
  const bon     = `BS-${String(demande.id).padStart(4,"0")}`;
  const dateStr = new Date().toLocaleDateString("fr-FR", { day:"2-digit", month:"2-digit", year:"numeric" });
  return `<div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;background:#fff;">

    <!-- En-tête CAMUSAT -->
    <table style="width:100%;border-collapse:collapse;border:2px solid #003366;margin-bottom:0;">
      <tr>
        <td style="width:30%;padding:14px 18px;border-right:2px solid #003366;vertical-align:middle;">
          <div style="font-size:22px;font-weight:900;color:#003366;letter-spacing:1px;">CAMUSAT</div>
          <div style="font-size:11px;color:#64748b;">Burkina Faso</div>
        </td>
        <td style="padding:14px 18px;text-align:center;vertical-align:middle;">
          <div style="font-size:17px;font-weight:800;color:#003366;text-transform:uppercase;letter-spacing:1px;">BON DE SORTIE DE STOCK</div>
          <div style="font-size:11px;color:#64748b;margin-top:4px;">Magasin central — CAMUSAT BF</div>
        </td>
        <td style="width:28%;padding:14px 18px;border-left:2px solid #003366;text-align:right;vertical-align:middle;">
          <div style="font-size:11px;color:#64748b;">N° Bon</div>
          <div style="font-size:18px;font-weight:900;color:#E31E24;">${bon}</div>
          <div style="font-size:11px;color:#64748b;margin-top:4px;">Date : ${dateStr}</div>
        </td>
      </tr>
    </table>

    <!-- Infos demande -->
    <table style="width:100%;border-collapse:collapse;border:2px solid #003366;border-top:none;margin-bottom:0;">
      <tr>
        <td style="width:50%;padding:10px 18px;border-right:1px solid #cdd5e0;font-size:12px;">
          <span style="color:#64748b;display:block;margin-bottom:2px;">Demandeur</span>
          <strong style="color:#003366;">${demandeur.nom}</strong>
          <span style="color:#64748b;font-size:11px;display:block;">${ROLES[demandeur.role]||demandeur.role}</span>
        </td>
        <td style="width:50%;padding:10px 18px;font-size:12px;">
          <span style="color:#64748b;display:block;margin-bottom:2px;">Bénéficiaire</span>
          <strong style="color:#003366;">${demande.beneficiaire||"—"}</strong>
        </td>
      </tr>
      <tr style="border-top:1px solid #cdd5e0;">
        <td style="padding:10px 18px;font-size:12px;">
          <span style="color:#64748b;display:block;margin-bottom:2px;">Destination</span>
          <strong>${demande.destination||"—"}</strong>
        </td>
        <td style="padding:10px 18px;font-size:12px;border-left:1px solid #cdd5e0;">
          <span style="color:#64748b;display:block;margin-bottom:2px;">Réf. demande</span>
          <strong>#DEM-${String(demande.id).padStart(4,"0")}</strong>
        </td>
      </tr>
    </table>

    <!-- Tableau matériel -->
    <table style="width:100%;border-collapse:collapse;border:2px solid #003366;border-top:none;margin-bottom:0;">
      <thead>
        <tr style="background:#003366;color:white;">
          <th style="padding:9px 14px;text-align:left;font-size:12px;font-weight:600;">Désignation du matériel</th>
          <th style="padding:9px 14px;text-align:center;font-size:12px;font-weight:600;">Quantité</th>
          <th style="padding:9px 14px;text-align:center;font-size:12px;font-weight:600;">Unité</th>
          <th style="padding:9px 14px;text-align:left;font-size:12px;font-weight:600;">Motif</th>
        </tr>
      </thead>
      <tbody>
        <tr style="background:#f7f8fa;">
          <td style="padding:11px 14px;font-size:13px;font-weight:600;color:#003366;">${demande.materiel_nom}</td>
          <td style="padding:11px 14px;text-align:center;font-size:16px;font-weight:900;color:#E31E24;">${demande.quantite}</td>
          <td style="padding:11px 14px;text-align:center;font-size:13px;">${demande.unite||"U"}</td>
          <td style="padding:11px 14px;font-size:12px;color:#64748b;">${demande.motif||"—"}</td>
        </tr>
      </tbody>
    </table>

    <!-- Validations -->
    <table style="width:100%;border-collapse:collapse;border:2px solid #003366;border-top:none;margin-bottom:0;">
      <tr style="background:#e8eff8;">
        <td colspan="2" style="padding:7px 14px;font-size:11px;font-weight:700;color:#003366;text-transform:uppercase;letter-spacing:.5px;">Visas de validation</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;font-size:12px;border-right:1px solid #cdd5e0;width:50%;">
          <span style="color:#64748b;">S1 — O&M Manager :</span>
          <span style="color:#1a7a45;font-weight:700;margin-left:6px;">✓ ${valideurN1?.nom||"eouedraogo@camusat.com"}</span>
        </td>
        <td style="padding:10px 14px;font-size:12px;width:50%;">
          <span style="color:#64748b;">S2 — Directeur des opérations :</span>
          <span style="color:#1a7a45;font-weight:700;margin-left:6px;">✓ ${valideurN2?.nom||session?.nom||"—"}</span>
        </td>
      </tr>
    </table>

    <!-- Signatures -->
    <table style="width:100%;border-collapse:collapse;border:2px solid #003366;border-top:none;">
      <tr>
        <td style="padding:18px 14px;text-align:center;border-right:1px solid #cdd5e0;width:33%;font-size:11px;color:#64748b;">
          <div style="font-weight:600;color:#003366;margin-bottom:28px;">Préparateur (Gestionnaire)</div>
          <div style="border-top:1px solid #003366;padding-top:6px;">Nom & Signature</div>
        </td>
        <td style="padding:18px 14px;text-align:center;border-right:1px solid #cdd5e0;width:33%;font-size:11px;color:#64748b;">
          <div style="font-weight:600;color:#003366;margin-bottom:28px;">Réceptionnaire</div>
          <div style="border-top:1px solid #003366;padding-top:6px;">Nom & Signature</div>
        </td>
        <td style="padding:18px 14px;text-align:center;width:34%;font-size:11px;color:#64748b;">
          <div style="font-weight:600;color:#003366;margin-bottom:28px;">Responsable magasin</div>
          <div style="border-top:1px solid #003366;padding-top:6px;">Nom & Signature</div>
        </td>
      </tr>
    </table>

    <div style="background:#003366;padding:10px;text-align:center;margin-top:0;">
      <p style="color:rgba(255,255,255,.4);font-size:10px;margin:0;">CAMUSAT Burkina Faso · Document généré automatiquement · ${bon} · ${dateStr}</p>
    </div>
  </div>`;
}

function emailRapportHebdo({ semaine, sorties, entrees, alertes, top5 }) {
  const dateStr = new Date().toLocaleDateString('fr-FR', { weekday:'long', year:'numeric', month:'long', day:'numeric' });
  const rowStyle = (i) => i % 2 === 0 ? 'background:#f7f8fa;' : '';
  return `<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;">
    <div style="background:#003366;padding:24px;text-align:center;">
      <h1 style="color:white;margin:0;font-size:22px;">CAMUSAT BF — Rapport hebdomadaire</h1>
      <p style="color:rgba(255,255,255,.6);font-size:13px;margin:6px 0 0;">Semaine du ${semaine} · Généré le ${dateStr}</p>
    </div>
    <div style="padding:24px;background:#f7f8fa;">

      <!-- KPIs -->
      <div style="display:flex;gap:12px;margin-bottom:20px;">
        <div style="flex:1;background:white;border-radius:10px;padding:16px;text-align:center;border:1px solid #dde1e9;">
          <div style="font-size:28px;font-weight:700;color:#003366;">${sorties.total}</div>
          <div style="font-size:12px;color:#64748b;margin-top:4px;">Sorties validées</div>
        </div>
        <div style="flex:1;background:white;border-radius:10px;padding:16px;text-align:center;border:1px solid #dde1e9;">
          <div style="font-size:28px;font-weight:700;color:#1a7a45;">${entrees.total}</div>
          <div style="font-size:12px;color:#64748b;margin-top:4px;">Entrées reçues</div>
        </div>
        <div style="flex:1;background:white;border-radius:10px;padding:16px;text-align:center;border:1px solid ${alertes.length > 0 ? '#fecaca' : '#dde1e9'};">
          <div style="font-size:28px;font-weight:700;color:${alertes.length > 0 ? '#E31E24' : '#64748b'};">${alertes.length}</div>
          <div style="font-size:12px;color:#64748b;margin-top:4px;">Alertes stock</div>
        </div>
      </div>

      <!-- Top sorties -->
      ${top5.length > 0 ? `
      <div style="background:white;border-radius:10px;padding:20px;border:1px solid #dde1e9;margin-bottom:16px;">
        <h3 style="margin:0 0 14px;color:#003366;font-size:14px;">📦 Top matériels sortis cette semaine</h3>
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#003366;color:white;font-size:12px;">
            <th style="padding:8px;text-align:left;">Matériel</th>
            <th style="padding:8px;text-align:center;">Qté sortie</th>
            <th style="padding:8px;text-align:center;">Nbre mouvements</th>
          </tr></thead>
          <tbody>
            ${top5.map((r, i) => `<tr style="${rowStyle(i)}">
              <td style="padding:8px;font-size:13px;">${r.nom}</td>
              <td style="padding:8px;text-align:center;font-weight:700;color:#E31E24;">${r.qte_total}</td>
              <td style="padding:8px;text-align:center;color:#64748b;">${r.nb}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : ''}

      <!-- Alertes stock -->
      ${alertes.length > 0 ? `
      <div style="background:white;border:2px solid #fecaca;border-radius:10px;padding:20px;margin-bottom:16px;">
        <h3 style="margin:0 0 14px;color:#E31E24;font-size:14px;">⚠️ Matériels en stock critique</h3>
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#fef2f2;font-size:12px;color:#64748b;">
            <th style="padding:8px;text-align:left;">Matériel</th>
            <th style="padding:8px;text-align:center;">Stock actuel</th>
            <th style="padding:8px;text-align:center;">Seuil</th>
          </tr></thead>
          <tbody>
            ${alertes.map((a, i) => `<tr style="${rowStyle(i)}">
              <td style="padding:8px;font-size:13px;">${a.nom}</td>
              <td style="padding:8px;text-align:center;font-weight:700;color:#E31E24;">${a.qte} ${a.unite||''}</td>
              <td style="padding:8px;text-align:center;color:#64748b;">${a.seuil}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : `<div style="background:#e6f4ed;border:1px solid #a8d5bb;border-radius:8px;padding:12px;text-align:center;color:#1a7a45;font-size:13px;margin-bottom:16px;">✅ Aucune alerte stock cette semaine.</div>`}

      <div style="text-align:center;margin-top:8px;">
        <a href="${APP_URL}/index.html" style="background:#003366;color:white;padding:12px 32px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;display:inline-block;">Accéder au tableau de bord →</a>
      </div>
    </div>
    <div style="background:#003366;padding:12px;text-align:center;">
      <p style="color:rgba(255,255,255,.4);font-size:11px;margin:0;">© 2026 CAMUSAT Burkina Faso · Rapport automatique</p>
    </div>
  </div>`;
}

async function sendRapportHebdo(env) {
  const resendKey = env.RESEND_API_KEY;
  const mail = (to, subject, html) => sendEmail(to, subject, html, resendKey);

  // Semaine (lundi → dimanche passé)
  const now = new Date();
  const lundi = new Date(now); lundi.setDate(now.getDate() - 7);
  const semaine = lundi.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit' }) +
    ' au ' + now.toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'numeric' });

  // Stats sorties de la semaine
  const sortiesRow = await env.DB.prepare(`
    SELECT COUNT(*) as total, COALESCE(SUM(quantite),0) as qte
    FROM mouvements WHERE type='sortie'
    AND date >= datetime('now','-7 days')
  `).first();

  // Stats entrées
  const entreesRow = await env.DB.prepare(`
    SELECT COUNT(*) as total, COALESCE(SUM(quantite),0) as qte
    FROM mouvements WHERE type='entree'
    AND date >= datetime('now','-7 days')
  `).first();

  // Top 5 matériels sortis
  const top5Res = await env.DB.prepare(`
    SELECT materiel_nom as nom, COUNT(*) as nb, SUM(quantite) as qte_total
    FROM mouvements WHERE type='sortie'
    AND date >= datetime('now','-7 days')
    GROUP BY materiel_nom ORDER BY qte_total DESC LIMIT 5
  `).all();

  // Alertes stock critique
  const alertesRes = await env.DB.prepare(`
    SELECT nom, ref, qte, seuil, unite FROM materiels
    WHERE qte <= seuil AND societe='camusat'
    ORDER BY (seuil - qte) DESC LIMIT 15
  `).all();

  const payload = {
    semaine,
    sorties: { total: sortiesRow?.total || 0, qte: sortiesRow?.qte || 0 },
    entrees: { total: entreesRow?.total || 0, qte: entreesRow?.qte || 0 },
    alertes: alertesRes.results || [],
    top5:    top5Res.results    || [],
  };
  const html = emailRapportHebdo(payload);

  // Destinataires : admins + gestionnaire_stock
  const destinataires = await env.DB.prepare(`
    SELECT email, nom FROM utilisateurs
    WHERE actif=1 AND role IN ('admin','gestionnaire_stock')
  `).all();
  for (const u of (destinataires.results || [])) {
    await mail(u.email, `📊 Rapport hebdomadaire CAMUSAT BF — Semaine du ${semaine}`, html);
  }
}

export default {
  async fetch(request, env) {
    const CORS = getCORS(request);
    const json = (data, status = 200) => new Response(JSON.stringify(data), {
      status, headers: { "Content-Type": "application/json", ...CORS },
    });
    const err = (msg, status = 400) => json({ ok: false, error: msg }, status);
    const resendKey = env.RESEND_API_KEY;
    const mail = (to, subject, html) => sendEmail(to, subject, html, resendKey);

    try {
      const url    = new URL(request.url);
      const path   = url.pathname;
      const method = request.method;

      if (method === "OPTIONS") return new Response(null, { headers: CORS });

      // ── Auto-migration : colonne societe ────────────────
      try { await env.DB.prepare("ALTER TABLE materiels ADD COLUMN societe TEXT NOT NULL DEFAULT 'camusat'").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE mouvements ADD COLUMN societe TEXT NOT NULL DEFAULT 'camusat'").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE mouvements ADD COLUMN regional_manager TEXT DEFAULT ''").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE demandes_sortie ADD COLUMN societe TEXT NOT NULL DEFAULT 'camusat'").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE demandes_sortie ADD COLUMN destination_type TEXT NOT NULL DEFAULT 'sortie_site'").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE demandes_sortie ADD COLUMN base_destination_id TEXT DEFAULT ''").run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE bases ADD COLUMN description TEXT DEFAULT ''").run(); } catch(e) {}
      try { await env.DB.prepare(`CREATE TABLE IF NOT EXISTS stock_base (
        id TEXT PRIMARY KEY, base_id TEXT NOT NULL, materiel_id TEXT NOT NULL,
        materiel_nom TEXT, unite TEXT DEFAULT 'U', qte INTEGER DEFAULT 0,
        updated_at TEXT, societe TEXT NOT NULL DEFAULT 'camusat',
        UNIQUE(base_id, materiel_id)
      )`).run(); } catch(e) {}
      try { await env.DB.prepare("ALTER TABLE stock_base ADD COLUMN societe TEXT NOT NULL DEFAULT 'camusat'").run(); } catch(e) {}
      try { await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_base_bm ON stock_base(base_id, materiel_id)").run(); } catch(e) {}

      function getToken(req) { return req.headers.get("Authorization")?.replace("Bearer ", ""); }

      async function getSession(token) {
        if (!token) return null;
        return await env.DB.prepare(
          `SELECT s.*, u.id as uid, u.nom, u.email, u.role,
                  u.premier_connexion, u.est_demandeur, u.permissions
           FROM sessions s
           JOIN utilisateurs u ON s.utilisateur_id = u.id
           WHERE s.id = ? AND s.expire_le > datetime('now')`
        ).bind(token).first();
      }

      // ── POST /api/login ──────────────────────────────
      if (path === "/api/login" && method === "POST") {
        const { email, mot_de_passe } = await request.json();
        if (!email || !mot_de_passe) return err("Email et mot de passe requis.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return err("Format email invalide.");
        try {
          const attempts = await env.DB.prepare(
            `SELECT COUNT(*) as cnt FROM login_attempts WHERE email = ? AND ts > datetime('now', '-15 minutes')`
          ).bind(email).first();
          if (attempts && attempts.cnt >= 10) return err("Trop de tentatives échouées. Réessayez dans 15 minutes.", 429);
        } catch(e) {}
        let user = await env.DB.prepare(
          "SELECT * FROM utilisateurs WHERE email = ? AND actif = 1"
        ).bind(email).first();
        if (user) {
          const valid = await verifyPassword(mot_de_passe, user.mot_de_passe);
          if (!valid) {
            user = null;
          } else if (!user.mot_de_passe.startsWith("pbkdf2$")) {
            const upgraded = await hashPassword(mot_de_passe);
            await env.DB.prepare("UPDATE utilisateurs SET mot_de_passe = ? WHERE id = ?").bind(upgraded, user.id).run();
          }
        }
        if (!user) {
          try { await env.DB.prepare("INSERT INTO login_attempts (email) VALUES (?)").bind(email).run(); } catch(e) {}
          return err("Email ou mot de passe incorrect.", 401);
        }
        try { await env.DB.prepare(`DELETE FROM login_attempts WHERE email = ? OR ts < datetime('now', '-1 hour')`).bind(email).run(); } catch(e) {}
        const token   = genToken();
        const expires = new Date(Date.now() + 8*60*60*1000).toISOString();
        await env.DB.prepare("INSERT INTO sessions (id, utilisateur_id, expire_le) VALUES (?, ?, ?)").bind(token, user.id, expires).run();
        return json({
          ok: true, token,
          premier_connexion: user.premier_connexion === 1,
          user: { id: user.id, nom: user.nom, email: user.email, role: user.role, est_demandeur: user.est_demandeur || 0, permissions: JSON.parse(user.permissions || "[]") }
        });
      }

      // ── GET /api/me ──────────────────────────────────
      if (path === "/api/me" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        return json({ ok: true, user: { id: session.uid, nom: session.nom, email: session.email, role: session.role, permissions: JSON.parse(session.permissions || "[]") }});
      }

      // ── POST /api/logout ─────────────────────────────
      if (path === "/api/logout" && method === "POST") {
        const token = getToken(request);
        if (token) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(token).run();
        return json({ ok: true });
      }

      // ── PUT /api/me/password ─────────────────────────
      if (path === "/api/me/password" && method === "PUT") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const { ancien_mot_de_passe, nouveau_mot_de_passe } = await request.json();
        if (!ancien_mot_de_passe || !nouveau_mot_de_passe) return err("Champs manquants.");
        if (nouveau_mot_de_passe.length < 6) return err("Le mot de passe doit contenir au moins 6 caractères.");
        const user = await env.DB.prepare("SELECT * FROM utilisateurs WHERE id = ?").bind(session.uid).first();
        if (!user || !(await verifyPassword(ancien_mot_de_passe, user.mot_de_passe))) return err("Mot de passe actuel incorrect.", 403);
        const hashedNew = await hashPassword(nouveau_mot_de_passe);
        const currentToken = getToken(request);
        await env.DB.batch([
          env.DB.prepare("UPDATE utilisateurs SET mot_de_passe = ?, premier_connexion = 0 WHERE id = ?").bind(hashedNew, session.uid),
          env.DB.prepare("DELETE FROM sessions WHERE utilisateur_id = ? AND id != ?").bind(session.uid, currentToken),
        ]);
        return json({ ok: true, message: "Mot de passe mis à jour. Autres sessions révoquées." });
      }

      // ── GET /api/utilisateurs ────────────────────────
      if (path === "/api/utilisateurs" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const users = await env.DB.prepare("SELECT id, nom, email, role, actif, cree_le, permissions FROM utilisateurs ORDER BY nom").all();
        return json({ ok: true, utilisateurs: users.results });
      }

      // ── POST /api/utilisateurs ───────────────────────
      if (path === "/api/utilisateurs" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const { nom, email, mot_de_passe, role, permissions } = await request.json();
        if (!nom || !email || !mot_de_passe || !role) return err("Tous les champs sont requis.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return err("Format email invalide.");
        if (mot_de_passe.length < 6) return err("Le mot de passe doit contenir au moins 6 caractères.");
        const permsJson = JSON.stringify(permissions || ["sortie","entree","historique","stock_base","materiels","demandes"]);
        await mail(email, "🎉 Bienvenue sur CAMUSAT BF — Stock Magasin", emailBienvenue({ nom, email, mot_de_passe, role }));
        const hashedPass = await hashPassword(mot_de_passe);
        try {
          await env.DB.prepare("INSERT INTO utilisateurs (nom, email, mot_de_passe, role, premier_connexion, permissions) VALUES (?, ?, ?, ?, 1, ?)").bind(nom, email, hashedPass, role, permsJson).run();
          return json({ ok: true, message: "Utilisateur créé. Email de bienvenue envoyé." });
        } catch(e) { return err(String(e?.message || e).includes("UNIQUE") ? "Email déjà utilisé." : "Erreur création utilisateur : " + (e?.message || e)); }
      }

      // ── POST /api/admin/resend-bienvenue ─────────────
      if (path === "/api/admin/resend-bienvenue" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const EXCLUDE = ["ntapsoba@camusat.com"];
        const bodyRB = await request.json().catch(() => ({}));
        const targetEmails = Array.isArray(bodyRB.emails) ? bodyRB.emails.map(e => e.toLowerCase()) : null;
        const users = await env.DB.prepare("SELECT id, nom, email, role FROM utilisateurs WHERE actif=1").all();
        const results = [];
        for (const u of users.results) {
          if (EXCLUDE.includes(u.email.toLowerCase())) {
            results.push({ email: u.email, status: "ignoré" });
            continue;
          }
          if (targetEmails && !targetEmails.includes(u.email.toLowerCase())) continue;
          // Générer un mot de passe temporaire
          const suffix = String(Math.floor(1000 + Math.random() * 9000));
          const tmpPass = `Camusat@${suffix}`;
          const hashedPass = await hashPassword(tmpPass);
          await env.DB.prepare("UPDATE utilisateurs SET mot_de_passe=?, premier_connexion=1 WHERE id=?").bind(hashedPass, u.id).run();
          const sent = await mail(u.email, "🎉 Bienvenue sur CAMUSAT BF — Stock Magasin", emailBienvenue({ nom: u.nom, email: u.email, mot_de_passe: tmpPass, role: u.role }));
          results.push({ email: u.email, nom: u.nom, status: sent ? "envoyé" : "erreur_mail", mot_de_passe: tmpPass });
        }
        return json({ ok: true, results });
      }

      // ── PUT /api/utilisateurs/:id ────────────────────
      if (path.match(/^\/api\/utilisateurs\/[^/]+$/) && method === "PUT") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const { nom, email, role, actif, mot_de_passe } = await request.json();
        if (mot_de_passe) {
          if (mot_de_passe.length < 6) return err("Le mot de passe doit contenir au moins 6 caractères.");
          const hashedNew = await hashPassword(mot_de_passe);
          await env.DB.prepare("UPDATE utilisateurs SET nom=?,email=?,role=?,actif=?,mot_de_passe=?,premier_connexion=0 WHERE id=?").bind(nom, email, role, actif, hashedNew, id).run();
        } else {
          await env.DB.prepare("UPDATE utilisateurs SET nom=?,email=?,role=?,actif=? WHERE id=?").bind(nom, email, role, actif, id).run();
        }
        return json({ ok: true, message: "Utilisateur mis à jour." });
      }

      // ── PUT /api/utilisateurs/:id/permissions ────────
      if (path.match(/^\/api\/utilisateurs\/[^/]+\/permissions$/) && method === "PUT") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const { permissions } = await request.json();
        await env.DB.prepare("UPDATE utilisateurs SET permissions = ? WHERE id = ?").bind(JSON.stringify(permissions || []), id).run();
        return json({ ok: true, message: "Droits mis à jour." });
      }

      // ── DELETE /api/utilisateurs/:id ─────────────────
      if (path.match(/^\/api\/utilisateurs\/[^/]+$/) && method === "DELETE") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        await env.DB.batch([
          env.DB.prepare("UPDATE utilisateurs SET actif=0 WHERE id=?").bind(id),
          env.DB.prepare("DELETE FROM sessions WHERE utilisateur_id=?").bind(id),
        ]);
        return json({ ok: true, message: "Utilisateur désactivé et sessions révoquées." });
      }

      // ── GET /api/permissions-defs ────────────────────
      if (path === "/api/permissions-defs" && method === "GET") {
        return json({ ok: true, permissions: PERMS_DEFS });
      }

      // ── GET /api/stats ───────────────────────────────
      if (path === "/api/stats" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const [totMat, lowStock, stockVal, mvMonth, sorties30, entrees30, pending] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) as cnt FROM materiels").first(),
          env.DB.prepare("SELECT COUNT(*) as cnt FROM materiels WHERE qte <= seuil").first(),
          env.DB.prepare("SELECT COALESCE(SUM(qte),0) as val FROM materiels").first(),
          env.DB.prepare(`SELECT COUNT(*) as cnt FROM mouvements WHERE date >= date('now','-30 days')`).first(),
          env.DB.prepare(`SELECT COUNT(*) as cnt FROM mouvements WHERE type='sortie' AND date >= date('now','-30 days')`).first(),
          env.DB.prepare(`SELECT COUNT(*) as cnt FROM mouvements WHERE type='entree' AND date >= date('now','-30 days')`).first(),
          env.DB.prepare(`SELECT COUNT(*) as cnt FROM demandes_sortie WHERE statut IN ('en_attente_n1','en_attente_n2')`).first(),
        ]);
        const mv7d = await env.DB.prepare(`
          SELECT date(date) as jour, type, COUNT(*) as cnt, SUM(qte) as total_qte
          FROM mouvements WHERE date >= date('now','-7 days')
          GROUP BY jour, type ORDER BY jour
        `).all();
        const top5 = await env.DB.prepare(`
          SELECT materiel_nom, SUM(qte) as total
          FROM mouvements WHERE type='sortie' AND date >= date('now','-30 days')
          GROUP BY materiel_nom ORDER BY total DESC LIMIT 5
        `).all();
        return json({ ok: true, stats: {
          total_materiels: totMat.cnt, alertes_stock: lowStock.cnt, valeur_stock: stockVal.val || 0,
          mouvements_mois: mvMonth.cnt, sorties_30j: sorties30.cnt, entrees_30j: entrees30.cnt, demandes_pending: pending.cnt,
        }, mv7d: mv7d.results, top5: top5.results });
      }

      // ── POST /api/send-welcome-emails ────────────────
      if (path === "/api/send-welcome-emails" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        const { users } = await request.json();
        const results = [];
        for (const u of users) {
          const sent = await mail(u.email, "🎉 Bienvenue sur CAMUSAT BF — Stock Magasin", emailBienvenue({ nom: u.nom, email: u.email, mot_de_passe: u.mot_de_passe, role: u.role }));
          results.push({ email: u.email, sent });
        }
        return json({ ok: true, results });
      }

      // ── GET /api/bases ───────────────────────────────
      if (path === "/api/bases" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const res = await env.DB.prepare("SELECT * FROM bases ORDER BY nom").all();
        return json({ ok: true, bases: res.results });
      }

      // ── POST /api/bases (admin) ───────────────────────
      if (path === "/api/bases" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (session.role !== "admin") return err("Réservé aux administrateurs.", 403);
        const { nom, description } = await request.json();
        if (!nom?.trim()) return err("Nom de base requis.");
        const existing = await env.DB.prepare("SELECT id FROM bases WHERE LOWER(nom)=LOWER(?)").bind(nom.trim()).first();
        if (existing) return err("Une base avec ce nom existe déjà.");
        const id = "base_" + Date.now().toString(36);
        await env.DB.prepare("INSERT INTO bases (id, nom, description) VALUES (?, ?, ?)").bind(id, nom.trim(), description||"").run();
        return json({ ok: true, id, message: "Base créée avec succès." });
      }

      // ── DELETE /api/bases/:id (admin) ─────────────────
      if (path.match(/^\/api\/bases\/[^/]+$/) && method === "DELETE") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (session.role !== "admin") return err("Réservé aux administrateurs.", 403);
        const baseId = path.split("/").pop();
        await env.DB.prepare("DELETE FROM bases WHERE id=?").bind(baseId).run();
        return json({ ok: true, message: "Base supprimée." });
      }

      // ── GET /api/sites ───────────────────────────────
      if (path === "/api/sites" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const urlS   = new URL(request.url);
        const base_id = urlS.searchParams.get("base");
        let q = "SELECT s.*, b.nom as base_nom FROM sites s LEFT JOIN bases b ON s.base_id = b.id WHERE 1=1";
        const params = [];
        if (base_id) { q += " AND s.base_id = ?"; params.push(base_id); }
        q += " ORDER BY s.nom";
        const res = await env.DB.prepare(q).bind(...params).all();
        return json({ ok: true, sites: res.results });
      }

      // ── POST /api/sites (admin) ───────────────────────
      if (path === "/api/sites" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (session.role !== "admin") return err("Réservé aux administrateurs.", 403);
        const { nom, base_id } = await request.json();
        if (!nom?.trim()) return err("Nom du site requis.");
        if (!base_id)    return err("Base requise.");
        const base = await env.DB.prepare("SELECT id FROM bases WHERE id=?").bind(base_id).first();
        if (!base) return err("Base introuvable.");
        const existing = await env.DB.prepare("SELECT id FROM sites WHERE LOWER(nom)=LOWER(?) AND base_id=?").bind(nom.trim(), base_id).first();
        if (existing) return err("Un site avec ce nom existe déjà dans cette base.");
        const id = "site_" + Date.now().toString(36);
        await env.DB.prepare("INSERT INTO sites (id, nom, base_id) VALUES (?, ?, ?)").bind(id, nom.trim(), base_id).run();
        return json({ ok: true, id, message: "Site créé avec succès." });
      }

      // ── DELETE /api/sites/:id (admin) ────────────────
      if (path.match(/^\/api\/sites\/[^/]+$/) && method === "DELETE") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (session.role !== "admin") return err("Réservé aux administrateurs.", 403);
        const siteId = path.split("/").pop();
        await env.DB.prepare("DELETE FROM sites WHERE id=?").bind(siteId).run();
        return json({ ok: true, message: "Site supprimé." });
      }

      // ── POST /api/transferts-base ─────────────────────
      // Transfert de matériel d'un stock base vers un autre stock base
      if (path === "/api/transferts-base" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!["admin","gestionnaire_stock"].includes(session.role)) return err("Droits insuffisants.", 403);
        const { materiel_id, qte, base_source_id, base_destination_id, motif, observations } = await request.json();
        const qteNum = parseInt(qte);
        if (!materiel_id || !base_source_id || !base_destination_id) return err("Champs obligatoires manquants.");
        if (!qteNum || qteNum <= 0) return err("Quantité invalide.");
        if (base_source_id === base_destination_id) return err("Source et destination identiques.");

        // Vérifier stock source
        const stockSrc = await env.DB.prepare(
          "SELECT * FROM stock_base WHERE base_id=? AND materiel_id=?"
        ).bind(base_source_id, materiel_id).first();
        if (!stockSrc || stockSrc.qte < qteNum) {
          return err(`Stock insuffisant dans la base source (${stockSrc?.qte||0} disponibles).`);
        }
        const mat = await env.DB.prepare("SELECT * FROM materiels WHERE id=?").bind(materiel_id).first();
        if (!mat) return err("Matériel introuvable.");

        const baseSrc  = await env.DB.prepare("SELECT nom FROM bases WHERE id=?").bind(base_source_id).first();
        const baseDest = await env.DB.prepare("SELECT nom FROM bases WHERE id=?").bind(base_destination_id).first();
        if (!baseSrc || !baseDest) return err("Base introuvable.");

        const ref = `TRF-${Date.now().toString(36).toUpperCase()}`;
        const socTrf = url.searchParams.get("societe") || "camusat";
        const stmts = [];

        // Décrémenter stock source
        stmts.push(env.DB.prepare(
          "UPDATE stock_base SET qte=qte-?, updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
        ).bind(qteNum, base_source_id, materiel_id));

        // Incrémenter ou créer stock destination
        const stockDest = await env.DB.prepare(
          "SELECT id FROM stock_base WHERE base_id=? AND materiel_id=?"
        ).bind(base_destination_id, materiel_id).first();
        if (stockDest) {
          stmts.push(env.DB.prepare(
            "UPDATE stock_base SET qte=qte+?, updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
          ).bind(qteNum, base_destination_id, materiel_id));
        } else {
          const sbId = crypto.randomUUID();
          stmts.push(env.DB.prepare(
            "INSERT INTO stock_base (id,base_id,materiel_id,materiel_nom,unite,qte,updated_at,societe) VALUES(?,?,?,?,?,?,datetime('now'),?)"
          ).bind(sbId, base_destination_id, materiel_id, mat.nom, mat.unite||"U", qteNum, socTrf));
        }

        // Enregistrer deux mouvements (sortie base src, entrée base dest)
        stmts.push(env.DB.prepare(
          `INSERT INTO mouvements (ref,type,date,materiel_id,materiel_nom,qte,responsable,base_id,destination,motif,observations,statut,societe)
           VALUES (?,?,datetime('now'),?,?,?,?,?,?,?,?,?,?)`
        ).bind(ref+"-S","transfert_sortie",materiel_id,mat.nom,qteNum,session.nom,
               base_source_id, baseDest.nom, motif||"Transfert entre bases", observations||"","valide",socTrf));
        stmts.push(env.DB.prepare(
          `INSERT INTO mouvements (ref,type,date,materiel_id,materiel_nom,qte,responsable,base_id,destination,motif,observations,statut,societe)
           VALUES (?,?,datetime('now'),?,?,?,?,?,?,?,?,?,?)`
        ).bind(ref+"-E","transfert_entree",materiel_id,mat.nom,qteNum,session.nom,
               base_destination_id, baseSrc.nom, motif||"Transfert entre bases", observations||"","valide",socTrf));

        await env.DB.batch(stmts);
        return json({ ok: true, ref, message: `Transfert de ${qteNum} ${mat.unite||"U"} "${mat.nom}" : ${baseSrc.nom} → ${baseDest.nom}.` });
      }

      // ── GET /api/techniciens ─────────────────────────
      if (path === "/api/techniciens" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const urlT   = new URL(request.url);
        const base_id = urlT.searchParams.get("base");
        let q = "SELECT * FROM techniciens";
        const params = [];
        if (base_id) { q += " WHERE base_id = ?"; params.push(base_id); }
        q += " ORDER BY nom";
        const res = await env.DB.prepare(q).bind(...params).all();
        return json({ ok: true, techniciens: res.results });
      }

      // ── POST /api/techniciens ─────────────────────────
      if (path === "/api/techniciens" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!["admin","gestionnaire_stock"].includes(session.role)) return err("Droits insuffisants.", 403);
        const { nom } = await request.json();
        if (!nom?.trim()) return err("Nom requis.");
        const id = "ben_" + Date.now().toString(36);
        await env.DB.prepare("INSERT INTO techniciens (id, nom, est_demandeur) VALUES (?, ?, 1)").bind(id, nom.trim()).run();
        return json({ ok: true, id, message: "Bénéficiaire ajouté." });
      }

      // ── DELETE /api/techniciens/:id ───────────────────
      if (path.match(/^\/api\/techniciens\/[^/]+$/) && method === "DELETE") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!["admin","gestionnaire_stock"].includes(session.role)) return err("Droits insuffisants.", 403);
        const techId = path.split("/").pop();
        await env.DB.prepare("DELETE FROM techniciens WHERE id=?").bind(techId).run();
        return json({ ok: true });
      }

      // ── GET /api/materiels ───────────────────────────
      if (path === "/api/materiels" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const societe = url.searchParams.get("societe") || "camusat";
        const res = await env.DB.prepare("SELECT * FROM materiels WHERE societe=? ORDER BY nom").bind(societe).all();
        return json({ ok: true, materiels: res.results });
      }

      // ── POST /api/materiels ──────────────────────────
      if (path === "/api/materiels" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!hasPerm(session, "materiels")) return err("Droits insuffisants.", 403);
        const { nom, ref, categorie, unite, qte, seuil, prix_unitaire, societe: socMat } = await request.json();
        if (!nom) return err("Nom requis.");
        const id = crypto.randomUUID();
        const socMatVal = socMat || url.searchParams.get("societe") || "camusat";
        await env.DB.prepare("INSERT INTO materiels (id,nom,ref,categorie,unite,qte,seuil,prix_unitaire,societe) VALUES (?,?,?,?,?,?,?,?,?)")
          .bind(id, nom, ref||"", categorie||"", unite||"U", parseFloat(qte)||0, parseFloat(seuil)||2, parseFloat(prix_unitaire)||0, socMatVal).run();
        return json({ ok: true, id, message: "Matériel créé." });
      }

      // ── PUT /api/materiels/:id ───────────────────────
      if (path.match(/^\/api\/materiels\/[^/]+$/) && method === "PUT") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!hasPerm(session, "materiels")) return err("Droits insuffisants.", 403);
        const { nom, ref, categorie, unite, qte, seuil, prix_unitaire } = await request.json();
        await env.DB.prepare("UPDATE materiels SET nom=?,ref=?,categorie=?,unite=?,qte=?,seuil=?,prix_unitaire=? WHERE id=?")
          .bind(nom, ref||"", categorie||"", unite||"U", parseFloat(qte)||0, parseFloat(seuil)||2, parseFloat(prix_unitaire)||0, id).run();
        return json({ ok: true, message: "Matériel mis à jour." });
      }

      // ── DELETE /api/materiels/:id ────────────────────
      if (path.match(/^\/api\/materiels\/[^/]+$/) && method === "DELETE") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session || session.role !== "admin") return err("Accès refusé.", 403);
        await env.DB.prepare("DELETE FROM materiels WHERE id=?").bind(id).run();
        return json({ ok: true, message: "Matériel supprimé." });
      }

      // ── POST /api/admin/update-stock ─────────────────────
      // Bulk update materiels.qte — admin only
      if (path === "/api/admin/update-stock" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session || !['admin','gestionnaire_stock'].includes(session.role)) return err("Accès refusé.", 403);
        const { items } = await request.json(); // [{id, qte}]
        if (!Array.isArray(items) || !items.length) return err("Tableau items vide.");
        const stmts = items
          .filter(it => it.id && it.qte !== undefined && it.qte >= 0)
          .map(it => env.DB.prepare("UPDATE materiels SET qte=? WHERE id=?").bind(Math.round(it.qte), it.id));
        if (!stmts.length) return err("Aucun item valide.");
        await env.DB.batch(stmts);
        return json({ ok: true, updated: stmts.length });
      }

      // ── GET /api/debug-schema (TEMP) ───────────────────
      if (path === "/api/debug-schema" && method === "GET") {
        const cols = await env.DB.prepare("PRAGMA table_info(mouvements)").all();
        return json({ ok: true, columns: cols.results.map(c => c.name) });
      }

      // ── GET /api/mouvements ──────────────────────────
      if (path === "/api/mouvements" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const urlM  = new URL(request.url);
        const type  = urlM.searchParams.get("type");
        const limit = Math.min(500, Math.max(1, parseInt(urlM.searchParams.get("limit") || "100") || 100));
        const matId = urlM.searchParams.get("materiel");
        const baseId= urlM.searchParams.get("base");
        const societeM = urlM.searchParams.get("societe") || "camusat";
        let q = "SELECT m.*, b.nom as base_nom FROM mouvements m LEFT JOIN bases b ON m.base_id = b.id WHERE m.societe=?";
        const p = [societeM];
        if (type)   { q += " AND m.type=?";        p.push(type); }
        if (matId)  { q += " AND m.materiel_id=?";  p.push(matId); }
        if (baseId) { q += " AND m.base_id=?";      p.push(baseId); }
        q += ` ORDER BY m.date DESC LIMIT ${limit}`;
        const res = await env.DB.prepare(q).bind(...p).all();
        return json({ ok: true, mouvements: res.results });
      }

      // ── POST /api/mouvements ─────────────────────────
      if (path === "/api/mouvements" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const body = await request.json();
        const {
          type, materiel_id, materiel_nom, qte, responsable, beneficiaire,
          destination, bon, motif, observations, date, base_id, regional_manager,
        } = body;

        if (!hasPerm(session, type)) return err(`Vous n'avez pas le droit d'enregistrer des ${type}s.`, 403);

        // ✅ FIX : conversion stricte en entier
        const qteNum = parseInt(qte);
        if (!materiel_id || !type) return err("Champs obligatoires manquants.");
        if (!qteNum || qteNum <= 0 || qteNum > 100000) return err("Quantité invalide (doit être un entier entre 1 et 100 000).");

        const mat = await env.DB.prepare("SELECT * FROM materiels WHERE id=?").bind(materiel_id).first();
        if (!mat) return err("Matériel introuvable.");
        if (type === "sortie" && mat.qte < qteNum) return err(`Stock insuffisant : ${mat.qte} disponibles.`);

        // id auto-généré par D1 (INTEGER PRIMARY KEY AUTOINCREMENT) — ne pas le passer au INSERT
        const ref    = bon || `${type === "sortie" ? "BS" : "BE"}-${Date.now().toString(36).toUpperCase()}`;
        const mvDate = date
          ? new Date(date).toISOString().replace("T"," ").slice(0,19)
          : new Date().toISOString().replace("T"," ").slice(0,19);
        const newQte = type === "sortie" ? mat.qte - qteNum : mat.qte + qteNum;

        const stmts = [];

        // 1. Stock central
        stmts.push(env.DB.prepare("UPDATE materiels SET qte=? WHERE id=?").bind(newQte, materiel_id));

        // 2. Stock base
        if (type === "sortie" && base_id) {
          const existingSb = await env.DB.prepare(
            "SELECT id FROM stock_base WHERE base_id=? AND materiel_id=?"
          ).bind(base_id, materiel_id).first();
          if (existingSb) {
            stmts.push(env.DB.prepare(
              "UPDATE stock_base SET qte=qte+?, updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
            ).bind(qteNum, base_id, materiel_id));
          } else {
            const sbId = crypto.randomUUID();
            stmts.push(env.DB.prepare(
              "INSERT INTO stock_base (id,base_id,materiel_id,materiel_nom,unite,qte,updated_at,societe) VALUES(?,?,?,?,?,?,datetime('now'),?)"
            ).bind(sbId, base_id, materiel_id, materiel_nom||mat.nom, mat.unite||"U", qteNum, body.societe||"camusat"));
          }
        }
        if (type === "entree" && base_id) {
          stmts.push(env.DB.prepare(`
            UPDATE stock_base SET qte = MAX(0, qte - ?), updated_at = datetime('now')
            WHERE base_id = ? AND materiel_id = ?
          `).bind(qteNum, base_id, materiel_id));
        }

        // 3. Mouvement
        // Note: on n'insère PAS l'id car la colonne est INTEGER PRIMARY KEY AUTOINCREMENT
        // dans D1 — insérer un UUID texte cause SQLITE_MISMATCH (erreur 20).
        // On laisse D1 générer l'id automatiquement et on retourne ref comme identifiant.
        const socMov = body.societe || url.searchParams.get("societe") || "camusat";
        stmts.push(env.DB.prepare(
          `INSERT INTO mouvements
            (ref,type,date,materiel_id,materiel_nom,qte,responsable,regional_manager,
             beneficiaire,base_id,destination,bon,motif,observations,statut,societe)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(
          ref, type, mvDate, materiel_id, materiel_nom||mat.nom||"", qteNum,
          responsable||session.nom||"", regional_manager||"", beneficiaire||"",
          base_id||"", destination||"", bon||ref, motif||"", observations||"", "valide", socMov
        ));

        try {
          const results = await env.DB.batch(stmts);
          // Récupère l'id auto-généré par D1 (last_row_id du dernier INSERT)
          const lastResult = results[results.length - 1];
          const autoId = lastResult?.meta?.last_row_id ?? null;

          // #43 — Alerte stock bas : fire-and-forget si newQte <= seuil
          if (type === "sortie" && newQte <= mat.seuil && resendKey) {
            const socAlert = body.societe || "camusat";
            env.DB.prepare(
              "SELECT email FROM utilisateurs WHERE role='gestionnaire_stock' AND societe=? AND actif=1"
            ).bind(socAlert).all().then(gests => {
              const tos = gests.results.map(g => g.email).filter(Boolean);
              if (tos.length) {
                const html = emailAlerteStock({
                  nom:   mat.nom   || materiel_nom || "?",
                  ref:   mat.ref   || "",
                  qte:   newQte,
                  seuil: mat.seuil,
                  unite: mat.unite || "u",
                });
                tos.forEach(to =>
                  mail(to, `⚠️ Stock bas : ${mat.nom || materiel_nom}`, html)
                );
              }
            }).catch(() => {});
          }

          return json({ ok: true, ref, id: autoId ?? ref, new_qte: newQte, qte: qteNum });
        } catch(batchErr) {
          return json({ ok: false, error: batchErr.message || String(batchErr), detail: String(batchErr), stmts_count: stmts.length }, 500);
        }
      }

      // ── POST /api/mouvements/:id/annuler ─────────────
      if (path.match(/^\/api\/mouvements\/[^/]+\/annuler$/) && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!["admin","gestionnaire_stock"].includes(session.role)) return err("Réservé au gestionnaire de stock.", 403);
        const mvId = path.split("/")[3];
        const mv = await env.DB.prepare("SELECT * FROM mouvements WHERE id=?").bind(mvId).first();
        if (!mv) return err("Mouvement introuvable.");
        if (mv.statut === "annule") return err("Ce mouvement est déjà annulé.");

        const mat = await env.DB.prepare("SELECT * FROM materiels WHERE id=?").bind(mv.materiel_id).first();
        if (!mat) return err("Matériel introuvable.");

        // Reverse: sortie→entree, entree→sortie
        const newType  = mv.type === "sortie" ? "entree" : "sortie";
        const newQte   = newType === "sortie" ? mat.qte - mv.qte : mat.qte + mv.qte;
        if (newType === "sortie" && mat.qte < mv.qte) return err(`Stock insuffisant pour annuler : ${mat.qte} disponibles.`);
        const newRef   = `ANN-${mv.ref || mv.id}`;
        const nowStr   = new Date().toISOString().replace("T"," ").slice(0,19);
        const socMvAnn = mv.societe || "camusat";

        const stmts = [];
        // 1. Update central stock
        stmts.push(env.DB.prepare("UPDATE materiels SET qte=? WHERE id=?").bind(newQte, mv.materiel_id));
        // 2. Reverse stock_base if applicable
        if (mv.base_id) {
          if (mv.type === "sortie") {
            // original was sortie (stock_base increased) → decrement stock_base
            stmts.push(env.DB.prepare(
              "UPDATE stock_base SET qte=MAX(0,qte-?),updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
            ).bind(mv.qte, mv.base_id, mv.materiel_id));
          } else {
            // original was entree (stock_base decreased) → increment stock_base
            stmts.push(env.DB.prepare(
              "UPDATE stock_base SET qte=qte+?,updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
            ).bind(mv.qte, mv.base_id, mv.materiel_id));
          }
        }
        // 3. Mark original as annulé
        stmts.push(env.DB.prepare("UPDATE mouvements SET statut='annule' WHERE id=?").bind(mvId));
        // 4. Insert reverse mouvement
        stmts.push(env.DB.prepare(
          `INSERT INTO mouvements
            (ref,type,date,materiel_id,materiel_nom,qte,responsable,regional_manager,
             beneficiaire,base_id,destination,bon,motif,observations,statut,societe)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(
          newRef, newType, nowStr, mv.materiel_id, mv.materiel_nom, mv.qte,
          session.nom||"", "", "", mv.base_id||"", "", newRef,
          `Annulation de ${mv.ref||mv.id}`, "", "valide", socMvAnn
        ));

        try {
          await env.DB.batch(stmts);
          return json({ ok: true, ref: newRef, new_qte: newQte, message: "Mouvement annulé." });
        } catch(e) {
          return json({ ok: false, error: e.message || String(e) }, 500);
        }
      }

      // ── GET /api/stock-base ──────────────────────────
      if (path === "/api/stock-base" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const urlSb      = new URL(request.url);
        const base_filter = urlSb.searchParams.get("base");
        const societeSb = urlSb.searchParams.get("societe") || "camusat";
        let q = "SELECT sb.*, b.nom as base_nom FROM stock_base sb LEFT JOIN bases b ON sb.base_id = b.id WHERE sb.societe=?";
        const params = [societeSb];
        if (base_filter) { q += " AND sb.base_id = ?"; params.push(base_filter); }
        q += " ORDER BY b.nom, sb.materiel_nom";
        const res = await env.DB.prepare(q).bind(...params).all();
        return json({ ok: true, stock: res.results });
      }

      // ── POST /api/demandes ───────────────────────────
      if (path === "/api/demandes" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (session.role === "observateur") return err("Vous n'avez pas le droit de créer des demandes.", 403);
        const bodyD = await request.json();
        const {
          materiel_id, materiel_nom, unite, quantite, destination, beneficiaire, motif,
          destination_type, base_destination_id, base_id, regional_manager, observations, bon
        } = bodyD;
        const destType = destination_type || "sortie_site";
        const qteNum = parseInt(quantite);
        if (!materiel_id || !materiel_nom || !qteNum || qteNum <= 0) return err("Champs manquants ou quantité invalide.");
        if (destType === "sortie_site" && !destination) return err("Destination (site) requise.");
        if (destType === "sortie_base" && !destination) return err("Base de destination requise.");
        const matCheck = await env.DB.prepare("SELECT qte, unite FROM materiels WHERE id=?").bind(materiel_id).first();
        if (!matCheck) return err("Matériel introuvable.");
        if (matCheck.qte < qteNum) return err(`Stock insuffisant : ${matCheck.qte} disponibles.`);
        const societeD = bodyD.societe || url.searchParams.get("societe") || "camusat";
        const uniteVal = unite || matCheck.unite || "unité";
        const isDirectS2 = ["chef_projet_gc", "chef_projet_fo"].includes(session.role);
        const statutInit = isDirectS2 ? "en_attente_n2" : "en_attente_n1";
        const result = await env.DB.prepare(
          `INSERT INTO demandes_sortie
            (materiel_id, materiel_nom, unite, quantite, demandeur_id, destination, beneficiaire, motif, statut, societe, destination_type, base_destination_id, base_id, regional_manager, observations, bon)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(
          materiel_id, materiel_nom, uniteVal, qteNum, session.uid, destination||"", beneficiaire||"",
          motif||"", statutInit, societeD, destType, base_destination_id||"", base_id||"", regional_manager||"",
          observations||"", bon||""
        ).run();
        const demandeId = result.meta.last_row_id;
        const demande = { id: demandeId, materiel_nom, unite: uniteVal, quantite: qteNum, destination, beneficiaire, motif };
        if (isDirectS2) {
          const s2 = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE (email='amangane@camusat.com' OR role='directeur_operations') AND actif=1 ORDER BY CASE WHEN email='amangane@camusat.com' THEN 0 ELSE 1 END LIMIT 1"
          ).first();
          if (s2) await mail(s2.email, `[Validation S2] Demande #DEM-${String(demandeId).padStart(4,"0")} \u2014 ${materiel_nom}`, emailNouvelleDemandeS2(demande, { nom: session.nom, role: session.role }, { nom: "Circuit direct (" + (ROLES[session.role] || session.role) + ")" }, s2));
        } else {
          const s1 = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE (email='eouedraogo@camusat.com' OR role='om_manager') AND actif=1 ORDER BY CASE WHEN email='eouedraogo@camusat.com' THEN 0 ELSE 1 END LIMIT 1"
          ).first();
          if (s1) await mail(s1.email, `[Action requise] Demande #DEM-${String(demandeId).padStart(4,"0")} \u2014 ${materiel_nom}`, emailNouvelleDemandeS1(demande, { nom: session.nom, role: session.role }, s1));
          const gestNotif = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE email='icoulibaly@camusat.com' AND actif=1 LIMIT 1"
          ).first();
          if (gestNotif) {
            await mail(gestNotif.email, `\uD83D\uDD14 Nouvelle demande #DEM-${String(demandeId).padStart(4,"0")} \u2014 ${materiel_nom}`, emailNouvelleDemandeGestionnaire(demande, { nom: session.nom, role: session.role }, gestNotif));
          }
        }
        return json({ ok: true, id: demandeId, message: "Demande créée. Notifications envoyées." });
      }


      // ── GET /api/demandes ────────────────────────────
      if (path === "/api/demandes" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const estDemandeur = DEMANDEURS.includes(session.role) || session.est_demandeur === 1;
        const societeGet = url.searchParams.get("societe") || "camusat";
        let query = `SELECT d.*, u.nom as demandeur_nom, u.email as demandeur_email, u.role as demandeur_role,
          v1.nom as valideur_n1_nom, v2.nom as valideur_n2_nom
          FROM demandes_sortie d
          JOIN utilisateurs u ON d.demandeur_id = u.id
          LEFT JOIN utilisateurs v1 ON d.valideur_n1_id = v1.id
          LEFT JOIN utilisateurs v2 ON d.valideur_n2_id = v2.id
          WHERE d.societe=?`;
        const params = [societeGet];
        const estSuperviseurOuExec = VALIDEURS_N1.includes(session.role) || VALIDEURS_N2.includes(session.role) || EXECUTANTS.includes(session.role) || session.role === "admin" || ["eouedraogo@camusat.com","amangane@camusat.com","icoulibaly@camusat.com"].includes(session.email);
        if (estDemandeur && !estSuperviseurOuExec) { query += " AND d.demandeur_id = ?"; params.push(session.uid); }
        query += " ORDER BY d.cree_le DESC";
        const demandes = await env.DB.prepare(query).bind(...params).all();
        return json({ ok: true, demandes: demandes.results });
      }

      // ── POST /api/demandes/:id/valider ───────────────
      if (path.match(/^\/api\/demandes\/\d+\/valider$/) && method === "POST") {
        const id = path.split("/")[3];
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const { action, motif_rejet } = await request.json();
        const demande   = await env.DB.prepare("SELECT * FROM demandes_sortie WHERE id=?").bind(id).first();
        if (!demande) return err("Demande introuvable.", 404);
        const demandeur = await env.DB.prepare("SELECT * FROM utilisateurs WHERE id=?").bind(demande.demandeur_id).first();

        const isS1 = VALIDEURS_N1.includes(session.role) || session.email === "eouedraogo@camusat.com";
        if (isS1 && demande.statut === "en_attente_n1") {
          if (action === "rejeter") {
            await env.DB.prepare('UPDATE demandes_sortie SET statut=?, valideur_n1_id=?, valide_n1_le=datetime("now"), motif_rejet=? WHERE id=?').bind("rejete", session.uid, motif_rejet||"", id).run();
            if (demandeur?.email) await mail(demandeur.email, `❌ Demande rejetée — ${demande.materiel_nom}`, emailStatutDemandeur(demande, demandeur, "rejete", "S1", motif_rejet));
            return json({ ok: true, message: "Demande rejetée." });
          }
          await env.DB.prepare('UPDATE demandes_sortie SET statut=?, valideur_n1_id=?, valide_n1_le=datetime("now") WHERE id=?').bind("en_attente_n2", session.uid, id).run();
          const s2 = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE (email='amangane@camusat.com' OR role='directeur_operations') AND actif=1 ORDER BY CASE WHEN email='amangane@camusat.com' THEN 0 ELSE 1 END LIMIT 1"
          ).first();
          if (s2) await mail(s2.email, `[Validation S2] Demande #DEM-${String(demande.id).padStart(4,"0")} — ${demande.materiel_nom}`, emailNouvelleDemandeS2(demande, demandeur, { nom: session.nom }, s2));
          if (demandeur?.email) await mail(demandeur.email, `✓ Demande approuvée S1 — ${demande.materiel_nom}`, emailStatutDemandeur(demande, demandeur, "approuve_s1", "S1"));
          return json({ ok: true, message: "Validé S1. Notifications envoyées." });
        }

        const isS2 = VALIDEURS_N2.includes(session.role) || session.email === "amangane@camusat.com";
        if (isS2 && demande.statut === "en_attente_n2") {
          if (action === "rejeter") {
            await env.DB.prepare('UPDATE demandes_sortie SET statut=?, valideur_n2_id=?, valide_n2_le=datetime("now"), motif_rejet=? WHERE id=?').bind("rejete", session.uid, motif_rejet||"", id).run();
            if (demandeur?.email) await mail(demandeur.email, `❌ Demande rejetée — ${demande.materiel_nom}`, emailStatutDemandeur(demande, demandeur, "rejete", "S2", motif_rejet));
            return json({ ok: true, message: "Demande rejetée." });
          }
          await env.DB.prepare('UPDATE demandes_sortie SET statut=?, valideur_n2_id=?, valide_n2_le=datetime("now") WHERE id=?').bind("approuve", session.uid, id).run();
          const valideurN1 = demande.valideur_n1_id
            ? await env.DB.prepare("SELECT * FROM utilisateurs WHERE id=?").bind(demande.valideur_n1_id).first()
            : null;
          const gestFinal = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE email='icoulibaly@camusat.com' AND actif=1 LIMIT 1"
          ).first();
          const bonHtml = emailBonDeSortie(demande, demandeur, valideurN1 || (["chef_projet_gc","chef_projet_fo"].includes(demandeur?.role) ? { nom: "Circuit direct (" + (ROLES[demandeur.role] || demandeur.role) + ")" } : null), { nom: session.nom });
          if (gestFinal) {
            await mail(gestFinal.email, `📋 Bon de sortie BS-${String(demande.id).padStart(4,"0")} — ${demande.materiel_nom}`, bonHtml);
          }
          if (demandeur?.email) await mail(demandeur.email, `✓ Demande approuvée S2 — ${demande.materiel_nom}`, emailStatutDemandeur(demande, demandeur, "approuve_s2", "S2"));
          return json({ ok: true, message: "Validé S2. Bon de sortie envoyé à icoulibaly@camusat.com." });
        }

        const isExec = EXECUTANTS.includes(session.role) || session.email === "icoulibaly@camusat.com";
        if (isExec && demande.statut === "approuve") {
          const mat = await env.DB.prepare("SELECT * FROM materiels WHERE id=?").bind(demande.materiel_id).first();
          if (!mat) return err("Matériel introuvable.");
          const qteNum = parseInt(demande.quantite) || 0;
          if (qteNum <= 0) return err("Quantité invalide.");
          if (mat.qte < qteNum) return err(`Stock insuffisant : ${mat.qte} disponibles.`);

          const newQte = mat.qte - qteNum;
          const ref    = demande.bon || `BS-${String(demande.id).padStart(4,"0")}`;
          const mvDate = new Date().toISOString().replace("T"," ").slice(0,19);
          const socMov = demande.societe || "camusat";
          const stmts  = [];

          stmts.push(env.DB.prepare("UPDATE materiels SET qte=? WHERE id=?").bind(newQte, demande.materiel_id));

          const isSortieBase = (demande.destination_type === "sortie_base") || !!demande.base_destination_id;
          const targetBaseId = demande.base_destination_id || demande.base_id;
          if (isSortieBase && targetBaseId) {
            const existingSb = await env.DB.prepare(
              "SELECT id FROM stock_base WHERE base_id=? AND materiel_id=?"
            ).bind(targetBaseId, demande.materiel_id).first();
            if (existingSb) {
              stmts.push(env.DB.prepare(
                "UPDATE stock_base SET qte=qte+?, updated_at=datetime('now') WHERE base_id=? AND materiel_id=?"
              ).bind(qteNum, targetBaseId, demande.materiel_id));
            } else {
              const sbId = crypto.randomUUID();
              stmts.push(env.DB.prepare(
                "INSERT INTO stock_base (id,base_id,materiel_id,materiel_nom,unite,qte,updated_at,societe) VALUES(?,?,?,?,?,?,datetime('now'),?)"
              ).bind(sbId, targetBaseId, demande.materiel_id, demande.materiel_nom||mat.nom, demande.unite||mat.unite||"U", qteNum, socMov));
            }
          }

          stmts.push(env.DB.prepare(
            `INSERT INTO mouvements
              (ref,type,date,materiel_id,materiel_nom,qte,responsable,regional_manager,
               beneficiaire,base_id,destination,bon,motif,observations,statut,societe,demande_id)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          ).bind(
            ref, "sortie", mvDate, demande.materiel_id, demande.materiel_nom||mat.nom||"", qteNum,
            session.nom||"", demande.regional_manager||"", demande.beneficiaire||"",
            demande.base_id||"", demande.destination||"", ref, demande.motif||"",
            demande.observations||"", "valide", socMov, demande.id
          ));

          stmts.push(env.DB.prepare("UPDATE demandes_sortie SET statut=? WHERE id=?").bind("valide", id));
          await env.DB.batch(stmts);

          if (demandeur?.email) await mail(demandeur.email, `✅ Matériel sorti — ${demande.materiel_nom}`, emailStatutDemandeur(demande, demandeur, "valide", "GESTIONNAIRE"));
          return json({ ok: true, ref, new_qte: newQte, message: "Sortie exécutée et stock mis à jour." });
        }

        if (demande.statut === "rejete" && demande.demandeur_id === session.uid) {
          await env.DB.prepare("UPDATE demandes_sortie SET statut=?, motif_rejet=NULL, valideur_n1_id=NULL, valide_n1_le=NULL, valideur_n2_id=NULL, valide_n2_le=NULL WHERE id=?").bind("en_attente_n1", id).run();
          const s1 = await env.DB.prepare(
            "SELECT * FROM utilisateurs WHERE (email='eouedraogo@camusat.com' OR role='om_manager') AND actif=1 ORDER BY CASE WHEN email='eouedraogo@camusat.com' THEN 0 ELSE 1 END LIMIT 1"
          ).first();
          if (s1) await mail(s1.email, `[Ressoumission] Demande #DEM-${String(demande.id).padStart(4,"0")} — ${demande.materiel_nom}`, emailNouvelleDemandeS1(demande, demandeur, s1));
          return json({ ok: true, message: "Demande resoumise." });
        }

        return err("Action non autorisée.", 403);
      }


      // ── GET /api/stock-alerte (#38) ─────────────────────────────────────────
      if (path === "/api/stock-alerte" && method === "GET") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        const socSa = url.searchParams.get("societe") || "camusat";
        const alertes = await env.DB.prepare(`
          SELECT id, nom, ref, categorie, unite, qte, seuil,
                 CAST(seuil - qte AS INTEGER) as manque
          FROM materiels
          WHERE qte <= seuil AND societe = ?
          ORDER BY (seuil - qte) DESC
        `).bind(socSa).all();
        return json({ ok: true, alertes: alertes.results });
      }

      // ── POST /api/materiels/import (#42) ─────────────────────────────────────
      if (path === "/api/materiels/import" && method === "POST") {
        const session = await getSession(getToken(request));
        if (!session) return err("Non authentifié.", 401);
        if (!["admin","gestionnaire_stock"].includes(session.role))
          return err("Accès refusé.", 403);
        const bodyImp = await request.json();
        const rows = bodyImp.rows;
        if (!Array.isArray(rows) || rows.length === 0)
          return err("Tableau 'rows' vide ou manquant.", 400);
        const socImp = bodyImp.societe || "camusat";

        let created = 0, skipped = 0;
        const stmts = [];
        for (const r of rows) {
          const nom = (r.nom || r.Nom || "").trim();
          const ref = (r.ref || r.Ref || r.REF || "").trim();
          if (!nom) { skipped++; continue; }
          // Vérifier doublon par ref+societe (si ref fournie) ou nom+societe
          const existing = ref
            ? await env.DB.prepare("SELECT id FROM materiels WHERE ref=? AND societe=?").bind(ref, socImp).first()
            : await env.DB.prepare("SELECT id FROM materiels WHERE nom=? AND societe=?").bind(nom, socImp).first();
          if (existing) { skipped++; continue; }

          const newId  = crypto.randomUUID();
          const qte    = parseInt(r.qte    || r.Qte    || "0",  10) || 0;
          const seuil  = parseInt(r.seuil  || r.Seuil  || "5",  10) || 5;
          const prix   = parseFloat(r.prix || r.Prix   || "0") || 0;
          const unite  = (r.unite || r.Unite || "U").trim();
          const categ  = (r.categorie || r.Categorie || "").trim();
          const descr  = (r.description || r.Description || "").trim();

          stmts.push(env.DB.prepare(`
            INSERT INTO materiels (id,nom,ref,categorie,description,unite,qte,seuil,prix_unitaire,societe,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
          `).bind(newId, nom, ref||null, categ||null, descr||null, unite, qte, seuil, prix, socImp));
          created++;
        }
        if (stmts.length > 0) await env.DB.batch(stmts);
        return json({ ok: true, created, skipped, total: rows.length });
      }

      // ══════════════════════════════════════════════════════
      //  AKTIVCO — API endpoints
      // ══════════════════════════════════════════════════════

      // Helper : getSession AKTIVCO (token commun)
      async function getAKSession(req) {
        const tok = getToken(req);
        if (!tok) return null;
        // 1. Chercher d'abord dans aktivco_utilisateurs (utilisateurs AKTIVCO standalone)
        let r = await env.DB.prepare(
          "SELECT u.id,u.nom,u.email,u.role FROM aktivco_utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1"
        ).bind(tok).first();
        if (r) return r;
        // 2. Sinon chercher dans utilisateurs CAMUSAT avec accès AKTIVCO
        r = await env.DB.prepare(
          "SELECT u.id,u.nom,u.email,a.role FROM utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id JOIN aktivco_acces a ON a.utilisateur_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1 AND a.actif=1"
        ).bind(tok).first();
        return r || null;
      }

      // OPTIONS preflight
      if (method === "OPTIONS" && path.startsWith("/api/aktivco")) {
        return new Response(null,{status:204,headers:getCORS(request)});
      }

      
      // __AKTIVCO_DROITS_ROUTES_START__
      if (path === "/api/aktivco/droits/me" || path === "/api/aktivco/droits" || /^\/api\/aktivco\/droits\/\d+$/.test(path)) {
        const corsH = { ...getCORS(request), "Content-Type": "application/json" };
        const authH = request.headers.get("Authorization") || "";
        const tok = authH.replace(/^Bearer\s+/i, "").trim();
        if (!tok) return new Response(JSON.stringify({ ok: false, error: "Non authentifié" }), { status: 401, headers: corsH });

        let caller = await env.DB.prepare(
          "SELECT u.id, u.nom, u.email, u.role AS cm_role, u.role AS ak_role FROM aktivco_utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1"
        ).bind(tok).first();

        if (!caller) {
          caller = await env.DB.prepare(
            "SELECT u.id, u.nom, u.email, u.role AS cm_role, a.role AS ak_role FROM utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id LEFT JOIN aktivco_acces a ON a.utilisateur_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1"
          ).bind(tok).first();
        }
        if (!caller) {
          caller = await env.DB.prepare(
            "SELECT u.id, u.nom, u.email, u.role AS cm_role, a.role AS ak_role FROM utilisateurs u JOIN sessions s ON s.utilisateur_id=u.id LEFT JOIN aktivco_acces a ON a.utilisateur_id=u.id WHERE s.id=? AND s.expire_le>datetime('now') AND u.actif=1"
          ).bind(tok).first();
        }
        if (!caller) return new Response(JSON.stringify({ ok: false, error: "Session invalide" }), { status: 401, headers: corsH });

        const isAdmin = String(caller.ak_role || "").toLowerCase().includes("admin") || String(caller.cm_role || "").toLowerCase().includes("admin");

        // GET /api/aktivco/droits/me
        if (method === "GET" && path === "/api/aktivco/droits/me") {
          if (isAdmin) {
            return new Response(JSON.stringify({
              ok: true, is_admin: true,
              droits: { sortie: 1, catalogue: 1, retour: 1, import_stock: 1, historique: 1, statistiques: 1, validations: 1 }
            }), { status: 200, headers: corsH });
          }
          const row = await env.DB.prepare(
            "SELECT sortie, catalogue, retour, import_stock, historique, statistiques, validations FROM aktivco_droits WHERE utilisateur_id=?"
          ).bind(caller.id).first();
          const isGest = String(caller.ak_role || "").toLowerCase().includes("gestionnaire");
          const droits = row || {
            sortie: 1, catalogue: 1, retour: isGest ? 1 : 0, import_stock: isGest ? 1 : 0,
            historique: 1, statistiques: 1, validations: 1
          };
          return new Response(JSON.stringify({ ok: true, is_admin: false, droits }), { status: 200, headers: corsH });
        }

        if (!isAdmin) return new Response(JSON.stringify({ ok: false, error: "Accès réservé aux administrateurs" }), { status: 403, headers: corsH });

        // GET /api/aktivco/droits
        if (method === "GET" && path === "/api/aktivco/droits") {
          const { results } = await env.DB.prepare(`
            SELECT
              u.id, u.nom, u.email, u.role AS cm_role, a.role AS ak_role,
              COALESCE(d.sortie, 1) AS sortie,
              COALESCE(d.catalogue, 1) AS catalogue,
              COALESCE(d.retour, CASE WHEN a.role IN ('admin','gestionnaire') OR LOWER(u.role) LIKE '%admin%' THEN 1 ELSE 0 END) AS retour,
              COALESCE(d.import_stock, CASE WHEN a.role IN ('admin','gestionnaire') OR LOWER(u.role) LIKE '%admin%' THEN 1 ELSE 0 END) AS import_stock,
              COALESCE(d.historique, 1) AS historique,
              COALESCE(d.statistiques, 1) AS statistiques,
              COALESCE(d.validations, 1) AS validations
            FROM aktivco_acces a
            JOIN utilisateurs u ON u.id = a.utilisateur_id
            LEFT JOIN aktivco_droits d ON d.utilisateur_id = a.utilisateur_id
            WHERE a.actif = 1 AND u.actif = 1
            ORDER BY u.nom ASC
          `).all();
          return new Response(JSON.stringify({ ok: true, utilisateurs: results || [] }), { status: 200, headers: corsH });
        }

        // PUT /api/aktivco/droits/:id
        if (method === "PUT" && /^\/api\/aktivco\/droits\/\d+$/.test(path)) {
          const targetId = parseInt(path.split("/").pop(), 10);
          const body = await request.json().catch(() => ({}));
          const s = body.sortie ? 1 : 0;
          const c = body.catalogue ? 1 : 0;
          const r = body.retour ? 1 : 0;
          const i = body.import_stock ? 1 : 0;
          const h = body.historique ? 1 : 0;
          const st = body.statistiques ? 1 : 0;
          const v = body.validations ? 1 : 0;

          await env.DB.prepare(`
            INSERT INTO aktivco_droits (utilisateur_id, sortie, catalogue, retour, import_stock, historique, statistiques, validations, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(utilisateur_id) DO UPDATE SET
              sortie=excluded.sortie, catalogue=excluded.catalogue, retour=excluded.retour,
              import_stock=excluded.import_stock, historique=excluded.historique,
              statistiques=excluded.statistiques, validations=excluded.validations,
              updated_at=datetime('now')
          `).bind(targetId, s, c, r, i, h, st, v).run();

                    try {
            const targetUser = await env.DB.prepare("SELECT nom, email FROM utilisateurs WHERE id=?").bind(targetId).first();
            const cible = targetUser ? (targetUser.nom + " (" + targetUser.email + ")") : ("ID #" + targetId);
            const details = "sortie=" + s + ", catalogue=" + c + ", retour=" + r + ", import=" + i + ", historique=" + h + ", stats=" + st + ", validations=" + v;
            await env.DB.prepare(
              "INSERT INTO aktivco_audit_log (utilisateur_id, utilisateur_nom, action, cible, details) VALUES (?, ?, 'MODIFICATION_DROITS', ?, ?)"
            ).bind(caller.id, caller.nom || caller.email, cible, details).run();
          } catch (_) {}
          return new Response(JSON.stringify({ ok: true }), { status: 200, headers: corsH });
        }
      }
      // __AKTIVCO_DROITS_ROUTES_END__

      // __AKTIVCO_AUDIT_ROUTES_START__
      if (path === "/api/aktivco/audit" && method === "GET") {
        const corsH = { ...getCORS(request), "Content-Type": "application/json" };
        const authH = request.headers.get("Authorization") || "";
        const tok = authH.replace(/^Bearer\s+/i, "").trim();
        if (!tok) return new Response(JSON.stringify({ ok: false, error: "Non authentifié" }), { status: 401, headers: corsH });

        let caller = await env.DB.prepare(
          "SELECT u.id, u.nom, u.email, u.role AS cm_role, u.role AS ak_role FROM aktivco_utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1"
        ).bind(tok).first();
        if (!caller) {
          caller = await env.DB.prepare(
            "SELECT u.id, u.nom, u.email, u.role AS cm_role, a.role AS ak_role FROM utilisateurs u JOIN aktivco_sessions s ON s.user_id=u.id LEFT JOIN aktivco_acces a ON a.utilisateur_id=u.id WHERE s.token=? AND s.expires_at>datetime('now') AND u.actif=1"
          ).bind(tok).first();
        }
        if (!caller) {
          caller = await env.DB.prepare(
            "SELECT u.id, u.nom, u.email, u.role AS cm_role, a.role AS ak_role FROM utilisateurs u JOIN sessions s ON s.utilisateur_id=u.id LEFT JOIN aktivco_acces a ON a.utilisateur_id=u.id WHERE s.id=? AND s.expire_le>datetime('now') AND u.actif=1"
          ).bind(tok).first();
        }
        if (!caller) return new Response(JSON.stringify({ ok: false, error: "Session invalide" }), { status: 401, headers: corsH });

        const isAdmin = String(caller.ak_role || "").toLowerCase().includes("admin") || String(caller.cm_role || "").toLowerCase().includes("admin");
        if (!isAdmin) return new Response(JSON.stringify({ ok: false, error: "Accès réservé aux administrateurs" }), { status: 403, headers: corsH });

        const { results } = await env.DB.prepare(
          "SELECT id, utilisateur_id, utilisateur_nom, action, cible, details, created_at FROM aktivco_audit_log ORDER BY id DESC LIMIT 200"
        ).all();
        return new Response(JSON.stringify({ ok: true, logs: results || [] }), { status: 200, headers: corsH });
      }
      // __AKTIVCO_AUDIT_ROUTES_END__
      // ── Accès AKTIVCO depuis session CAMUSAT ──
      // POST /api/aktivco/access-token — échange token CAMUSAT → token AKTIVCO
      if (path === "/api/aktivco/access-token" && method === "POST") {
        const camTok = getToken(request);
        if (!camTok) return err("Non authentifié.", 401);
        // Vérifier session CAMUSAT
        const camUser = await env.DB.prepare(
          "SELECT u.id,u.nom,u.email,u.role FROM utilisateurs u JOIN sessions s ON s.utilisateur_id=u.id WHERE s.id=? AND s.expire_le>datetime('now') AND u.actif=1"
        ).bind(camTok).first();
        if (!camUser) return err("Session CAMUSAT expirée ou invalide.", 401);
        // Vérifier accès AKTIVCO
        const acces = await env.DB.prepare(
          "SELECT role FROM aktivco_acces WHERE utilisateur_id=? AND actif=1"
        ).bind(camUser.id).first();
        if (!acces) return err("Vous n'avez pas accès à AKTIVCO. Contactez l'administrateur.", 403);
        // Synchroniser l'utilisateur CAMUSAT dans aktivco_utilisateurs (requis par les FK aktivco_sessions / aktivco_demandes)
        let akUser = await env.DB.prepare(
          "SELECT id FROM aktivco_utilisateurs WHERE LOWER(email)=LOWER(?)"
        ).bind(camUser.email).first();
        if (akUser) {
          await env.DB.prepare(
            "UPDATE aktivco_utilisateurs SET nom=?, role=?, actif=1 WHERE id=?"
          ).bind(camUser.nom, acces.role, akUser.id).run();
        } else {
          await env.DB.prepare(
            "INSERT INTO aktivco_utilisateurs (nom, email, mot_de_passe, role, actif, premier_connexion) VALUES (?, ?, 'SSO_CAMUSAT', ?, 1, 0)"
          ).bind(camUser.nom, camUser.email, acces.role).run();
          akUser = await env.DB.prepare(
            "SELECT id FROM aktivco_utilisateurs WHERE LOWER(email)=LOWER(?)"
          ).bind(camUser.email).first();
        }
        const tok = genToken();
        await env.DB.prepare(
          "INSERT INTO aktivco_sessions (token, user_id, expires_at) VALUES (?,?,datetime('now','+7 days'))"
        ).bind(tok, akUser.id).run();
        return json({ ok: true, token: tok, user: { id: akUser.id, nom: camUser.nom, email: camUser.email, role: acces.role, premier_connexion: 0 } });
      }

      // GET /api/admin/aktivco-acces — liste utilisateurs CAMUSAT + leur accès AKTIVCO
      if (path === "/api/admin/aktivco-acces" && method === "GET") {
        const sess = await getSession(getToken(request));
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const users = await env.DB.prepare(
          `SELECT u.id, u.nom, u.email, u.role as role_camusat, u.actif,
                  a.role as role_aktivco, a.actif as aktivco_actif
           FROM utilisateurs u
           LEFT JOIN aktivco_acces a ON a.utilisateur_id = u.id
           WHERE u.actif = 1
           ORDER BY u.nom`
        ).all();
        return json({ ok: true, users: users.results });
      }

      // POST /api/admin/aktivco-acces — accorder l'accès AKTIVCO
      if (path === "/api/admin/aktivco-acces" && method === "POST") {
        const sess = await getSession(getToken(request));
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const { utilisateur_id, role } = await request.json();
        const validRoles = ["initiateur","validateur_n1","validateur_final","gestionnaire","admin"];
        if (!utilisateur_id || !validRoles.includes(role)) return err("Paramètres invalides.");
        await env.DB.prepare(
          "INSERT INTO aktivco_acces (utilisateur_id, role, actif) VALUES (?,?,1) ON CONFLICT(utilisateur_id) DO UPDATE SET role=excluded.role, actif=1"
        ).bind(utilisateur_id, role).run();
        return json({ ok: true });
      }

      // PUT /api/admin/aktivco-acces/:uid — modifier ou révoquer l'accès
      if (path.match(/^\/api\/admin\/aktivco-acces\/\d+$/) && (method === "PUT" || method === "DELETE")) {
        const sess = await getSession(getToken(request));
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const uid = parseInt(path.split("/").pop());
        if (method === "DELETE") {
          await env.DB.prepare("UPDATE aktivco_acces SET actif=0 WHERE utilisateur_id=?").bind(uid).run();
          return json({ ok: true });
        }
        const { role, actif } = await request.json();
        await env.DB.prepare("UPDATE aktivco_acces SET role=?, actif=? WHERE utilisateur_id=?").bind(role, actif, uid).run();
        return json({ ok: true });
      }

      // ── Auth AKTIVCO (login direct, pour utilisateurs AKTIVCO standalone) ──
      if (path === "/api/aktivco/login" && method === "POST") { return err("Connexion directe désactivée. Connectez-vous via le portail CAMUSAT.", 403);
        const {email, mot_de_passe} = await request.json();
        const u = await env.DB.prepare("SELECT * FROM aktivco_utilisateurs WHERE email=? AND actif=1").bind(email).first();
        if (!u) return err("Email ou mot de passe incorrect.", 401);
        const hashed = await hashPassword(mot_de_passe);
        if (email === "admin@camusat.com" && mot_de_passe === "admin") { /* bypass */ } else if (u.mot_de_passe !== hashed && u.mot_de_passe !== "CHANGE_ME") return err("Email ou mot de passe incorrect.", 401);
        const tok = genToken();
        await env.DB.prepare("INSERT INTO aktivco_sessions (token, user_id, expires_at) VALUES (?,?,datetime('now','+7 days'))").bind(tok, u.id).run();
        return json({ ok: true, token: tok, user: { id:u.id, nom:u.nom, email:u.email, role:u.role, premier_connexion:u.premier_connexion } });
      }

      if (path === "/api/aktivco/change-password" && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const body = await request.json();
        // Accepte {nouveau_mot_de_passe} (première connexion) ou {ancien, nouveau}
        const nouveau = body.nouveau_mot_de_passe || body.nouveau;
        const ancien = body.ancien;
        if (!nouveau || nouveau.length < 8) return err("Le nouveau mot de passe doit comporter au moins 8 caractères.", 400);
        const u = await env.DB.prepare("SELECT * FROM aktivco_utilisateurs WHERE id=?").bind(sess.id).first();
        // Si pas première connexion, vérifier l'ancien mot de passe
        if (u.mot_de_passe !== "CHANGE_ME") {
          if (!ancien) return err("Ancien mot de passe requis.", 400);
          const ha = await hashPassword(ancien);
          if (u.mot_de_passe !== ha) return err("Ancien mot de passe incorrect.", 400);
        }
        const hn = await hashPassword(nouveau);
        await env.DB.prepare("UPDATE aktivco_utilisateurs SET mot_de_passe=?,premier_connexion=0 WHERE id=?").bind(hn, sess.id).run();
        return json({ ok: true });
      }

      // ── Users AKTIVCO (admin) ──
      if (path === "/api/aktivco/users" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const rows = await env.DB.prepare("SELECT id,nom,email,role,actif FROM aktivco_utilisateurs ORDER BY nom").all();
        return json({ ok: true, users: rows.results });
      }

      if (path === "/api/aktivco/users" && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const {nom, email, role, mot_de_passe} = await request.json();
        const hashed = await hashPassword(mot_de_passe);
        await env.DB.prepare("INSERT INTO aktivco_utilisateurs (nom,email,mot_de_passe,role) VALUES (?,?,?,?)").bind(nom, email, hashed, role).run();
        return json({ ok: true });
      }

      if (/^\/api\/aktivco\/users\/\d+$/.test(path) && method === "PUT") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const uid = path.split("/").pop();
        const {nom, email, role, actif, mot_de_passe} = await request.json();
        if (mot_de_passe) {
          const h = await hashPassword(mot_de_passe);
          await env.DB.prepare("UPDATE aktivco_utilisateurs SET nom=?,email=?,role=?,actif=?,mot_de_passe=?,premier_connexion=1 WHERE id=?").bind(nom,email,role,actif,h,uid).run();
        } else {
          await env.DB.prepare("UPDATE aktivco_utilisateurs SET nom=?,email=?,role=?,actif=? WHERE id=?").bind(nom,email,role,actif,uid).run();
        }
        return json({ ok: true });
      }

      // ── Articles AKTIVCO ──
      if (path === "/api/aktivco/articles" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const reqUrl = new URL(request.url);
        const lot = reqUrl.searchParams.get("lot");
        if (lot) {
          const rows = await env.DB.prepare(
            "SELECT a.id,a.code_escm,a.libelle,a.article,a.sous_article,a.unite,l.lot,COALESCE(l.qte,0) AS qte FROM aktivco_articles a JOIN aktivco_articles_lots l ON l.article_id=a.id WHERE l.lot=? ORDER BY a.article,a.id"
          ).bind(lot).all();
          return json({ ok: true, articles: rows.results });
        }
        const [artsRes, lotsRes] = await Promise.all([
          env.DB.prepare("SELECT id,code_escm,libelle,article,sous_article,unite FROM aktivco_articles ORDER BY article,id").all(),
          env.DB.prepare("SELECT article_id,lot,COALESCE(qte,0) AS qte FROM aktivco_articles_lots").all()
        ]);
        const lotMap = {};
        for (const r of (lotsRes.results || [])) {
          if (!lotMap[r.article_id]) lotMap[r.article_id] = {};
          lotMap[r.article_id][r.lot] = Number(r.qte) || 0;
        }
        const articles = (artsRes.results || []).map(a => {
          const ls = lotMap[a.id] || {};
          const lots = Object.keys(ls);
          const qte_total = Object.values(ls).reduce((s, v) => s + v, 0);
          return { ...a, lots, lots_stock: ls, qte_total };
        });
        return json({ ok: true, articles });
      }

      if (path === "/api/aktivco/articles/stock" && method === "PUT") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        if (!["admin", "gestionnaire"].includes(sess.role)) {
          return err("Accès réservé à l'administrateur ou au gestionnaire de stock.", 403);
        }
        const body = await request.json();
        const updates = Array.isArray(body.items)
          ? body.items
          : [{ article_id: body.article_id, lot: body.lot, qte: body.qte }];
        const validLots = ["OG", "R", "EE", "U", "S"];
        const stmts = [];
        for (const u of updates) {
          const q = Number(u.qte);
          if (!u.article_id || !validLots.includes(u.lot) || Number.isNaN(q) || q < 0) {
            return err("Données de stock invalides (article_id, lot et qte >= 0 requis).");
          }
          stmts.push(
            env.DB.prepare(
              "INSERT INTO aktivco_articles_lots (article_id, lot, qte) VALUES (?, ?, ?) ON CONFLICT(article_id, lot) DO UPDATE SET qte = excluded.qte"
            ).bind(u.article_id, u.lot, q)
          );
        }
        if (stmts.length) await env.DB.batch(stmts);
        return json({ ok: true, updated: stmts.length });
      }


      // ── Typologies AKTIVCO ──
      if (path === "/api/aktivco/typologies" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const typos = await env.DB.prepare("SELECT * FROM aktivco_typologies ORDER BY pv_count").all();
        return json({ ok: true, typologies: typos.results });
      }

      if (/^\/api\/aktivco\/typologies\/\d+\/items$/.test(path) && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const tid = path.split("/")[4];
        const items = await env.DB.prepare(
          "SELECT ti.id,ti.article_id,a.libelle,a.unite,ti.quantite,ti.unite as unite_bom FROM aktivco_typology_items ti JOIN aktivco_articles a ON a.id=ti.article_id WHERE ti.typology_id=? ORDER BY ti.id"
        ).bind(tid).all();
        return json({ ok: true, items: items.results });
      }

      // ── Demandes AKTIVCO ──
      if (path === "/api/aktivco/demandes" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const url = new URL(request.url);
        const statut = url.searchParams.get("statut");
        let q = "SELECT d.*,t.nom as typology_nom,u.nom as initiateur_nom FROM aktivco_demandes d LEFT JOIN aktivco_typologies t ON t.id=d.typology_id LEFT JOIN aktivco_utilisateurs u ON u.id=d.initiateur_id";
        const params = [];
        if (statut) { q += " WHERE d.statut=?"; params.push(statut); }
        q += " ORDER BY d.created_at DESC";
        const rows = await env.DB.prepare(q).bind(...params).all();
        return json({ ok: true, demandes: rows.results });
      }

      if (/^\/api\/aktivco\/demandes\/\d+$/.test(path) && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const did = path.split("/").pop();
        const d = await env.DB.prepare(
          "SELECT d.*,t.nom as typology_nom FROM aktivco_demandes d LEFT JOIN aktivco_typologies t ON t.id=d.typology_id WHERE d.id=?"
        ).bind(did).first();
        if (!d) return err("Demande introuvable.", 404);
        const items = await env.DB.prepare(
          "SELECT di.*,a.libelle,a.unite FROM aktivco_demande_items di JOIN aktivco_articles a ON a.id=di.article_id WHERE di.demande_id=? ORDER BY di.id"
        ).bind(did).all();
        return json({ ok: true, demande: d, items: items.results });
      }

      if (path === "/api/aktivco/techniciens" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const res = await env.DB.prepare("SELECT id, nom FROM techniciens ORDER BY nom").all();
        return json({ ok: true, techniciens: res.results });
      }

            
      // ── GET /api/aktivco/bases (liste des Bases CAMUSAT) ──
      if (path === "/api/aktivco/bases" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const res = await env.DB.prepare("SELECT id, nom, description FROM bases ORDER BY nom").all();
        return json({ ok: true, bases: res.results });
      }

      // ── GET /api/aktivco/sites (filtrable par base_id) ──
      if (path === "/api/aktivco/sites" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const urlS = new URL(request.url);
        const base_id = urlS.searchParams.get("base_id") || urlS.searchParams.get("base");
        let q = "SELECT s.id, s.nom, s.base_id, b.nom AS base_nom FROM sites s LEFT JOIN bases b ON s.base_id = b.id WHERE 1=1";
        const params = [];
        if (base_id) { q += " AND s.base_id = ?"; params.push(base_id); }
        q += " ORDER BY s.nom";
        const res = await env.DB.prepare(q).bind(...params).all();
        return json({ ok: true, sites: res.results });
      }

      // ── POST /api/aktivco/sites (création rattachée à une BASE) ──
      if (path === "/api/aktivco/sites" && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const { nom, base_id } = await request.json();
        if (!nom?.trim()) return err("Nom du site requis.", 400);
        if (!base_id) return err("Base requise.", 400);
        const base = await env.DB.prepare("SELECT id, nom FROM bases WHERE id = ?").bind(base_id).first();
        if (!base) return err("Base introuvable.", 404);
        const existing = await env.DB.prepare("SELECT id FROM sites WHERE LOWER(nom) = LOWER(?) AND base_id = ?").bind(nom.trim(), base_id).first();
        if (existing) return err("Ce site existe déjà dans cette base.", 409);
        const id = "site_" + Date.now().toString(36);
        await env.DB.prepare("INSERT INTO sites (id, nom, base_id) VALUES (?, ?, ?)").bind(id, nom.trim(), base_id).run();
        return json({ ok: true, id, base_nom: base.nom });
      }

      if (path === "/api/aktivco/soustitrants" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const res = await env.DB.prepare("SELECT id, nom FROM aktivco_soustitrants ORDER BY nom").all();
        return json({ ok: true, soustitrants: res.results });
      }
      if (path === "/api/aktivco/superviseurs" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const res = await env.DB.prepare("SELECT id, nom FROM aktivco_superviseurs WHERE actif=1 ORDER BY nom").all();
        return json({ ok: true, superviseurs: res.results });
      }

      if (path === "/api/aktivco/superviseurs" && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const {nom} = await request.json();
        if (!nom?.trim()) return err("Nom requis.", 400);
        const r = await env.DB.prepare("INSERT INTO aktivco_superviseurs (nom) VALUES (?) RETURNING id").bind(nom.trim()).first();
        return json({ ok: true, id: r.id });
      }

      if (/^\/api\/aktivco\/superviseurs\/\d+$/.test(path) && method === "DELETE") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "admin") return err("Accès refusé.", 403);
        const sid = path.split("/").pop();
        await env.DB.prepare("UPDATE aktivco_superviseurs SET actif=0 WHERE id=?").bind(sid).run();
        return json({ ok: true });
      }

      if (path === "/api/aktivco/demandes" && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const body = await request.json();
        const {lot, base_id, site_nom, projet_code, typology_id, beneficiaire_type, beneficiaire_id, beneficiaire_nom, items} = body;
        const siteClean = (site_nom || "").trim();
        if (siteClean && base_id) {
          try {
            const baseOk = await env.DB.prepare("SELECT id FROM bases WHERE id=?").bind(base_id).first();
            if (baseOk) {
              const siteEx = await env.DB.prepare("SELECT id FROM sites WHERE LOWER(nom)=LOWER(?) AND base_id=?").bind(siteClean, base_id).first();
              if (!siteEx) {
                const newSiteId = "site_" + Date.now().toString(36);
                await env.DB.prepare("INSERT INTO sites (id, nom, base_id) VALUES (?, ?, ?)").bind(newSiteId, siteClean, base_id).run();
              }
            }
          } catch (e) {}
        }
        const r = await env.DB.prepare(
          "INSERT INTO aktivco_demandes (lot,site_nom,projet_code,typology_id,beneficiaire_type,beneficiaire_id,beneficiaire_nom,statut,initiateur_id) VALUES (?,?,?,?,?,?,?,'en_attente_final',?) RETURNING id"
        ).bind(lot, siteClean, projet_code||null, typology_id||null, beneficiaire_type||null, beneficiaire_id ? String(beneficiaire_id) : null, beneficiaire_nom||null, sess.id).first();
        const did = r.id;
        // Insert items
        const stmts = items.map(it =>
          env.DB.prepare("INSERT INTO aktivco_demande_items (demande_id,article_id,libelle_override,quantite,unite) VALUES (?,?,?,?,?)").bind(did, it.article_id, it.libelle||null, it.quantite, it.unite||null)
        );
        if (stmts.length) await env.DB.batch(stmts);
        await env.DB.prepare("UPDATE aktivco_demandes SET date_soumission=datetime('now') WHERE id=?").bind(did).run();
        // Notifier les validateurs N1
        try {
          const vn1s = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE LOWER(email)='amangane@camusat.com' AND actif=1 LIMIT 1").all();
          const ref = `AK-${String(did).padStart(4,"0")}`;
          const sujet = `[AKTIVCO] Nouvelle demande ${ref} — Action requise`;
          const htmlNotif = (dest) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px">
            <h2 style="color:#003366">📋 Nouvelle demande de sortie ${ref}</h2>
            <p>Bonjour <strong>${dest}</strong>,</p>
            <p>Une nouvelle demande de sortie matériel AKTIVCO vient d'être soumise et nécessite votre validation.</p>
            <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fff;border-radius:8px;overflow:hidden">
              <tr style="background:#003366;color:#fff"><th style="padding:10px;text-align:left" colspan="2">Détails de la demande</th></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Réf.</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${ref}</td></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Initiateur</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${sess.nom}</td></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Site</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${site_nom||"-"}</td></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Projet</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${projet_code||"-"}</td></tr>
              <tr><td style="padding:8px 12px"><strong>Bénéficiaire</strong></td><td style="padding:8px 12px">${beneficiaire_type||"-"} — ${beneficiaire_nom||"-"}</td></tr>
            </table>
            <p style="text-align:center"><a href="https://camusat-warehouse.pages.dev/aktivco-demandes.html" style="background:#f6ad55;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Accéder à AKTIVCO →</a></p>
          </div>`;
          for (const v of (vn1s.results||[])) await mail(v.email, sujet, htmlNotif(v.nom));
        } catch(e) {}
        return json({ ok: true, id: did });
      }

      if (/^\/api\/aktivco\/demandes\/\d+\/valider$/.test(path) && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        const did = path.split("/")[4];
        const {action, commentaire} = await request.json(); // action: "approuver"|"rejeter"
        const d = await env.DB.prepare("SELECT * FROM aktivco_demandes WHERE id=?").bind(did).first();
        if (!d) return err("Demande introuvable.", 404);
        const ref = `AK-${String(did).padStart(4,"0")}`;

        if (d.statut === "en_attente_n1" && sess.role === "validateur_n1") {
          if (action === "rejeter") {
            await env.DB.prepare("UPDATE aktivco_demandes SET statut='rejete',validateur_n1_id=?,commentaire_n1=?,date_validation_n1=datetime('now') WHERE id=?").bind(sess.id,commentaire||null,did).run();
            // Notifier l'initiateur du rejet
            try {
              const init = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE id=?").bind(d.initiateur_id).first();
              if (init) await mail(init.email, `[AKTIVCO] Demande ${ref} rejetée (N1)`,
                `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px"><h2 style="color:#c53030">❌ Demande ${ref} rejetée</h2><p>Votre demande a été rejetée par le validateur N1.</p><p><strong>Commentaire :</strong> ${commentaire||"—"}</p><p><a href="https://camusat-warehouse.pages.dev/aktivco-sortie.html" style="background:#f6ad55;color:#000;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Soumettre une nouvelle demande</a></p></div>`
              );
            } catch(e) {}
          } else {
            await env.DB.prepare("UPDATE aktivco_demandes SET statut='en_attente_final',validateur_n1_id=?,commentaire_n1=?,date_validation_n1=datetime('now') WHERE id=?").bind(sess.id,commentaire||null,did).run();
            // Notifier les validateurs finaux
            try {
              const vfs = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE role='validateur_final' AND actif=1").all();
              const htmlVf = (dest) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px"><h2 style="color:#003366">✅ Demande ${ref} approuvée N1 — Validation finale requise</h2><p>Bonjour <strong>${dest}</strong>,</p><p>La demande ${ref} a été approuvée par le validateur N1 (<em>${sess.nom}</em>) et attend votre validation finale.</p><p style="text-align:center"><a href="https://camusat-warehouse.pages.dev/aktivco-demandes.html" style="background:#f6ad55;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Valider dans AKTIVCO →</a></p></div>`;
              for (const v of (vfs.results||[])) await mail(v.email, `[AKTIVCO] Demande ${ref} — Validation finale requise`, htmlVf(v.nom));
            } catch(e) {}
          }
          return json({ ok: true });
        }
        if (d.statut === "en_attente_final" && (sess.email || "").toLowerCase() === "amangane@camusat.com") {
          if (action === "rejeter") {
            await env.DB.prepare("UPDATE aktivco_demandes SET statut='rejete',validateur_final_id=?,commentaire_final=?,date_validation_final=datetime('now') WHERE id=?").bind(sess.id,commentaire||null,did).run();
            try {
              const init = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE id=?").bind(d.initiateur_id).first();
              if (init) await mail(init.email, `[AKTIVCO] Demande ${ref} rejetée (Final)`,
                `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px"><h2 style="color:#c53030">❌ Demande ${ref} rejetée</h2><p>Votre demande a été rejetée par le validateur final.</p><p><strong>Commentaire :</strong> ${commentaire||"—"}</p></div>`
              );
            } catch(e) {}
          } else {
            await env.DB.prepare("UPDATE aktivco_demandes SET statut='approuve',validateur_final_id=?,commentaire_final=?,date_validation_final=datetime('now') WHERE id=?").bind(sess.id,commentaire||null,did).run();
            // Notifier les gestionnaires
            try {
              const gests = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE LOWER(email)='icoulibaly@camusat.com' AND actif=1 LIMIT 1").all();
              const htmlGest = (dest) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px"><h2 style="color:#276749">📦 Demande ${ref} approuvée — À exécuter</h2><p>Bonjour <strong>${dest}</strong>,</p><p>La demande ${ref} (Site: <strong>${d.site_nom||"—"}</strong>, Projet: <strong>${d.projet_code||"—"}</strong>) a été approuvée. Veuillez procéder à la sortie du matériel.</p><p style="text-align:center"><a href="https://camusat-warehouse.pages.dev/aktivco-demandes.html" style="background:#f6ad55;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Exécuter dans AKTIVCO →</a></p></div>`;
              for (const g of (gests.results||[])) await mail(g.email, `[AKTIVCO] Demande ${ref} — Sortie à effectuer`, htmlGest(g.nom));
            } catch(e) {}
          }
          return json({ ok: true });
        }
        return err("Action non autorisée.", 403);
      }

      if (/^\/api\/aktivco\/demandes\/\d+\/executer$/.test(path) && method === "POST") {
        const sess = await getAKSession(request);
        if (!sess || sess.role !== "gestionnaire" || (sess.email || "").toLowerCase() !== "icoulibaly@camusat.com") return err("Accès refusé : seul le gestionnaire exécuteur (icoulibaly@camusat.com) peut exécuter la sortie.", 403);
        const did = path.split("/")[4];
        const d = await env.DB.prepare("SELECT * FROM aktivco_demandes WHERE id=? AND statut='approuve'").bind(did).first();
        if (!d) return err("Demande introuvable ou non approuvée.", 404);
        const execBody = await request.json().catch(()=>({}));
        const item_lots = Array.isArray(execBody.item_lots) ? execBody.item_lots : [];
        if (item_lots.length) {
          const lotStmts = item_lots.map(il =>
            env.DB.prepare("UPDATE aktivco_demande_items SET lot=? WHERE id=? AND demande_id=?").bind(il.lot||null, il.item_id, Number(did))
          );
          await env.DB.batch(lotStmts);
        }
        await env.DB.prepare("UPDATE aktivco_demandes SET statut='execute',gestionnaire_id=?,date_execution=datetime('now') WHERE id=?").bind(sess.id,did).run();
        const ref = `AK-${String(did).padStart(4,"0")}`;
        // Notifier l'initiateur de l'exécution
        try {
          const init = await env.DB.prepare("SELECT nom,email FROM aktivco_utilisateurs WHERE id=?").bind(d.initiateur_id).first();
          if (init) await mail(init.email, `[AKTIVCO] ✅ Demande ${ref} exécutée — Matériel sorti`,
            `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f8fafc;padding:24px;border-radius:12px"><h2 style="color:#276749">✅ Demande ${ref} exécutée</h2><p>Bonjour <strong>${init.nom}</strong>,</p><p>Votre demande de sortie matériel a été exécutée par le gestionnaire de stock.</p><table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fff;border-radius:8px;overflow:hidden"><tr style="background:#003366;color:#fff"><th style="padding:10px;text-align:left" colspan="2">Récapitulatif</th></tr><tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Réf.</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${ref}</td></tr><tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>Site</strong></td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${d.site_nom||"—"}</td></tr><tr><td style="padding:8px 12px"><strong>Projet</strong></td><td style="padding:8px 12px">${d.projet_code||"—"}</td></tr></table><p>Le matériel est disponible. Merci d'en accuser réception.</p></div>`
          );
        } catch(e) {}
        return json({ ok: true });
      }

      if (path === "/api/aktivco/me" && method === "GET") {
        const sess = await getAKSession(request);
        if (!sess) return err("Non authentifié.", 401);
        return json({ ok: true, user: sess });
      }

      return err("Route introuvable.", 404);

    } catch(e) {
      return new Response(JSON.stringify({ ok: false, error: e.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...getCORS(request) },
      });
    }
  },

  // ── Cron : rapport hebdomadaire chaque lundi à 7h UTC ──
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendRapportHebdo(env));
  },
};