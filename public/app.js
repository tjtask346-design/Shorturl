// Theme
(function () {
  const root = document.documentElement;
  const btn = document.getElementById('themeToggle');
  function apply(theme) {
    if (theme === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    if (btn) btn.setAttribute('aria-pressed', String(theme === 'light'));
  }
  const saved = (() => { try { return localStorage.getItem('aimlinx-theme'); } catch { return null; } })();
  apply(saved === 'light' ? 'light' : 'dark');
  if (btn) btn.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    apply(next);
    try { localStorage.setItem('aimlinx-theme', next); } catch {}
  });
})();

// Year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// Mobile menu
const hamburger = document.querySelector('.hamburger');
const mobileMenu = document.getElementById('mobile-menu');
if (hamburger && mobileMenu) {
  hamburger.addEventListener('click', () => {
    const open = mobileMenu.classList.toggle('open');
    hamburger.classList.toggle('open', open);
    hamburger.setAttribute('aria-expanded', String(open));
  });
  mobileMenu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    mobileMenu.classList.remove('open'); hamburger.classList.remove('open'); hamburger.setAttribute('aria-expanded', 'false');
  }));
}

// Nav active
const navLinks = document.querySelectorAll('.nav-link');
if (navLinks.length && 'IntersectionObserver' in window) {
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) {
      navLinks.forEach(l => l.classList.remove('active'));
      const a = document.querySelector(`.nav-link[href="#${e.target.id}"]`); if (a) a.classList.add('active');
    }});
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('section[id]').forEach(s => obs.observe(s));
}

