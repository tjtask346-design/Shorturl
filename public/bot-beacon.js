/* ═══════════════════════════════════════════════════
   Silent Bot Beacon
   Runs on page load, collects anonymous fingerprint,
   POSTs to /api/verify-visit. Server scores and logs.
   User sees nothing — no UI, no delay.
   ═══════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__slx_bot_beacon_loaded) return;
  window.__slx_bot_beacon_loaded = true;

  function gatherFingerprint() {
    let canvasHash = '';
    try {
      const c = document.createElement('canvas');
      c.width = 200; c.height = 40;
      const ctx = c.getContext('2d');
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#f60';
      ctx.fillRect(125, 1, 62, 20);
      ctx.fillStyle = '#069';
      ctx.fillText('ShortLinx ❤ こんにちは', 2, 15);
      ctx.fillStyle = 'rgba(102,204,0,0.7)';
      ctx.fillText('ShortLinx ❤ こんにちは', 4, 17);
      canvasHash = c.toDataURL().slice(-32);
    } catch {}

    let webglVendor = '';
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) webglVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '';
      }
    } catch {}

    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch {}

    return {
      langs: navigator.languages ? Array.from(navigator.languages) : [],
      tz,
      hc: navigator.hardwareConcurrency || 0,
      mem: navigator.deviceMemory || 0,
      screen: `${screen.width}x${screen.height}`,
      dpr: window.devicePixelRatio || 1,
      canvasHash,
      webglVendor,
      touch: navigator.maxTouchPoints > 0,
    };
  }

  async function report() {
    try {
      // Only run once per session
      if (sessionStorage.getItem('slx_beacon_sent')) return;
      sessionStorage.setItem('slx_beacon_sent', '1');

      const cfg = window.SHORTLINX_CONFIG || {};
      const base = cfg.API_BASE || 'https://shorturl-whiq.onrender.com';
      const fp = gatherFingerprint();

      const res = await fetch(base + '/api/verify-visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify(fp),
      });
      if (!res.ok) return;

      const d = await res.json();
      if (d.likelyBot) {
        // Flag this session — donation toast, etc. can check this
        window.__slx_likely_bot = true;
        document.documentElement.setAttribute('data-likely-bot', 'true');
      }
    } catch {}
  }

  // Delay 800ms — don't compete with critical rendering
  if (document.readyState === 'complete') {
    setTimeout(report, 800);
  } else {
    window.addEventListener('load', () => setTimeout(report, 800));
  }
})();
