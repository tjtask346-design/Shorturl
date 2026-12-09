/* ═══════════════════════════════════════════════════
   ShortLinx — Page Transitions & Micro-interactions
   ═══════════════════════════════════════════════════ */
(function () {
  'use strict';

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function onReady(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  // ─── Page enter animation ─────────────────────────
  onReady(() => {
    document.body.classList.add('page-enter');
    setTimeout(() => document.body.classList.remove('page-enter'), 800);
  });

  // ─── View Transitions for internal navigation ─────
  if (document.startViewTransition && !prefersReduced) {
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href) return;
      if (
        href.startsWith('#') ||
        href.startsWith('http') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:') ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
        link.href === window.location.href
      ) return;

      e.preventDefault();
      document.body.classList.add('page-exit');
      document.startViewTransition(() => {
        window.location.href = href;
      });
    });
  }

  // ─── Scroll reveal ────────────────────────────────
  if ('IntersectionObserver' in window && !prefersReduced) {
    const revealObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

    onReady(() => {
      document.querySelectorAll(
        'section, .clay-card, .feature-card, .promo-card, .stat, .page-content, .auth-card'
      ).forEach((el) => {
        if (!el.classList.contains('reveal')) el.classList.add('reveal');
        revealObs.observe(el);
      });
    });
  } else {
    // No IO support → show everything
    onReady(() => {
      document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
    });
  }

  // ─── Ripple effect on buttons ─────────────────────
  if (!prefersReduced) {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn, .mini-btn, button.primary, .hamburger');
      if (!btn || btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const x = (e.clientX || rect.left + rect.width / 2) - rect.left - size / 2;
      const y = (e.clientY || rect.top + rect.height / 2) - rect.top - size / 2;
      const ink = document.createElement('span');
      ink.className = 'ripple-ink';
      ink.style.width = ink.style.height = size + 'px';
      ink.style.left = x + 'px';
      ink.style.top = y + 'px';
      btn.appendChild(ink);
      setTimeout(() => ink.remove(), 650);
    });
  }

  // ─── Smooth anchor scroll ─────────────────────────
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href === '#') return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  });

  // ─── Mobile menu enhancements ─────────────────────
  onReady(() => {
    const hamburger = document.querySelector('.hamburger');
    const mobileMenu = document.getElementById('mobile-menu');
    if (!hamburger || !mobileMenu) return;

    // Scroll lock when menu open
    const mo = new MutationObserver(() => {
      const isOpen = mobileMenu.classList.contains('open');
      document.body.style.overflow = isOpen ? 'hidden' : '';
    });
    mo.observe(mobileMenu, { attributes: true, attributeFilter: ['class'] });

    // Click outside → close
    document.addEventListener('click', (e) => {
      if (!mobileMenu.classList.contains('open')) return;
      if (mobileMenu.contains(e.target) || hamburger.contains(e.target)) return;
      close();
    });
    // Escape → close
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileMenu.classList.contains('open')) close();
    });
    function close() {
      mobileMenu.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }
  });

  // ─── Input focus tracking ─────────────────────────
  document.addEventListener('focusin', (e) => {
    if (e.target.matches('input, textarea, select')) {
      e.target.closest('.input-wrap, .auth-field, .create-field')
        ?.classList.add('is-focused');
    }
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.matches('input, textarea, select')) {
      e.target.closest('.input-wrap, .auth-field, .create-field')
        ?.classList.remove('is-focused');
    }
  });
})();
