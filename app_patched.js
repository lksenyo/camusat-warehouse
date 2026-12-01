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
  const saved = localStorage.getItem('camusat_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeIcon();
}
function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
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

// ─── Sidebar HTML commun ─────────────────
function renderSidebar(activePage) {
  const alertes = getAlertes().length;
  return `
  <aside class="sidebar">
    <a class="sb-logo" href="index.html">
      <div class="sb-logo-icon"><i class="ti ti-package"></i></div>
      <div>
        <div class="sb-logo-title">Camusat BF</div>
        <div class="sb-logo-sub">Stock Magasin</div>
      </div>
    </a>
    <div class="sb-section">Principal</div>
    <a class="sb-item ${activePage==='index' ? 'active':''}" href="index.html"><i class="ti ti-layout-dashboard"></i> Dashboard</a>
    <a class="sb-item ${activePage==='materiels' ? 'active':''}" href="materiels.html"><i class="ti ti-box"></i> Matériels</a>
    <a class="sb-item ${activePage==='entree' ? 'active':''}" href="entree.html"><i class="ti ti-arrow-down-circle"></i> Entrée de stock</a>
    <a class="sb-item ${activePage==='sortie' ? 'active':''}" href="sortie.html"><i class="ti ti-arrow-up-circle"></i> Sortie de stock ${alertes ? `<span class="sb-badge" id="badge-alertes">${alertes}</span>` : ''}</a>
    <div class="sb-section">Suivi</div>
    <a class="sb-item ${activePage==='historique' ? 'active':''}" href="historique.html"><i class="ti ti-history"></i> Historique</a>
    <div class="sb-section">Admin</div>
    <a class="sb-item" href="#" onclick="if(confirm('Réinitialiser toutes les données ?')) resetData()"><i class="ti ti-refresh"></i> Réinitialiser</a>
    <div class="sb-footer">
      <div class="sb-avatar">KO</div>
      <div>
        <div class="sb-user-name">Kofi Ouédraogo</div>
        <div class="sb-user-role">Magasinier</div>
      </div>
    </div>
  </aside>`;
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
      <button class="btn-icon" title="Notifications"><i class="ti ti-bell"></i><div class="notif-dot"></div></button>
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

// ─── Auth helpers ─────────────────────────────
const API_URL = 'https://camusat-api.mhamed-skhiri.workers.dev';

function getToken() { return localStorage.getItem('camusat_token'); }
function getCurrentUser() { return JSON.parse(localStorage.getItem('camusat_user') || 'null'); }

function requireAuth() {
  const token = getToken();
  const user  = getCurrentUser();
  if (!token || !user) { window.location.href = 'login.html'; return null; }
  return user;
}

function logout() {
  const token = getToken();
  if (token) fetch(`${API_URL}/api/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  localStorage.removeItem('camusat_token');
  localStorage.removeItem('camusat_user');
  window.location.href = 'login.html';
}

// Override renderSidebar pour ajouter validation + admin selon rôle
const _renderSidebarOrig = renderSidebar;
function renderSidebarAuth(activePage) {
  const user = getCurrentUser();
  const alertes = getAlertes().length;
  const isAdmin = user?.role === 'admin';
  const isSuperviseur = ['chef_projet','directeur_operations'].includes(user?.role);

  const ROLE_LABELS_SIDEBAR = {
    admin:                   'Administrateur',
    gestionnaire_stock:      'Gestionnaire de Stock',
    chef_projet:             'Chef Projet ESCO (S1)',
    directeur_operations:    'Directeur des Opérations (S2)',
    fme:                     'FME',
    regional_manager:        'Régional Manager',
    backoffice:              'Backoffice',
    responsable_visibilite:  'Responsable Visibilité',
    superviseur_esco:        'Superviseur ESCO',
    observateur:             'Observateur',
    pm_cm:                   'PM/CM Planner',
    rollout_manager:         'Rollout Manager',
  };
  const DEMANDEURS_ROLES = ['fme','regional_manager','backoffice','responsable_visibilite','superviseur_esco','pm_cm','rollout_manager'];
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
    <a class="sb-item ${activePage==='entree'?'active':''}" href="entree.html"><i class="ti ti-arrow-down-circle"></i> Entrée de stock</a>
    <a class="sb-item ${activePage==='sortie'?'active':''}" href="sortie.html"><i class="ti ti-arrow-up-circle"></i> Sortie de stock</a>
    <div class="sb-section">Stock Base</div>
    <div class="sb-group" id="sb-stock-base">
      <button class="sb-item sb-group-toggle" onclick="toggleSbGroup('sb-stock-base')" style="width:100%;text-align:left;background:none;border:none;cursor:pointer;color:inherit;">
        <i class="ti ti-map-pin"></i> Stock Base
        <i class="ti ti-chevron-down sb-chevron" style="margin-left:auto;font-size:12px;transition:transform .2s;"></i>
      </button>
      <div class="sb-group-items" style="overflow:hidden;max-height:0;transition:max-height .3s ease;">
        ${(typeof CAMUSAT_DATA !== 'undefined' && CAMUSAT_DATA.bases ? CAMUSAT_DATA.bases : []).map(b => `<a class="sb-item sb-sub ${activePage==='stock-base-'+b.id?'active':''}" href="stock-base.html?base=${b.id}" style="padding-left:28px;font-size:12.5px;"><i class="ti ti-building-warehouse" style="font-size:13px;"></i> ${b.nom}</a>`).join('')}
      </div>
    </div>
    <div class="sb-section">Suivi</div>
    <a class="sb-item ${activePage==='historique'?'active':''}" href="historique.html"><i class="ti ti-history"></i> Historique</a>
    ${isDemandeur ? `<a class="sb-item ${activePage==='mes-demandes'?'active':''}" href="mes-demandes.html"><i class="ti ti-clipboard-list"></i> Mes demandes</a>` : ''}
    ${isObservateur ? `<a class="sb-item ${activePage==='observateur'?'active':''}" href="dashboard-observateur.html"><i class="ti ti-eye"></i> Vue globale</a>` : ''}
    ${isSuperviseur || isAdmin ? `<a class="sb-item ${activePage==='validation'?'active':''}" href="validation.html"><i class="ti ti-checks"></i> Validations ${alertes?`<span class="sb-badge">${alertes}</span>`:''}</a>` : ''}
    ${user?.role === 'gestionnaire_stock' ? `<a class="sb-item ${activePage==='validation'?'active':''}" href="validation.html"><i class="ti ti-package-export"></i> À exécuter</a>` : ''}
    ${isAdmin ? `
    <div class="sb-section">Admin</div>
    <a class="sb-item ${activePage==='admin'?'active':''}" href="admin.html"><i class="ti ti-users"></i> Utilisateurs</a>
    <a class="sb-item ${activePage==='beneficiaires'?'active':''}" href="beneficiaires.html"><i class="ti ti-friends"></i> Bénéficiaires</a>
    ` : ''}
    <div class="sb-section">Compte</div>
    <a class="sb-item ${activePage==='profil'?'active':''}" href="profil.html"><i class="ti ti-user-circle"></i> Mon Profil</a>
    <div class="sb-footer">
      <div class="sb-avatar" style="background:var(--red);flex-shrink:0;">${user?.nom?.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase() || 'US'}</div>
      <div style="overflow:hidden;">
        <div class="sb-user-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${user?.nom || 'Utilisateur'}</div>
        <div class="sb-user-role" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ROLE_LABELS_SIDEBAR[user?.role] || user?.role || ''}</div>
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
