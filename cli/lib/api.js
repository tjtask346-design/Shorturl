import { getAccessToken } from './auth.js';
import { readConfig } from './config.js';

export async function apiFetch(path, options = {}) {
  const cfg = await readConfig();
  const token = await getAccessToken();
  const url = path.startsWith('http') ? path : cfg.apiBase + path;
  return fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
}
