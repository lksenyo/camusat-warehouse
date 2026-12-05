localStorage.setItem('camusat_theme','light'); localStorage.setItem('aktivco_theme','light'); document.documentElement.setAttribute('data-theme','light');
// ═══════════════════════════════════════════
//  CAMUSAT BF — app.js  (utilitaires communs)
// ═══════════════════════════════════════════

// ─── Fallback sécurisé si data.js n'est pas chargé ──
if (typeof getAlertes === 'undefined') {
  function getAlertes() {
    if (typeof CAMUSAT_DATA === 'undefined') return [];
    return (CAMUSAT_DATA.materiels || []).filter(m => (m.qte || 0) <= (m.seuil || 2));
  }
}

// ─── Sidebar active link ─────────────────
function setSidebarActive() {
  const page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.sb-item').forEach(el => {
    el.classList.remove('active');
    if (el.getAttribute('href') === page) el.classList.add('active');
  });
}
document.addEventListener('DOMContentLoaded', setSidebarActive);

// ─── Sidebar badge alertes ────────────────
function updateAlerteBadge() {
  const alertes = getAlertes();
  const badge = document.getElementById('badge-alertes');
  if (badge) {
    badge.textContent = alertes.length;
    badge.style.display = alertes.length ? 'inline-block' : 'none';
  }
}

// ─── Toggle thème dark/light ──────────────────────
function initTheme() {
  const saved = 'light';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeIcon();
}
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = 'light';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('camusat_theme', next);
  updateThemeIcon();
}
function updateThemeIcon() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.querySelectorAll('.theme-toggle i').forEach(i => {
    i.className = isDark ? 'ti ti-sun' : 'ti ti-moon';
  });
}
initTheme();

// ─── Toast notifications ──────────────────
function showToast(msg, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: 'ti-circle-check', error: 'ti-alert-circle', warning: 'ti-alert-triangle' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<i class="ti ${icons[type] || icons.success}"></i><span>${msg}</span>`;
  container.appendChild(toast);
  requestAnimationFrame(() => { requestAnimationFrame(() => { toast.classList.add('show'); }); });
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 400); }, 3500);
}

// ─── Format date ──────────────────────────
function fmt(iso) { return formatDate(iso); }
function fmtShort(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("fr-FR", { day:"2-digit", month:"short" })
    + " " + d.toLocaleTimeString("fr-FR", { hour:"2-digit", minute:"2-digit" });
}

// ─── Topbar HTML commun ───────────────────
function renderTopbar(title, sub, actions = '') {
  return `
  <div class="stripe"></div>
  <header class="topbar">
    <div>
      <div class="topbar-title">${title}</div>
      <div class="topbar-sub">${sub}</div>
    </div>
    <div class="topbar-right">
      <button class="btn-icon" id="notif-btn" title="Notifications" onclick="window.location.href='historique.html'"><i class="ti ti-bell"></i></button>
      ${actions}
    </div>
  </header>`;
}

// ─── Numéro de mouvement auto ─────────────
function nextMvRef() {
  const nums = CAMUSAT_DATA.mouvements.map(m => parseInt(m.ref.replace('#MV-',''))).filter(Boolean);
  const next = nums.length ? Math.max(...nums) + 1 : 1;
  return '#MV-' + String(next).padStart(4, '0');
}

// ─── Date aujourd'hui ISO ─────────────────
function nowISO() { return new Date().toISOString(); }
function todayLabel() {
  return new Date().toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' }) + ' · Ouagadougou, BF';
}

// ─── Utilitaire anti-XSS : échapper les caractères HTML ─
function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Auth helpers ─────────────────────────────
// ⚠️  MIGRATION : remplacez par l'URL de votre serveur FastAPI
// Exemple : 'https://api.camusatbf.com' ou 'http://IP_SERVEUR:8000'
const API_URL = 'https://camusat-api.mhamed-skhiri.workers.dev';

function getToken() { return localStorage.getItem('camusat_token'); }
function getCurrentUser() { return JSON.parse(localStorage.getItem('camusat_user') || 'null'); }
function getSociete() { return localStorage.getItem('camusat_societe') || 'camusat'; }

function requireAuth() {
  const token = getToken();
  const user  = getCurrentUser();
  if (!token || !user) { window.location.href = 'login.html'; return null; }
  startSessionWatcher();   // démarrer la surveillance d'expiration (#40)
  return user;
}

// Appelé quand le serveur retourne 401 — vide le localStorage pour éviter la boucle login
function handleUnauthorized() {
  localStorage.removeItem('camusat_token');
  localStorage.removeItem('camusat_user');
  window.location.href = 'login.html';
}

// Wrapper fetch sécurisé — gère le 401 et les erreurs réseau sans boucle
async function apiFetch(path, opts = {}) {
  const token = getToken();
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  try {
    const res = await fetch(`${API_URL}${path}`, { ...opts, headers });
    if (res.status === 401) { handleUnauthorized(); return null; }
    return res;
  } catch(e) {
    // Erreur réseau (hors ligne, timeout, etc.) — ne pas crasher la page
    return null;
  }
}

function logout() {
  const token = getToken();
  if (token) fetch(`${API_URL}/api/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  localStorage.removeItem('camusat_token');
  localStorage.removeItem('camusat_user');
  localStorage.removeItem('camusat_login_at');
  window.location.href = 'login.html';
}

