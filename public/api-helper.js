// Global fetch helper: adds credentials + CSRF header
window.slxFetch = async function (path, options = {}) {
  const opts = {
    credentials: 'include',
    ...options,
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  };
  const url = path.startsWith('http') ? path : window.SHORTLINX_CONFIG.API_BASE + path;
  return fetch(url, opts);
};