// Filter chips
document.querySelectorAll('.dash-filter .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.dash-filter .chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

// Toast
const toastEl = document.getElementById('toast');
let toastTimer;
function showToast(msg, type = 'success') {
  if (!toastEl) return;
  toastEl.textContent = msg; toastEl.className = `toast show ${type}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}
window.showToast = showToast;

// Shortener
const form = document.getElementById('shorten-form');
const longUrlInput = document.getElementById('longUrl');
const aliasInput = document.getElementById('customAlias');
const shortenBtn = document.getElementById('shortenBtn');
const formHint = document.getElementById('form-hint');
const resultDiv = document.getElementById('result');
const shortUrlLink = document.getElementById('shortUrl');
const copyBtn = document.getElementById('copyBtn');
const openBtn = document.getElementById('openBtn');
const shareBtn = document.getElementById('shareBtn');
const copyLabel = document.getElementById('copyLabel');

function setLoading(on) { if (!shortenBtn) return; shortenBtn.disabled = on; shortenBtn.classList.toggle('loading', on); }
function setHint(msg, type = '') { if (!formHint) return; formHint.textContent = msg; formHint.className = `form-hint ${type}`; }

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); setHint(''); resultDiv.classList.add('hidden');
    let raw = longUrlInput.value.trim();
    if (!raw) return setHint('Please enter a URL.', 'error');
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    try { new URL(raw); } catch { return setHint("That doesn't look like a valid URL.", 'error'); }
    const body = { url: raw };
    if (aliasInput && aliasInput.value.trim()) {
      const alias = aliasInput.value.trim().toLowerCase();
      if (!/^[a-z0-9-]{3,40}$/.test(alias)) {
        return setHint('Alias must be 3–40 chars: lowercase letters, numbers, hyphens', 'error');
      }
      body.customAlias = alias;
    }
    setLoading(true);
    try {
      const res = await slxFetch('/api/links/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed');
      shortUrlLink.textContent = data.shortUrl; shortUrlLink.href = data.shortUrl;
      openBtn.href = data.shortUrl;
      resultDiv.classList.remove('hidden');
      setHint('Link created successfully.', 'success');
      showToast('Short link ready!');
    } catch (err) { setHint(err.message, 'error'); showToast(err.message, 'error'); }
    finally { setLoading(false); }
  });
}

if (copyBtn) copyBtn.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(shortUrlLink.textContent); copyLabel.textContent = 'Copied!'; showToast('Copied'); setTimeout(() => copyLabel.textContent = 'Copy', 1800); }
  catch { showToast('Copy failed', 'error'); }
});

if (shareBtn) shareBtn.addEventListener('click', async () => {
  const url = shortUrlLink.textContent;
  if (!url || url === '—') return;
  if (navigator.share) {
    try { await navigator.share({ url }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(url); showToast('Link copied (share not supported)'); } catch {}
  }
});

async function doLogout(){try{const {signOut}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js');if(window.slxAuth)await signOut(window.slxAuth);}catch(e){}localStorage.removeItem('slx_idToken');location.reload();}


// Live alias check (debounced)
let aliasCheckTimer;
if (aliasInput) {
  aliasInput.addEventListener('input', () => {
    clearTimeout(aliasCheckTimer);
    const hint = document.getElementById('alias-hint');
    if (!hint) return;
    const alias = aliasInput.value.trim().toLowerCase();
    if (!alias) { hint.textContent = ''; hint.className = 'form-hint'; return; }
    if (!/^[a-z0-9-]{3,40}$/.test(alias)) {
      hint.textContent = '3–40 chars: lowercase letters, numbers, hyphens only';
      hint.className = 'form-hint error';
      return;
    }
    hint.textContent = 'Checking…'; hint.className = 'form-hint';
    aliasCheckTimer = setTimeout(async () => {
      try {
        const r = await slxFetch('/api/aliases/check/' + encodeURIComponent(alias));
        const d = await r.json();
        if (d.available) { hint.textContent = '✓ Available'; hint.className = 'form-hint success'; }
        else if (d.reason === 'taken') { hint.textContent = '✗ Already taken — choose another'; hint.className = 'form-hint error'; }
        else if (d.reason === 'cooldown') { hint.textContent = '✗ Released — available ' + new Date(d.cooldownUntil).toLocaleDateString(); hint.className = 'form-hint error'; }
        else if (d.reason === 'reserved_word') { hint.textContent = '✗ Reserved word — choose another'; hint.className = 'form-hint error'; }
        else if (d.reason === 'invalid') { hint.textContent = '✗ Invalid format'; hint.className = 'form-hint error'; }
        else { hint.textContent = ''; hint.className = 'form-hint'; }
      } catch { hint.textContent = ''; hint.className = 'form-hint'; }
    }, 400);
  });
}

// Auth nav state + shortener gate
(async () => {
  const gate = document.getElementById('shortener-gate');
  const body = document.getElementById('shortener-body');
  try {
    const res = await slxFetch('/api/auth/me');
    if (!res.ok) {
      if (gate) gate.classList.remove('hidden');
      if (body) body.classList.add('hidden');
      return;
    }
    if (gate) gate.classList.add('hidden');
    if (body) body.classList.remove('hidden');
    const user = await res.json();
    const label = user.name || user.email;

    document.querySelectorAll('.nav-actions .nav-login, .nav-actions .nav-signup').forEach(el => el.remove());
    const actions = document.querySelector('.nav-actions');
    if (actions && !actions.querySelector('.user-chip')) {
      const chip = document.createElement('a');
      chip.className = 'user-chip'; chip.href = '/dashboard.html';
      chip.textContent = label; chip.title = user.email;
      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'btn btn-ghost'; logoutBtn.textContent = 'Logout';
      logoutBtn.addEventListener('click', async () => { await doLogout(); });
      const burger = actions.querySelector('.hamburger');
      actions.insertBefore(chip, burger);
      actions.insertBefore(logoutBtn, burger);
    }

    const mobileActions = document.querySelector('.mobile-actions');
    if (mobileActions) {
      mobileActions.innerHTML = '';
      const chip = document.createElement('a');
      chip.className = 'user-chip'; chip.href = '/dashboard.html'; chip.textContent = label;
      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'btn btn-ghost'; logoutBtn.textContent = 'Logout'; logoutBtn.style.flex = '0 0 auto';
      logoutBtn.addEventListener('click', async () => { await doLogout(); });
      mobileActions.appendChild(chip); mobileActions.appendChild(logoutBtn);
    }
  } catch {
    if (gate) gate.classList.remove('hidden');
    if (body) body.classList.add('hidden');
  }
})();