// ─── Avertissement expiration session (#40) ────────────────
const SESSION_DURATION_MS = 8 * 3600 * 1000;  // 8h (correspond à expire_le côté serveur)
const SESSION_WARN_MS     = 10 * 60 * 1000;   // avertir 10 min avant l'expiration
let _sessionWatcherStarted = false;

function startSessionWatcher() {
  if (_sessionWatcherStarted) return;
  _sessionWatcherStarted = true;

  function checkSession() {
    const loginAt   = parseInt(localStorage.getItem('camusat_login_at') || '0', 10);
    if (!loginAt) return;                              // pas de timestamp → pas d'avertissement
    const remaining = SESSION_DURATION_MS - (Date.now() - loginAt);

    if (remaining <= 0) {
      logout();                                        // session expirée → déconnexion automatique
      return;
    }
    if (remaining <= SESSION_WARN_MS) {
      showSessionWarning(Math.ceil(remaining / 60000));
    } else {
      hideSessionWarning();
    }
  }

  checkSession();                                      // vérification immédiate au chargement
  setInterval(checkSession, 60 * 1000);               // toutes les 60 s
}

function showSessionWarning(minutesLeft) {
  let banner = document.getElementById('session-warning-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'session-warning-banner';
    banner.style.cssText = [
      'position:fixed;top:0;left:0;right:0;z-index:99999',
      'background:#f59e0b;color:#1c1917',
      'padding:10px 20px;display:flex;align-items:center;gap:12px',
      'font-size:14px;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,.35)'
    ].join(';');
    banner.innerHTML = `
      <i class="ti ti-clock-warning" style="font-size:20px;flex-shrink:0;"></i>
      <span id="session-warning-text" style="flex:1;"></span>
      <button id="session-extend-btn" onclick="extendSession()" style="
        background:#1c1917;color:#fef3c7;border:none;border-radius:6px;
        padding:5px 16px;cursor:pointer;font-size:13px;font-weight:600;
        white-space:nowrap;">&#x21bb; Prolonger</button>
      <button onclick="hideSessionWarning()" style="
        background:transparent;border:none;cursor:pointer;
        font-size:22px;line-height:1;padding:0 4px;color:#1c1917;
        font-weight:300;" title="Fermer">&#x2715;</button>`;
    document.body.prepend(banner);
  }
  document.getElementById('session-warning-text').textContent =
    `⚠ Session expire dans ${minutesLeft} minute${minutesLeft > 1 ? 's' : ''} — sauvegardez votre travail.`;
  banner.style.display = 'flex';
}

function hideSessionWarning() {
  const banner = document.getElementById('session-warning-banner');
  if (banner) banner.style.display = 'none';
}

