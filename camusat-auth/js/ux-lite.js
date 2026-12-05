(function () {
  const path = window.location.pathname.toLowerCase();
  const isLogin = path.includes('login') || path.includes('connexion') || path.endsWith('/') || path.endsWith('/index.html');
  if (isLogin) return;

  const isAktivco = path.includes('aktivco-');
  const API_BASE = 'https://camusat-api.mhamed-skhiri.workers.dev';
  const accent = isAktivco ? '#d97706' : '#dc2626';
  const accentLight = isAktivco ? '#f59e0b' : '#ef4444';

  if (!document.getElementById('ux-lite-style')) {
    const style = document.createElement('style');
    style.id = 'ux-lite-style';
    style.textContent = `
      body::before {
        content: "";
        position: fixed;
        top: 0; left: 0; right: 0;
        height: 3px;
        background: linear-gradient(90deg, ${accent}, ${accentLight});
        z-index: 99999;
        pointer-events: none;
      }
      table td, table th { font-variant-numeric: tabular-nums; }
      .ux-nav-badge {
        margin-left: auto;
        min-width: 20px;
        height: 20px;
        padding: 0 6px;
        border-radius: 999px;
        background: ${accent};
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        line-height: 20px;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
    `;
    document.head.appendChild(style);
  }

  async function loadValidationBadge() {
    try {
      const sel = isAktivco ? 'a[href*="aktivco-validations.html"]' : 'a[href*="validations.html"]:not([href*="aktivco-"])';
      const navLink = document.querySelector(sel);
      if (!navLink) return;

      const token = isAktivco
        ? (localStorage.getItem('aktivco_token') || localStorage.getItem('camusat_token') || localStorage.getItem('token'))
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(loadValidationBadge, 300));
  } else {
    setTimeout(loadValidationBadge, 300);
  }
})();
// __UX_CSV_EXPORT_START__
(function () {
  const page = window.location.pathname.split('/').pop().toLowerCase();
  if (!['aktivco-materiels.html', 'aktivco-historique.html', 'materiels.html', 'historique.html'].includes(page)) return;

  function exportVisibleTable() {
    const tables = Array.from(document.querySelectorAll('table')).filter(t => t.offsetParent !== null);
    const table = tables[0];
    if (!table) { alert('Aucun tableau à exporter.'); return; }

    const rows = Array.from(table.querySelectorAll('tr')).filter(tr => tr.offsetParent !== null);
    const csvRows = rows.map(tr => {
      const cells = Array.from(tr.querySelectorAll('th, td'));
      return cells.map(c => `"${(c.innerText || '').replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`).join(';');
    }).filter(Boolean);

    const csv = '\uFEFF' + csvRows.join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `${page.replace('.html', '')}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  function addExportBtn() {
    if (document.getElementById('ux-csv-export-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'ux-csv-export-btn';
    btn.type = 'button';
    btn.textContent = 'Exporter Excel (CSV)';
    btn.style.cssText = 'position:fixed;bottom:22px;right:24px;z-index:9990;padding:10px 16px;border-radius:10px;border:none;background:#0f172a;color:#fff;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 6px 18px rgba(15,23,42,0.22);';
    btn.addEventListener('click', exportVisibleTable);
    document.body.appendChild(btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addExportBtn);
  else addExportBtn();
})();
// __UX_CSV_EXPORT_END__