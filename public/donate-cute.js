/* ═══════════════════════════════════════════════════
   Cute Donation Toast
   Shows playful "buy me a domain" nudge after shortens.
   ═══════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__slx_cute_donate_loaded) return;
  window.__slx_cute_donate_loaded = true;

  // ─── Tunables ─────────────────────────────────
  const TRIGGER_COUNTS    = [3, 8, 15, 25, 40, 60, 100]; // show on these shorten numbers
  const COOLDOWN_MS       = 15 * 60 * 1000;              // min gap between toasts
  const DISMISS_COOLDOWN  = 24 * 60 * 60 * 1000;         // × click → 24h silence
  const LATER_COOLDOWN    = 2  * 60 * 60 * 1000;         // "later" → 2h silence
  const SUPPORT_COOLDOWN  = 24 * 60 * 60 * 1000;         // clicked support → 24h
  const AUTO_HIDE_MS      = 14000;                       // auto-dismiss after 14s
  const SESSION_CAP       = 2;                           // max 2 toasts per tab

  // ─── Copy (randomized, cute) ─────────────────
  const MESSAGES = [
    {
      emoji: '🐣',
      title: "Oh hi, cute human! 👋",
      body: "That's link #{n} today. If ShortLinx made you smile, would you buy me a coffee?",
    },
    {
      emoji: '☕',
      title: "Psst… {n} links already!",
      body: "I run on a free server tier and a dream. One small coffee keeps the dream alive!",
    },
    {
      emoji: '🥺',
      title: "I'm not begging, but…",
      body: "…okay maybe a tiny bit. #{n} today! Donate to help me upgrade my domain someday?",
    },
    {
      emoji: '✨',
      title: "Feeling sparkly today?",
      body: "You've created {n} short links — each one made me smile. Want to keep the sparkles alive?",
    },
    {
      emoji: '💚',
      title: "You're wonderful!",
      body: "Every link you make brightens my day. If I brighten yours too, consider a tiny tip?",
    },
    {
      emoji: '🍕',
      title: "Hungry for more?",
      body: "That's #{n} today! My server's a little hungry too — feed it a coffee?",
    },
    {
      emoji: '🐱',
      title: "Meow~ Link #{n} ready!",
      body: "I'm just a small server trying my best. Any tip (even tiny) makes my whole day!",
    },
    {
      emoji: '🎈',
      title: "Party of {n} links!",
      body: "You're absolutely on fire today! If ShortLinx is worth it, buy me a domain sometime?",
    },
    {
      emoji: '🌈',
      title: "Little rainbow moment!",
      body: "{n} links and counting — thanks for using ShortLinx! A tip = a happy server. No pressure!",
    },
    {
      emoji: '🌟',
      title: "You're a star!",
      body: "Keep being awesome! If you'd like to fuel more starry features, buy me a domain ☕",
    },
  ];

  // ─── Helpers ──────────────────────────────────
  function getInt(key) { return parseInt(localStorage.getItem(key) || '0', 10); }
  function setInt(key, v) { localStorage.setItem(key, String(v)); }

  function shortenCount() {
    return parseInt(sessionStorage.getItem('slx_shorten_count') || '0', 10);
  }
  function bumpCount() {
    const n = shortenCount() + 1;
    sessionStorage.setItem('slx_shorten_count', String(n));
    return n;
  }

  function sessionShown() {
    return parseInt(sessionStorage.getItem('slx_cute_shown_session') || '0', 10);
  }
  function bumpSessionShown() {
    sessionStorage.setItem('slx_cute_shown_session', String(sessionShown() + 1));
  }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  // ─── Toast render ─────────────────────────────
  function showToast(count) {
    // Don't show if support modal is already open
    if (document.querySelector('.support-modal-backdrop.show')) return;

    // Remove any existing
    document.querySelectorAll('.cute-donation').forEach(el => el.remove());

    const msg = pick(MESSAGES);
    const title = msg.title;
    const body  = msg.body.replace(/\{n\}/g, count);

    const el = document.createElement('div');
    el.className = 'cute-donation';
    el.setAttribute('role', 'status');
    el.innerHTML = `
      <button class="cute-donation-close" aria-label="Dismiss" title="Don't show again for a day">×</button>
      <div class="cute-donation-emoji" aria-hidden="true">${msg.emoji}</div>
      <div class="cute-donation-body">
        <div class="cute-donation-title">${escapeHtml(title)}</div>
        <div class="cute-donation-text">${escapeHtml(body)}</div>
        <div class="cute-donation-actions">
          <button class="cute-donation-support">Buy me a coffee ☕</button>
          <button class="cute-donation-later">Maybe later</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);

    // Slide in
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));

    // Track
    setInt('slx_cute_last', Date.now());
    bumpSessionShown();

    // Auto-hide
    const autoHide = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 600);
    }, AUTO_HIDE_MS);

    // Wire actions
    el.querySelector('.cute-donation-close').addEventListener('click', () => {
      clearTimeout(autoHide);
      el.classList.remove('show');
      setTimeout(() => el.remove(), 600);
      setInt('slx_cute_dismissed', Date.now());
    });

    el.querySelector('.cute-donation-later').addEventListener('click', () => {
      clearTimeout(autoHide);
      el.classList.remove('show');
      setTimeout(() => el.remove(), 600);
      setInt('slx_cute_dismissed', Date.now() - DISMISS_COOLDOWN + LATER_COOLDOWN);
    });

    el.querySelector('.cute-donation-support').addEventListener('click', () => {
      clearTimeout(autoHide);
      el.classList.remove('show');
      setTimeout(() => el.remove(), 600);
      setInt('slx_cute_dismissed', Date.now() - DISMISS_COOLDOWN + SUPPORT_COOLDOWN);
      if (typeof window.__slxOpenSupport === 'function') {
        window.__slxOpenSupport();
      }
    });
  }

  // ─── Trigger logic ────────────────────────────
  function onShortenSuccess() {
    const count = bumpCount();

    // Session cap
    if (sessionShown() >= SESSION_CAP) return;

    // Global cooldown
    const now = Date.now();
    if (now - getInt('slx_cute_last') < COOLDOWN_MS) return;

    // Dismiss / later / support cooldowns
    if (now - getInt('slx_cute_dismissed') < DISMISS_COOLDOWN) return;

    // Only on trigger counts
    if (!TRIGGER_COUNTS.includes(count)) return;

    // Don't show on first-ever shorten (let them enjoy success)
    if (!localStorage.getItem('slx_ever_shortened')) {
      localStorage.setItem('slx_ever_shortened', '1');
      return;
    }

    showToast(count);
  }

  // ─── Observe result box visibility ────────────
  function watchResultBoxes() {
    const boxes = [
      document.getElementById('result'),         // index.html
      document.getElementById('createResult'),   // dashboard.html
    ].filter(Boolean);

    if (!boxes.length) return;

    let lastFire = 0;
    const observer = new MutationObserver(() => {
      const now = Date.now();
      if (now - lastFire < 800) return; // debounce
      lastFire = now;
      // If any result box is currently visible → success
      const visible = boxes.some(b => !b.classList.contains('hidden'));
      if (visible) onShortenSuccess();
    });

    boxes.forEach(b => observer.observe(b, { attributes: true, attributeFilter: ['class'] }));
  }

  // ─── Utils ────────────────────────────────────
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ─── Boot ─────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watchResultBoxes);
  } else {
    watchResultBoxes();
  }

  // ─── Test helper (dev only) ───────────────────
  window.__slxTestCuteDonate = function (n) {
    n = n || 3;
    sessionStorage.setItem('slx_shorten_count', String(n - 1));
    sessionStorage.setItem('slx_cute_shown_session', '0');
    localStorage.removeItem('slx_cute_last');
    localStorage.removeItem('slx_cute_dismissed');
    localStorage.setItem('slx_ever_shortened', '1');
    showToast(n);
  };
})();