async function extendSession() {
  const btn = document.getElementById('session-extend-btn');
  if (btn) { btn.disabled = true; btn.textContent = '…'; }

  // Vérifier que le token est toujours accepté par le serveur
  const res = await apiFetch('/api/me');
  if (res && res.ok) {
    // Le token est encore valide — réinitialiser le compteur local
    localStorage.setItem('camusat_login_at', String(Date.now()));
    const banner = document.getElementById('session-warning-banner');
    if (banner) {
      banner.style.background = '#22c55e';
      banner.style.color = '#052e16';
      const txt = document.getElementById('session-warning-text');
      if (txt) txt.textContent = '✔ Session prolongée de 8 h.';
      if (btn)  { btn.style.display = 'none'; }
      setTimeout(() => hideSessionWarning(), 3000);
    }
  } else {
    // Token rejeté (401 ou erreur réseau) → connexion obligatoire
    logout();
  }
}

// ─── Sidebar authentifiée (avec rôles dynamiques) ─────
function renderSidebarAuth(activePage) {
  const user = getCurrentUser();
  const alertes = getAlertes().length;
  const isAdmin = user?.role === 'admin';
  const isSuperviseur = ['om_manager','directeur_operations'].includes(user?.role) || user?.email === 'eouedraogo@camusat.com';

  const ROLE_LABELS_SIDEBAR = {
    admin:                   'Administrateur',
    gestionnaire_stock:      'Gestionnaire de Stock',
    chef_projet:             'Chef Projet ESCO',
    om_manager:              'O&M (S1)',
    directeur_operations:    'Directeur des Opérations (S2)',
    fme:                     'FME',
    regional_manager:        'Régional Manager',
    backoffice:              'Backoffice',
    responsable_visibilite:  'Responsable Visibilité',
    superviseur_esco:        'Superviseur ESCO',
    observateur:             'Observateur',
    pm_cm:                   'PM/CM Planner',
    rollout_manager:         'Rollout Manager',
    chef_projet_gc:          'Chef Projet GC',
    chef_projet_fo:          'Chef Projet FO',
  };
  const DEMANDEURS_ROLES = ['fme','regional_manager','backoffice','responsable_visibilite','superviseur_esco','pm_cm','rollout_manager','chef_projet_gc','chef_projet_fo'];
  const isDemandeur = DEMANDEURS_ROLES.includes(user?.role) || user?.est_demandeur === 1;
  const isObservateur = user?.role === 'observateur';
  return `
  <aside class="sidebar">
    <a class="sb-logo" href="index.html" style="flex-direction:column;align-items:center;padding:18px 12px 14px;gap:6px;border-bottom:1px solid rgba(255,255,255,.08);text-decoration:none;">
      <img src="assets/camusat-logo.png" alt="Camusat" style="height:38px;object-fit:contain;max-width:148px;">
      <span style="font-size:9px;font-weight:600;color:rgba(255,255,255,.35);letter-spacing:.18em;text-transform:uppercase;">Stock Magasin · BF</span>
    </a>
    <div class="sb-section">Principal</div>
    <a class="sb-item ${activePage==='index'?'active':''}" href="index.html"><i class="ti ti-layout-dashboard"></i> Dashboard</a>
    <a class="sb-item ${activePage==='materiels'?'active':''}" href="materiels.html"><i class="ti ti-box"></i> Matériels</a>
    ${(!isDemandeur && !isObservateur) ? `<a class="sb-item ${activePage==='entree'?'active':''}" href="entree.html"><i class="ti ti-arrow-down-circle"></i> Entrée de stock</a>` : ''}
    ${!isObservateur ? `<a class="sb-item ${activePage==='sortie'?'active':''}" href="sortie.html"><i class="ti ti-arrow-up-circle"></i> Sortie de stock</a>` : ''}
    <a class="sb-item ${activePage==='stock-base'?'active':''}" href="stock-base.html"><i class="ti ti-building-store"></i> Stock Base</a>
    <div class="sb-section">Suivi</div>
    <a class="sb-item ${activePage==='historique'?'active':''}" href="historique.html"><i class="ti ti-history"></i> Historique</a>
    <a class="sb-item ${activePage==='stats'?'active':''}" href="stats.html"><i class="ti ti-chart-bar"></i> Statistiques</a>
    ${isDemandeur ? `<a class="sb-item ${activePage==='mes-demandes'?'active':''}" href="mes-demandes.html"><i class="ti ti-clipboard-list"></i> Mes demandes</a>` : ''}
    ${isObservateur ? `<a class="sb-item ${activePage==='observateur'?'active':''}" href="dashboard-observateur.html"><i class="ti ti-eye"></i> Vue globale</a>` : ''}
    ${isSuperviseur || isAdmin ? `<a class="sb-item ${activePage==='validation'?'active':''}" href="validation.html"><i class="ti ti-checks"></i> Validations ${alertes?`<span class="sb-badge">${alertes}</span>`:''}</a>` : ''}
    ${user?.role === 'gestionnaire_stock' ? `<a class="sb-item ${activePage==='validation'?'active':''}" href="validation.html"><i class="ti ti-package-export"></i> À exécuter</a>
    <a class="sb-item ${activePage==='import-stock'?'active':''}" href="import-stock.html"><i class="ti ti-upload"></i> Import Stock</a>` : ''}
    ${isAdmin ? `
    <div class="sb-section">Admin</div>
    <a class="sb-item ${activePage==='admin'?'active':''}" href="admin.html"><i class="ti ti-users"></i> Utilisateurs</a>
    <a class="sb-item ${activePage==='gestion-droits'?'active':''}" href="gestion-droits.html"><i class="ti ti-shield-check"></i> Droits d'accès</a>
    <a class="sb-item ${activePage==='beneficiaires'?'active':''}" href="beneficiaires.html"><i class="ti ti-friends"></i> Bénéficiaires</a>
    <a class="sb-item ${activePage==='import-stock'?'active':''}" href="import-stock.html"><i class="ti ti-upload"></i> Import Stock</a>
    ` : ''}
    <div class="sb-section">Compte</div>
    <a class="sb-item sb-societe-switcher ${activePage==='company-select'?'active':''}" href="company-select.html"><i class="ti ti-building-community"></i> Changer de Compte Stock <span class="sb-societe-badge">${getSociete().toUpperCase()}</span></a>
    <a class="sb-item ${activePage==='profil'?'active':''}" href="profil.html"><i class="ti ti-user-circle"></i> Mon Profil</a>
    <div class="sb-footer">
      <div class="sb-avatar" style="background:var(--red);flex-shrink:0;">${esc(user?.nom?.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase() || 'US')}</div>
      <div style="overflow:hidden;">
        <div class="sb-user-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(user?.nom || 'Utilisateur')}</div>
        <div class="sb-user-role" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(ROLE_LABELS_SIDEBAR[user?.role] || user?.role || '')}</div>
      </div>
      <button class="theme-toggle" onclick="toggleTheme()" title="Changer le thème"><i class="ti ti-sun"></i></button>
      <button onclick="logout()" style="background:none;border:none;color:rgba(255,255,255,0.4);cursor:pointer;padding:4px;flex-shrink:0;" title="Déconnexion"><i class="ti ti-logout" style="font-size:16px;"></i></button>
    </div>
  </aside>`;
}

