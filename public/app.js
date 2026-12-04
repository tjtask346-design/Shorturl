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
  mobileMenu.querySelectorAll('a').forEach((a) =>
    a.addEventListener('click', () => {
      mobileMenu.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    })
  );
}

// Nav active state
const navLinks = document.querySelectorAll('.nav-link');
if (navLinks.length && 'IntersectionObserver' in window) {
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        navLinks.forEach((l) => l.classList.remove('active'));
        const a = document.querySelector(`.nav-link[href="#${e.target.id}"]`);
        if (a) a.classList.add('active');
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('section[id]').forEach((s) => obs.observe(s));
}

// Dashboard filter chips
document.querySelectorAll('.dash-filter .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.dash-filter .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
  });
});

// Toast
const toastEl = document.getElementById('toast');
let toastTimer;
function showToast(msg, type = 'success') {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// Shortener
const form = document.getElementById('shorten-form');
const longUrlInput = document.getElementById('longUrl');
const shortenBtn = document.getElementById('shortenBtn');
const formHint = document.getElementById('form-hint');
const resultDiv = document.getElementById('result');
const shortUrlLink = document.getElementById('shortUrl');
const copyBtn = document.getElementById('copyBtn');
const copyLabel = document.getElementById('copyLabel');

function setLoading(on) { shortenBtn.disabled = on; shortenBtn.classList.toggle('loading', on); }
function setHint(msg, type = '') { formHint.textContent = msg; formHint.className = `form-hint ${type}`; }

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setHint('');
    resultDiv.classList.add('hidden');
    let raw = longUrlInput.value.trim();
    if (!raw) return setHint('Please enter a URL.', 'error');
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    try { new URL(raw); } catch { return setHint("That doesn't look like a valid URL.", 'error'); }
    setLoading(true);
    try {
      const res = await fetch('/api/create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to shorten URL');
      shortUrlLink.textContent = data.shortUrl;
      shortUrlLink.href = data.shortUrl;
      resultDiv.classList.remove('hidden');
      setHint('Link created successfully.', 'success');
      showToast('Short link ready!');
      resultDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      setHint(err.message || 'Something went wrong.', 'error');
      showToast(err.message || 'Something went wrong.', 'error');
    } finally {
      setLoading(false);
    }
  });
}

if (copyBtn) {
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shortUrlLink.textContent);
      copyLabel.textContent = 'Copied!';
      showToast('Copied to clipboard');
      setTimeout(() => (copyLabel.textContent = 'Copy'), 1800);
    } catch { showToast('Could not copy', 'error'); }
  });
}

// Auth state
(async () => {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) return;
    const user = await res.json();

    // Desktop nav
    document.querySelectorAll('.nav-actions .nav-login, .nav-actions .nav-signup').forEach((el) => el.remove());
    const actions = document.querySelector('.nav-actions');
    if (actions && !actions.querySelector('.user-chip')) {
      const chip = document.createElement('span');
      chip.className = 'user-chip';
      chip.textContent = user.email;
      chip.title = user.email;
      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'btn btn-ghost';
      logoutBtn.textContent = 'Logout';
      logoutBtn.addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        location.reload();
      });
      const burger = actions.querySelector('.hamburger');
      actions.insertBefore(chip, burger);
      actions.insertBefore(logoutBtn, burger);
    }

    // Mobile menu
    const mobileActions = document.querySelector('.mobile-actions');
    if (mobileActions) {
      mobileActions.innerHTML = '';
      const chip = document.createElement('span');
      chip.className = 'user-chip';
      chip.textContent = user.email;
      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'btn btn-ghost';
      logoutBtn.textContent = 'Logout';
      logoutBtn.style.flex = '0 0 auto';
      logoutBtn.addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        location.reload();
      });
      mobileActions.appendChild(chip);
      mobileActions.appendChild(logoutBtn);
    }
  } catch {}
})();
