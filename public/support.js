/* ═══════════════════════════════════════════════════
   ShortLinx — Support / Buy Me A Domain
   Auto-injects footer card + modal on every page.
   ═══════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__shortlinx_support_loaded) return;
  window.__shortlinx_support_loaded = true;

  // ─── Payment methods ───────────────────────────
  // ⚠️  Verify the labels — see note in script output
  const PAYMENTS = [
    {
      id: 'doge',
      label: 'Dogecoin',
      network: 'DOGE',
      symbol: 'Ð',
      color: '#C2A633',
      address: 'DHeXzW7hQpWPuUYdQxGiRMDvGHpeRMRSB2',
    },
    {
      id: 'bsc',
      label: 'BSC (USDT)',
      network: 'BEP-20',
      symbol: '◈',
      color: '#F0B90B',
      address: '0x889b1e2576f28783813995129f24d48dd0ac31cc',
    },
    {
      id: 'ltc',
      label: 'Litecoin',
      network: 'LTC',
      symbol: 'Ł',
      color: '#A6A9AA',
      address: 'LYJtJB6Ls8Mhsfu5vnnVXYz7hhQCfMbb63',
    },
    {
      id: 'binance',
      label: 'Binance UID',
      network: 'Binance Pay / P2P',
      symbol: '◈',
      color: '#F0B90B',
      address: '968847742',
      noQR: true,
    },
  ];

  // ─── Lifecycle ─────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function init() {
    injectPlacement();
    injectModal();
    maybeShowReminder();
  }

  // ─── Footer / Sidebar placement ────────────────
  function injectPlacement() {
    const footer = document.querySelector('.footer');
    if (footer && !document.getElementById('supportCard')) {
      insertFooterCard(footer);
      return;
    }
    const sideBottom = document.querySelector('.side-bottom');
    if (sideBottom && !document.getElementById('sidebarSupportBtn')) {
      insertSidebarButton(sideBottom);
    }
  }

  function insertFooterCard(footer) {
    const card = document.createElement('div');
    card.id = 'supportCard';
    card.className = 'support-card clay-card';
    card.innerHTML = `
      <div class="support-card-body">
        <div class="support-card-text">
          <strong>❤ Support ShortLinx</strong>
          <p>Your contribution keeps this service free forever — no ads, no limits.</p>
        </div>
        <button type="button" class="btn btn-primary support-cta">
          <span aria-hidden="true">☕</span> Buy Me A Domain
        </button>
      </div>
    `;
    const footerBottom = footer.querySelector('.footer-bottom');
    if (footerBottom) footerBottom.parentNode.insertBefore(card, footerBottom);
    else footer.appendChild(card);
    card.querySelector('.support-cta').addEventListener('click', openModal);
  }

  function insertSidebarButton(container) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'sidebarSupportBtn';
    btn.className = 'sidebar-support-btn';
    btn.innerHTML = '<span aria-hidden="true">☕</span> Buy Me A Domain';
    btn.addEventListener('click', openModal);
    const planCard = container.querySelector('.plan-card');
    if (planCard) planCard.parentNode.insertBefore(btn, planCard);
    else container.insertBefore(btn, container.firstChild);
  }

  // ─── Modal ─────────────────────────────────────
  function injectModal() {
    if (document.getElementById('supportModal')) return;

    const cards = PAYMENTS.map(p => `
      <div class="pay-card">
        <div class="pay-card-head">
          <span class="pay-icon" style="color:${p.color}" aria-hidden="true">${p.symbol}</span>
          <div class="pay-labels">
            <span class="pay-label">${p.label}</span>
            <span class="pay-network">${p.network}</span>
          </div>
        </div>
        ${!p.noQR ? `
          <div class="pay-qr">
            <img loading="lazy"
                 src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&data=${encodeURIComponent(p.address)}"
                 alt="${p.label} address QR code" />
          </div>` : ''}
        <div class="pay-address" title="Tap to select">${p.address}</div>
        <button type="button" class="pay-copy" data-address="${p.address}">Copy address</button>
      </div>
    `).join('');

    const modal = document.createElement('div');
    modal.id = 'supportModal';
    modal.className = 'support-modal-backdrop';
    modal.innerHTML = `
      <div class="support-modal" role="dialog" aria-modal="true" aria-labelledby="supportModalTitle">
        <button type="button" class="support-modal-close" aria-label="Close">×</button>
        <div class="support-modal-head">
          <h2 id="supportModalTitle">Buy Me A Domain ☕</h2>
          <p>Your support keeps ShortLinx free forever. Pick any method below — even $1 helps.</p>
        </div>
        <div class="support-modal-grid">${cards}</div>
        <div class="support-modal-foot">
          <p>⚠️ Only send the matching coin on the correct network — e.g. USDT on BSC (BEP-20), not Ethereum or Tron. Wrong-chain transfers are unrecoverable.</p>
          <p>❤ Thank you for supporting ShortLinx!</p>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    // Wire close
    const closeBtn = modal.querySelector('.support-modal-close');
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('show')) closeModal();
    });

    // Copy buttons
    modal.querySelectorAll('.pay-copy').forEach(btn => {
      btn.addEventListener('click', async () => {
        const addr = btn.dataset.address;
        try {
          await navigator.clipboard.writeText(addr);
          btn.textContent = '✓ Copied!';
          btn.classList.add('copied');
          setTimeout(() => {
            btn.textContent = 'Copy address';
            btn.classList.remove('copied');
          }, 1600);
        } catch {
          btn.textContent = 'Copy failed — select manually';
          setTimeout(() => { btn.textContent = 'Copy address'; }, 2000);
        }
      });
    });
  }

  function openModal() {
    const modal = document.getElementById('supportModal');
    if (!modal) return;
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    const modal = document.getElementById('supportModal');
    if (!modal) return;
    modal.classList.remove('show');
    document.body.style.overflow = '';
  }
  window.__slxOpenSupport = openModal;

  // ─── Reminder (once per session, only on public pages) ───
  function maybeShowReminder() {
    try {
      // Only on pages that have a footer (public marketing pages)
      if (!document.querySelector('.footer')) return;
      if (sessionStorage.getItem('slx_support_reminder_seen')) return;

      setTimeout(() => {
        if (document.hidden) return;
        const toastFn = window.showToast || window.toast;
        if (typeof toastFn === 'function') {
          toastFn('❤ Enjoying ShortLinx? Consider supporting us ☕', 'success');
          sessionStorage.setItem('slx_support_reminder_seen', '1');
        }
      }, 45000); // 45 seconds
    } catch {}
  }
})();