// ─── Gestion pièces jointes ───────────────────────
function showFileName(input, labelId, zoneId) {
  const file  = input.files[0];
  const label = document.getElementById(labelId);
  const zone  = document.getElementById(zoneId);
  if (!file) return;

  // Vérif taille max 5Mo
  if (file.size > 5 * 1024 * 1024) {
    showToast('Fichier trop volumineux (max 5 Mo).', 'error');
    input.value = '';
    return;
  }

  const ext = file.name.split('.').pop().toLowerCase();
  const icons = { pdf: '📄', xlsx: '📊', xls: '📊', csv: '📊' };
  const icon  = icons[ext] || '📎';

  label.innerHTML = `${icon} ${file.name} <span style="color:var(--gray-400);font-weight:400;">(${(file.size/1024).toFixed(0)} Ko)</span>`;
  zone.style.borderColor = 'var(--success)';
  zone.style.background  = 'var(--success-bg)';
}

function handleDrop(event, inputId, labelId) {
  event.preventDefault();
  const input = document.getElementById(inputId);
  const zone  = event.currentTarget;
  zone.style.borderColor = 'var(--gray-200)';

  const file = event.dataTransfer.files[0];
  if (!file) return;

  const allowed = ['pdf','xlsx','xls','csv'];
  const ext = file.name.split('.').pop().toLowerCase();
  if (!allowed.includes(ext)) {
    showToast('Format non supporté. Utilisez PDF ou Excel.', 'error');
    return;
  }

  // Injecter le fichier dans l'input
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  showFileName(input, labelId, zone.id);
}

