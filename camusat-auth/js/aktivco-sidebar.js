localStorage.setItem('camusat_theme','light'); localStorage.setItem('aktivco_theme','light'); document.documentElement.setAttribute('data-theme','light');
(function(){
  const scriptEl = document.currentScript;
  const activePage = scriptEl?.getAttribute('data-page') || '';
  const user = JSON.parse(localStorage.getItem('aktivco_user') || '{}');
  const role = user.role || '';

  const ROLE_LABELS = {
    admin:            'Administrateur',
    initiateur:       'Initiateur',
    validateur_n1:    'Validateur N1',
    validateur_final: 'Validateur Final',
    gestionnaire:     'Gestionnaire Stock',
  };

  const css = `
  :root { --ak-sb-w: 244px; }
  .ak-sb {
    position: fixed; top: 0; left: 0; bottom: 0; width: var(--ak-sb-w); z-index: 90;
    background: #111622; border-right: 1px solid #242c3f; color: #e2e8f0;
    display: flex; flex-direction: column; transition: transform .22s ease, background .2s, border-color .2s;
    font-family: system-ui, -apple-system, sans-serif;
  }
  [data-theme="light"] .ak-sb {
    background: #ffffff; border-right-color: #e2e8f0; color: #0f172a;
  }
  .ak-sb-brand {
    height: 54px; padding: 0 16px; display: flex; align-items: center; gap: 10px;
    border-bottom: 1px solid #242c3f; flex-shrink: 0;
  }
  [data-theme="light"] .ak-sb-brand { border-bottom-color: #e2e8f0; }
  .ak-sb-brand img { height: 26px; border-radius: 5px; }
  .ak-sb-tag {
    margin-left: auto; font-size: .64rem; font-weight: 700; letter-spacing: .6px;
    padding: 2px 7px; border-radius: 10px; background: rgba(245,158,11,.15); color: #f59e0b;
  }
  [data-theme="light"] .ak-sb-tag { background: #fef3c7; color: #b45309; }
  .ak-sb-nav { flex: 1; overflow-y: auto; padding: 14px 10px; display: flex; flex-direction: column; gap: 3px; }
  .ak-sb-sec {
    font-size: .65rem; font-weight: 700; text-transform: uppercase; letter-spacing: .7px;
    color: #64748b; padding: 10px 10px 4px;
  }
  .ak-sb-sec:first-child { padding-top: 2px; }
  .ak-sb-item {
    display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 8px;
    color: #94a3b8; text-decoration: none; font-size: .84rem; font-weight: 500;
    transition: all .15s;
  }
  [data-theme="light"] .ak-sb-item { color: #475569; }
  .ak-sb-item svg { width: 17px; height: 17px; flex-shrink: 0; opacity: .85; }
  .ak-sb-item:hover { background: rgba(245,158,11,.09); color: #f8fafc; }
  [data-theme="light"] .ak-sb-item:hover { background: #f8fafc; color: #0f172a; }
  .ak-sb-item.active {
    background: rgba(245,158,11,.16); color: #f59e0b; font-weight: 600;
  }
  [data-theme="light"] .ak-sb-item.active { background: #fef3c7; color: #b45309; }
  .ak-sb-item.active svg { opacity: 1; }
  .ak-sb-foot {
    border-top: 1px solid #242c3f; padding: 12px 10px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0;
  }
  [data-theme="light"] .ak-sb-foot { border-top-color: #e2e8f0; }
  .ak-sb-user {
    display: flex; align-items: center; gap: 9px; padding: 6px 8px; border-radius: 8px;
    background: rgba(255,255,255,.03);
  }
  [data-theme="light"] .ak-sb-user { background: #f8fafc; }
  .ak-sb-av {
    width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
    background: linear-gradient(135deg,#f59e0b,#d97706); color: #fff;
    display: flex; align-items: center; justify-content: center; font-size: .76rem; font-weight: 700;
  }
  .ak-sb-uinfo { min-width: 0; flex: 1; }
  .ak-sb-unom { font-size: .8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ak-sb-urole { font-size: .69rem; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  [data-theme="light"] .ak-sb-urole { color: #64748b; }
  .ak-sb-actions { display: flex; gap: 6px; }
  .ak-sb-btn {
    flex: 1; padding: 7px 8px; border-radius: 7px; border: 1px solid #2a3144;
    background: transparent; color: #cbd5e1; font-size: .75rem; font-weight: 500;
    cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px;
    transition: all .15s; font-family: inherit; text-decoration: none;
  }
  #ak-sb-theme, #theme-btn { display: none !important; } [data-theme="light"] .ak-sb-btn { border-color: #e2e8f0; color: #475569; }
  .ak-sb-btn:hover { border-color: #f59e0b; color: #f59e0b; }
  .ak-sb-btn.danger:hover { border-color: #ef4444; color: #ef4444; }
  .ak-sb-overlay {
    display: none; position: fixed; inset: 0; background: rgba(0,0,0,.5); z-index: 85;
  }
  .ak-sb-overlay.open { display: block; }
  .ak-burger {
    display: none; width: 34px; height: 34px; border-radius: 7px; border: 1px solid var(--border, #2a3144);
    background: transparent; color: inherit; cursor: pointer; align-items: center; justify-content: center;
    margin-right: 10px; flex-shrink: 0;
  }
  body.ak-has-sb .topbar-right a,
  body.ak-has-sb .topbar-right .nav-link,
  body.ak-has-sb .topbar-right #user-name { display: none !important; }
  @media (min-width: 901px) {
    body.ak-has-sb { padding-left: var(--ak-sb-w) !important; }
    body.ak-has-sb .ak-fixed-shift { left: var(--ak-sb-w) !important; }
  }
  @media (max-width: 900px) {
    .ak-sb { transform: translateX(-100%); }
    .ak-sb.open { transform: translateX(0); }
    .ak-burger { display: inline-flex; }
  }
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  const initials = (user.nom || 'AK').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('') || 'AK';
  const canCreate = !role || ['admin','initiateur','gestionnaire'].includes(role);
  const isAdmin = role === 'admin';

  const icons = {
    demandes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/></svg>',
    sortie:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
    catalogue:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/></svg>',
    admin:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l7 4v5c0 5-3.5 7.5-7 9-3.5-1.5-7-4-7-9V7l7-4z"/></svg>',
    switchCo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    historique: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
    stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>',
    validations: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L7 17l-5-5"/><path d="M22 10l-7.5 7.5L13 16"/></svg>',
  };

  const overlay = document.createElement('div');
  overlay.className = 'ak-sb-overlay';
  const aside = document.createElement('aside');
  aside.className = 'ak-sb';
  aside.innerHTML = `
    <div class="ak-sb-brand">
      <img src="/img/logo-aktivco.png" alt="AKTIVCO">
      <span class="ak-sb-tag">STOCK</span>
    </div>
    <nav class="ak-sb-nav">
<div class="ak-sb-sec">Navigation</div>

      <a class="ak-sb-item ${activePage==='dashboard'?'active':''}" href="/aktivco-demandes.html">${icons.demandes}<span>Tableau de bord</span></a>
      <a class="ak-sb-item ${activePage==='sortie'?'active':''}" href="/aktivco-sortie.html">${icons.sortie}<span>Sortie de Stock</span></a>
      <a class="ak-sb-item ${activePage==='materiels'?'active':''}" href="/aktivco-materiels.html">${icons.catalogue}<span>Catalogue & Stock</span></a>
      <a class="ak-sb-item ${activePage==='entree'?'active':''}" href="/aktivco-entree.html">${icons.sortie}<span>Retour de Matériel</span></a>
      <a class="ak-sb-item ${activePage==='import'?'active':''}" href="/aktivco-import.html">${icons.catalogue}<span>Import Stock</span></a>
    
<div class="ak-sb-sec">Suivi</div>
      <a class="ak-sb-item ${activePage==='historique'?'active':''}" href="/aktivco-historique.html">${icons.historique}<span>Historique</span></a>
      <a class="ak-sb-item ${activePage==='stats'?'active':''}" href="/aktivco-stats.html">${icons.stats}<span>Statistiques</span></a>
      <a class="ak-sb-item ${activePage==='validation'?'active':''}" href="/aktivco-validations.html">${icons.validations}<span>Validations</span></a>

${isAdmin ? `<div class="ak-sb-sec">Administration</div><a class="ak-sb-item ${activePage==='admin'?'active':''}" href="/aktivco-admin.html">${icons.admin}<span>Utilisateurs & Accès</span></a>` : ''}
<div class="ak-sb-sec">Espace</div>
<a class="ak-sb-item" href="/company-select.html">${icons.switchCo}<span>Changer de Compte Stock</span></a>
</nav>
    <div class="ak-sb-foot">
      <div class="ak-sb-user">
        <div class="ak-sb-av">${initials}</div>
        <div class="ak-sb-uinfo">
          <div class="ak-sb-unom">${user.nom || 'Utilisateur'}</div>
          <div class="ak-sb-urole">${ROLE_LABELS[role] || role || 'AKTIVCO'}</div>
        </div>
      </div>
      <div class="ak-sb-actions">
        <button type="button" class="ak-sb-btn" id="ak-sb-theme"></button>
        <button type="button" class="ak-sb-btn danger" id="ak-sb-logout">Déconnexion</button>
      </div>
    </div>
  `;

  document.body.classList.add('ak-has-sb');
  document.body.prepend(overlay);
  document.body.prepend(aside);

  // Décaler uniquement les barres réellement en position: fixed (ex: aktivco-sortie.html)
  document.querySelectorAll('.topbar, .bottom-bar, .footer-bar').forEach(el => {
    const pos = window.getComputedStyle(el).position;
    if (pos === 'fixed') el.classList.add('ak-fixed-shift');
  });

  // Ajouter le bouton burger sur mobile dans la topbar
  const topbar = document.querySelector('.topbar');
  if (topbar) {
    const burger = document.createElement('button');
    burger.type = 'button';
    burger.className = 'ak-burger';
    burger.title = 'Menu';
    burger.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>';
    const target = topbar.querySelector('.topbar-left') || topbar;
    target.prepend(burger);
    const toggleMenu = () => {
      aside.classList.toggle('open');
      overlay.classList.toggle('open');
    };
    burger.addEventListener('click', toggleMenu);
    overlay.addEventListener('click', toggleMenu);
  }

  // Synchroniser le thème entre la page et la sidebar
  const themeBtnSb = document.getElementById('ak-sb-theme');
  function syncThemeLabel() {
    const t = document.documentElement.getAttribute('data-theme') || 'light';
    themeBtnSb.textContent = t === 'dark' ? '☀️ Clair' : '🌙 Sombre';
  }
  syncThemeLabel();
  new MutationObserver(syncThemeLabel).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  themeBtnSb.addEventListener('click', () => {
    if (typeof window.toggleTheme === 'function') {
      window.toggleTheme();
    } else {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('aktivco_theme', next);
      const tb = document.getElementById('theme-btn');
      if (tb) tb.textContent = next === 'dark' ? '🌙' : '☀️';
    }
    syncThemeLabel();
  });

  document.getElementById('ak-sb-logout').addEventListener('click', () => {
    if (typeof window.logout === 'function') {
      window.logout();
    } else {
      localStorage.clear();
      window.location = '/aktivco-login.html';
    }
  });
})();
// __AKTIVCO_LOGO_SIZE_START__
(function () {
  if (document.getElementById('ak-logo-size-style')) return;
  const st = document.createElement('style');
  st.id = 'ak-logo-size-style';
  st.textContent = `
    img[src*="aktivco" i],
    img[alt*="aktivco" i] {
      height: 40px !important;
      max-height: 44px !important;
      width: auto !important;
      max-width: 155px !important;
      object-fit: contain !important;
    }
  `;
  document.head.appendChild(st);
})();
// __AKTIVCO_LOGO_SIZE_END__
// __AKTIVCO_ROLE_GUARD_START__
(function () {
  const API = 'https://camusat-api.mhamed-skhiri.workers.dev';
  const MAP = {
    sortie: 'a[href*="aktivco-sortie.html"]',
    catalogue: 'a[href*="aktivco-materiels.html"]',
    retour: 'a[href*="aktivco-entree.html"]',
    import_stock: 'a[href*="aktivco-import.html"]',
    historique: 'a[href*="aktivco-historique.html"]',
    statistiques: 'a[href*="aktivco-stats.html"]',
    validations: 'a[href*="aktivco-validations.html"]'
  };

  function injectDroitsLink() {
    if (document.querySelector('a[href*="aktivco-droits.html"]')) return;
    const adminLink = document.querySelector('a[href*="aktivco-admin.html"]');
    if (!adminLink) return;
    const clone = adminLink.cloneNode(true);
    clone.setAttribute('href', 'aktivco-droits.html');
    const isCurrent = window.location.pathname.toLowerCase().includes('aktivco-droits.html');
    clone.classList.toggle('active', isCurrent);
    if (isCurrent) adminLink.classList.remove('active');
    const span = clone.querySelector('span');
    if (span) {
      span.textContent = "Droits d'accès";
    } else {
      clone.textContent = "Droits d'accès";
    }
    adminLink.insertAdjacentElement('afterend', clone);
  }

  function applyMenuVisibility(droits, isAdmin) {
    Object.keys(MAP).forEach(key => {
      const allowed = isAdmin || (droits && Number(droits[key]) === 1);
      document.querySelectorAll(MAP[key]).forEach(el => {
        el.style.display = allowed ? '' : 'none';
      });
    });

    if (!isAdmin) {
      document.querySelectorAll('a[href*="aktivco-admin.html"], a[href*="aktivco-droits.html"]').forEach(el => {
        el.style.display = 'none';
      });
      document.querySelectorAll('*').forEach(el => {
        if (el.children.length === 0 && el.textContent && el.textContent.trim().toUpperCase() === 'ADMINISTRATION') {
          el.style.display = 'none';
        }
      });
    }
  }

  async function syncAktivcoPermissions() {
    injectDroitsLink();
    try {
      const akUser = JSON.parse(localStorage.getItem('aktivco_user') || '{}');
      const cmUser = JSON.parse(localStorage.getItem('camusat_user') || localStorage.getItem('user') || '{}');
      const roles = [akUser.role, cmUser.role].filter(Boolean).map(r => String(r).toLowerCase());
      const localAdmin = roles.some(r => r.includes('admin'));

      const cached = JSON.parse(localStorage.getItem('aktivco_my_droits') || 'null');
      if (cached) applyMenuVisibility(cached.droits, cached.is_admin || localAdmin);

      const tok = localStorage.getItem('aktivco_token') || localStorage.getItem('camusat_token') || localStorage.getItem('token');
      if (!tok) return;

      const res = await fetch(`${API}/api/aktivco/droits/me`, { headers: { Authorization: `Bearer ${tok}` } });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) {
        localStorage.setItem('aktivco_my_droits', JSON.stringify({ is_admin: !!data.is_admin, droits: data.droits }));
        applyMenuVisibility(data.droits, !!data.is_admin || localAdmin);
      }
    } catch (e) {}
  }

  syncAktivcoPermissions();
  document.addEventListener('DOMContentLoaded', syncAktivcoPermissions);
  setTimeout(syncAktivcoPermissions, 200);
})();
// __AKTIVCO_ROLE_GUARD_END__
// __AKTIVCO_URL_GUARD_START__
(function () {
  const PAGE_RIGHT = {
    'aktivco-sortie.html': 'sortie',
    'aktivco-materiels.html': 'catalogue',
    'aktivco-entree.html': 'retour',
    'aktivco-import.html': 'import_stock',
    'aktivco-historique.html': 'historique',
    'aktivco-stats.html': 'statistiques',
    'aktivco-validations.html': 'validations',
    'aktivco-admin.html': '__admin__',
    'aktivco-droits.html': '__admin__',
    'aktivco-audit.html': '__admin__'
  };
  const page = window.location.pathname.split('/').pop().toLowerCase();
  const req = PAGE_RIGHT[page];
  if (!req) return;

  async function enforceUrlRight() {
    try {
      const tok = localStorage.getItem('aktivco_token') || localStorage.getItem('camusat_token') || localStorage.getItem('token');
      if (!tok) return;
      const res = await fetch('https://camusat-api.mhamed-skhiri.workers.dev/api/aktivco/droits/me', {
        headers: { Authorization: `Bearer ${tok}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.ok) return;
      const allowed = data.is_admin || (req !== '__admin__' && data.droits && Number(data.droits[req]) === 1);
      if (!allowed) {
        window.location.replace('aktivco-dashboard.html');
      }
    } catch (e) {}
  }
  enforceUrlRight();
})();
// __AKTIVCO_URL_GUARD_END__
// __AKTIVCO_AUDIT_LINK_START__
(function () {
  function injectAuditLink() {
    if (document.querySelector('a[href*="aktivco-audit.html"]')) return;
    const droitsLink = document.querySelector('a[href*="aktivco-droits.html"]') || document.querySelector('a[href*="aktivco-admin.html"]');
    if (!droitsLink) return;
    const clone = droitsLink.cloneNode(true);
    clone.setAttribute('href', 'aktivco-audit.html');
    const isCurrent = window.location.pathname.toLowerCase().includes('aktivco-audit.html');
    clone.classList.toggle('active', isCurrent);
    if (isCurrent) droitsLink.classList.remove('active');
    const span = clone.querySelector('span');
    if (span) span.textContent = "Journal d'audit";
    else clone.textContent = "Journal d'audit";
    droitsLink.insertAdjacentElement('afterend', clone);
  }
  setTimeout(injectAuditLink, 260);
  document.addEventListener('DOMContentLoaded', () => setTimeout(injectAuditLink, 260));
})();
// __AKTIVCO_AUDIT_LINK_END__