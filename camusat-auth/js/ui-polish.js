(function () {
  const path = window.location.pathname.toLowerCase();
  const isLogin = path.includes('login') || path.includes('connexion') || path.endsWith('/') || path.endsWith('/index.html');
  const isAktivco = path.includes('aktivco-');
  const API_BASE = 'https://camusat-api.mhamed-skhiri.workers.dev';

  // 1. Styles globaux : barre anti-erreur, tabular-nums, skeletons, badges, empty states
  if (!document.getElementById('ui-polish-style')) {
    const style = document.createElement('style');
    style.id = 'ui-polish-style';
    const accent = isAktivco ? '#d97706' : '#dc2626';
    const accentLight = isAktivco ? '#f59e0b' : '#ef4444';

    style.textContent = `
      /* Barre d'accent anti-erreur 3px en haut de l'écran */
      ${!isLogin ? `
      body::before {
        content: "";
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        background: linear-gradient(90deg, ${accent}, ${accentLight});
        z-index: 99999;
        pointer-events: none;
      }` : ''}

      /* Typographie tabulaire pour tous les chiffres, KPIs et tableaux */
      table td, table th,
      [class*="kpi"], [class*="stat"], [class*="count"], [class*="num"], [class*="qte"] {
        font-variant-numeric: tabular-nums;
      }

      /* Badge compteur sur le menu Validations */
      .ux-nav-badge {
        margin-left: auto;
        min-width: 20px;
        height: 20px;
        padding: 0 6px;
        border-radius: 999px;
        background: ${accent};
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        line-height: 20px;
        text-align: center;
        box-shadow: 0 1px 2px rgba(0,0,0,0.12);
        font-variant-numeric: tabular-nums;
      }

      /* Skeleton shimmer pour les chargements */
      @keyframes uxShimmer {
        0% { background-position: -200% 0; }
        100% { background-position: 200% 0; }
      }
      .ux-loading-pill {
        display: inline-block;
        padding: 4px 12px;
        border-radius: 999px;
        font-size: 12px;
        color: #64748b;
        background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
        background-size: 200% 100%;
        animation: uxShimmer 1.4s infinite linear;
      }

      /* Empty State soigné */
      .ux-empty-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 36px 16px;
        text-align: center;
        color: #64748b;
        gap: 10px;
      }
      .ux-empty-icon {
        width: 44px;
        height: 44px;
        border-radius: 12px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: ${accent};
      }
      .ux-empty-title {
        font-size: 14px;
        font-weight: 600;
        color: #334155;
      }
      .ux-empty-btn {
        margin-top: 4px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 14px;
        border-radius: 8px;
        background: ${accent};
        color: #ffffff !important;
        font-size: 12.5px;
        font-weight: 600;
        text-decoration: none !important;
        transition: opacity 0.15s ease;
      }
      .ux-empty-btn:hover { opacity: 0.9; }
    `;
    document.head.appendChild(style);
  }

  // 2. Pastille temps réel sur "Validations"
  async function updateValidationBadge() {
    if (isLogin) return;
    try {
      const linkSelector = isAktivco
        ? 'a[href*="aktivco-validations.html"]'
        : 'a[href*="validations.html"]:not([href*="aktivco-"])';
      const navLink = document.querySelector(linkSelector);
      if (!navLink) return;

      const token = isAktivco
        ? (localStorage.getItem('aktivco_token') || localStorage.getItem('token') || localStorage.getItem('camusat_token'))
        : (localStorage.getItem('camusat_token') || localStorage.getItem('token') || localStorage.getItem('auth_token'));
      if (!token) return;

      const endpoint = isAktivco ? `${API_BASE}/api/aktivco/demandes` : `${API_BASE}/api/demandes`;
      const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.demandes || data.results || data.data || []);
      const pending = list.filter(d => String(d.statut || '').toLowerCase().includes('attente')).length;

      let badge = navLink.querySelector('.ux-nav-badge');
      if (pending > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'ux-nav-badge';
          navLink.style.display = 'flex';
          navLink.style.alignItems = 'center';
          navLink.appendChild(badge);
        }
        badge.textContent = pending > 99 ? '99+' : String(pending);
      } else if (badge) {
        badge.remove();
      }
    } catch (e) {}
  }

  // 3. Enrichissement automatique des états vides et chargements dans les tableaux
  function enhanceTables() {
    if (isLogin) return;
    const sortieUrl = isAktivco ? 'aktivco-sortie.html' : 'sortie.html';
    const showCta = path.includes('historique') || path.includes('demande') || path.includes('stats') || path.includes('validations');

    document.querySelectorAll('tbody td[colspan]').forEach(td => {
      if (td.dataset.uxEnhanced) return;
      const txt = (td.textContent || '').trim();
      if (!txt) return;

      if (/^chargement/i.test(txt)) {
        td.innerHTML = `<span class="ux-loading-pill">${txt}</span>`;
        return;
      }

      if (/^(aucun|aucune|pas de )/i.test(txt)) {
        td.dataset.uxEnhanced = '1';
        td.innerHTML = `
          <div class="ux-empty-box">
            <div class="ux-empty-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
                <path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>
              </svg>
            </div>
            <div class="ux-empty-title">${txt}</div>
            ${showCta ? `<a class="ux-empty-btn" href="${sortieUrl}">+ Nouvelle sortie de stock</a>` : ''}
          </div>
        `;
      }
    });
  }

  function init() {
    updateValidationBadge();
    enhanceTables();
    const obs = new MutationObserver(() => enhanceTables());
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(updateValidationBadge, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();