// ─── Notifications badge (alertes stock + demandes) ──
// NOTE : cette fonction ne doit JAMAIS déclencher une déconnexion
// Elle est silencieuse sur toute erreur (réseau, 401, 403, etc.)
async function loadNotifications() {
  const token = getToken();
  if (!token) return;
  try {
    const res  = await fetch(`${API_URL}/api/stats`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return;           // 401, 403, 404 → ignorer silencieusement
    const data = await res.json();
    if (!data.ok) return;
    const total = (data.stats.alertes_stock || 0) + (data.stats.demandes_pending || 0);
    const btn   = document.getElementById('notif-btn');
    if (!btn) return;
    let badge = document.getElementById('notif-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'notif-badge';
      badge.style.cssText = `
        position:absolute;top:-4px;right:-4px;
        background:var(--red);color:#fff;
        border-radius:50%;min-width:17px;height:17px;
        font-size:10px;font-weight:700;
        display:flex;align-items:center;justify-content:center;
        padding:0 3px;pointer-events:none;`;
      btn.style.position = 'relative';
      btn.appendChild(badge);
    }
    badge.textContent = total;
    badge.style.display = total ? 'flex' : 'none';
    // Mettre à jour le badge sidebar validations
    const sbBadges = document.querySelectorAll('.sb-badge');
    sbBadges.forEach(b => { b.textContent = data.stats.demandes_pending || 0; b.style.display = data.stats.demandes_pending ? '' : 'none'; });
  } catch(e) {}
}
document.addEventListener('DOMContentLoaded', () => setTimeout(loadNotifications, 800));

// ─── Toggle menu Stock Base ───────────────────────
function toggleSbGroup(groupId) {
  const group = document.getElementById(groupId);
  if (!group) return;
  const items = group.querySelector('.sb-group-items');
  const chevron = group.querySelector('.sb-chevron');
  const isOpen = items.style.maxHeight !== '0px' && items.style.maxHeight !== '';
  if (isOpen) {
    items.style.maxHeight = '0';
    if (chevron) chevron.style.transform = 'rotate(0deg)';
  } else {
    items.style.maxHeight = items.scrollHeight + 'px';
    if (chevron) chevron.style.transform = 'rotate(180deg)';
  }
}

// Auto-ouvrir le groupe si une sous-page est active
document.addEventListener('DOMContentLoaded', function() {
  const page = location.pathname.split('/').pop();
  const params = new URLSearchParams(location.search);
  if (page === 'stock-base.html' || params.get('base')) {
    const g = document.getElementById('sb-stock-base');
    if (g) {
      const items = g.querySelector('.sb-group-items');
      const chevron = g.querySelector('.sb-chevron');
      if (items) { items.style.maxHeight = items.scrollHeight + 400 + 'px'; }
      if (chevron) chevron.style.transform = 'rotate(180deg)';
    }
  }
});

// Restauré depuis data.js
function getStockStatus(m) {
  if (m.qte === 0) return { label: 'Epuise', cls: 'status-epuise' };
  if (m.qte <= m.seuil) return { label: 'Stock bas', cls: 'status-bas' };
  return { label: 'OK', cls: 'status-ok' };
}
