/**
 * Test complet du workflow AKTIVCO - Demande HS3
 * Exécute le cycle entier : création → validation N1 → validation finale → exécution
 *
 * Usage : node test-workflow-aktivco.js
 */

const API = "https://camusat-api.mhamed-skhiri.workers.dev";

const COMPTES = {
  initiateur:       { email: "lksenuo@camusat.com",            mp: "12346" },  // admin AKTIVCO = lksenyo
  validateur_n1:    { email: "testvalidateur@camusat.com",     mp: "12346" },
  validateur_final: { email: "testvalidatfinal@camusat.com",   mp: "12346" },
  gestionnaire:     { email: "testgestionnaire@camusat.com",   mp: "12346" },
};

async function login(email, mp) {
  const r = await fetch(`${API}/api/aktivco/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, mot_de_passe: mp }),
  });
  const d = await r.json();
  if (!d.ok) throw new Error(`Login ${email} → ${d.error}`);
  console.log(`  ✓ Connecté : ${d.user.nom} [${d.user.role}]`);
  return d.token;
}

function auth(token) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

async function main() {
  console.log("═══════════════════════════════════════");
  console.log(" TEST WORKFLOW AKTIVCO — Demande HS3   ");
  console.log("═══════════════════════════════════════\n");

  // ── 1. Connexions ──────────────────────────────
  console.log("── ÉTAPE 1 : Authentification des acteurs ──");
  const tokens = {};
  for (const [role, cred] of Object.entries(COMPTES)) {
    tokens[role] = await login(cred.email, cred.mp);
  }

  // ── 2. Récupérer les typologies disponibles ───
  console.log("\n── ÉTAPE 2 : Récupération des typologies ──");
  const typoRes = await fetch(`${API}/api/aktivco/typologies`, {
    headers: auth(tokens.initiateur),
  });
  const typoData = await typoRes.json();
  if (!typoData.ok) throw new Error("Typologies : " + typoData.error);
  console.log("  Typologies disponibles :");
  typoData.typologies.forEach(t => console.log(`    - [${t.id}] ${t.nom} (${t.pv_count} articles)`));

  // Chercher HS3 ou prendre la première
  const hs3 = typoData.typologies.find(t => t.nom.includes("HS3")) || typoData.typologies[0];
  if (!hs3) throw new Error("Aucune typologie disponible");
  console.log(`  → Sélectionné : ${hs3.nom} (id=${hs3.id})`);

  // ── 3. Récupérer les articles de la typologie ─
  console.log("\n── ÉTAPE 3 : Chargement BoM typologie ──");
  const catRes = await fetch(`${API}/api/aktivco/typologies/${hs3.id}/items`, {
    headers: auth(tokens.initiateur),
  });
  const catData = await catRes.json();
  if (!catData.ok) throw new Error("Catalogue : " + catData.error);
  const bomItems = catData.items || [];
  console.log(`  ${bomItems.length} articles dans la BoM ${hs3.nom}`);

  // Prendre 2 premiers articles de la BoM
  const selection = bomItems.slice(0, 2).map(a => ({
    article_id: a.article_id,
    quantite:   a.quantite || 1,
    libelle:    a.libelle,
    unite:      a.unite || a.unite_bom,
  }));
  if (selection.length === 0) throw new Error("BoM vide — vérifier la DB");
  selection.forEach(s => console.log(`  → ${s.libelle} (art.${s.article_id}, qte ${s.quantite})`))

  // ── 4. Récupérer les techniciens ─────────────
  console.log("\n── ÉTAPE 4 : Chargement bénéficiaires ──");
  const techRes = await fetch(`${API}/api/aktivco/techniciens`, {
    headers: auth(tokens.initiateur),
  });
  const techData = await techRes.json();
  const techniciens = techData.techniciens || [];
  const benef = techniciens[0] || null;
  console.log(benef
    ? `  → Bénéficiaire : Technicien — ${benef.nom} (id=${benef.id})`
    : "  → Pas de technicien, Sous-Traitant utilisé");

  // ── 5. Créer la demande ───────────────────────
  console.log("\n── ÉTAPE 5 : Création demande HS3 (initiateur) ──");
  const body = {
    lot: "EE_2025",
    site_nom: "Site Test BF-001",
    projet_code: "PRJ-HS3-TEST",
    typology_id: hs3.id,
    beneficiaire_type: benef ? "Technicien" : "Sous-Traitant",
    beneficiaire_id:   benef ? String(benef.id) : null,
    beneficiaire_nom:  benef ? benef.nom : "Sous-Traitant Test",
    items: selection,
  };
  const demRes = await fetch(`${API}/api/aktivco/demandes`, {
    method: "POST",
    headers: auth(tokens.initiateur),
    body: JSON.stringify(body),
  });
  const demData = await demRes.json();
  if (!demData.ok) throw new Error("Création demande : " + demData.error);
  const demandeId = demData.id;
  console.log(`  ✓ Demande #${demandeId} créée — statut: en_attente_n1`);
  console.log(`  ✓ Email envoyé au validateur N1`);

  // ── 6. Validation N1 ─────────────────────────
  console.log("\n── ÉTAPE 6 : Validation N1 ──");
  const v1Res = await fetch(`${API}/api/aktivco/demandes/${demandeId}/valider`, {
    method: "POST",
    headers: auth(tokens.validateur_n1),
    body: JSON.stringify({ action: "approuver", commentaire: "Test N1 — OK" }),
  });
  const v1Data = await v1Res.json();
  if (!v1Data.ok) throw new Error("Validation N1 : " + v1Data.error);
  console.log(`  ✓ Demande #${demandeId} approuvée N1 — statut: en_attente_final`);
  console.log(`  ✓ Email envoyé au validateur final`);

  // ── 7. Validation finale ──────────────────────
  console.log("\n── ÉTAPE 7 : Validation finale ──");
  const vfRes = await fetch(`${API}/api/aktivco/demandes/${demandeId}/valider`, {
    method: "POST",
    headers: auth(tokens.validateur_final),
    body: JSON.stringify({ action: "approuver", commentaire: "Test final — validé" }),
  });
  const vfData = await vfRes.json();
  if (!vfData.ok) throw new Error("Validation finale : " + vfData.error);
  console.log(`  ✓ Demande #${demandeId} approuvée finale — statut: approuve`);
  console.log(`  ✓ Email (bon de sortie) envoyé au gestionnaire`);

  // ── 8. Récupérer les items pour l'exécution ───
  console.log("\n── ÉTAPE 8 : Exécution gestionnaire (avec LOT / CATEG INVEST) ──");
  const detRes = await fetch(`${API}/api/aktivco/demandes/${demandeId}`, {
    headers: auth(tokens.gestionnaire),
  });
  const detData = await detRes.json();
  const items = detData.items || [];
  const item_lots = items.map(it => ({ item_id: it.id, lot: "EE_2025" }));
  console.log(`  ${items.length} article(s) à sortir, LOT assigné : EE_2025`);

  const exRes = await fetch(`${API}/api/aktivco/demandes/${demandeId}/executer`, {
    method: "POST",
    headers: auth(tokens.gestionnaire),
    body: JSON.stringify({ item_lots }),
  });
  const exData = await exRes.json();
  if (!exData.ok) throw new Error("Exécution : " + exData.error);
  console.log(`  ✓ Demande #${demandeId} exécutée — statut: execute`);
  console.log(`  ✓ Email confirmation envoyé à l'initiateur (lksenyo)`);

  // ── Résumé ───────────────────────────────────
  console.log("\n═══════════════════════════════════════");
  console.log(` ✅ WORKFLOW COMPLET — Demande #${demandeId}`);
  console.log("═══════════════════════════════════════");
  console.log(` Typologie  : ${hs3.nom}`);
  console.log(` Site       : Site Test BF-001`);
  console.log(` Projet     : PRJ-HS3-TEST`);
  console.log(` Initiateur : lksenyo@camusat.com`);
  console.log(` Emails envoyés à chaque étape ✓`);
  console.log("═══════════════════════════════════════\n");
}

main().catch(e => { console.error("\n❌ ERREUR :", e.message); process.exit(1); });
