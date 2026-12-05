window.slxFetch = async function (path, options = {}) {
  let token = null;
  try {
    token = window.slxGetToken ? await window.slxGetToken() : localStorage.getItem('slx_idToken');
  } catch { token = localStorage.getItem('slx_idToken'); }

  const url = path.startsWith('http') ? path : window.SHORTLINX_CONFIG.API_BASE + path;
  return fetch(url, {
    ...options,
    credentials: 'omit',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
};
