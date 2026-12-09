import { readConfig, writeConfig } from './config.js';

let cachedToken = null;
let cachedExpiry = 0;

export async function getAccessToken(force = false) {
  if (!force && cachedToken && Date.now() < cachedExpiry - 60_000) {
    return cachedToken;
  }
  const cfg = await readConfig();
  if (!cfg.refreshToken) {
    throw new Error('Not logged in. Run: shortlinx login');
  }
  const res = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${cfg.firebaseApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: cfg.refreshToken,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    const code = data?.error?.message || 'unknown';
    if (['INVALID_REFRESH_TOKEN', 'TOKEN_EXPIRED', 'USER_DISABLED'].includes(code)) {
      throw new Error('Session expired. Please run: shortlinx login');
    }
    throw new Error('Token refresh failed: ' + code);
  }
  cachedToken = data.id_token;
  cachedExpiry = Date.now() + parseInt(data.expires_in || '3600', 10) * 1000;
  if (data.refresh_token && data.refresh_token !== cfg.refreshToken) {
    await writeConfig({ ...cfg, refreshToken: data.refresh_token });
  }
  return cachedToken;
}

export async function validateRefreshToken(refreshToken, firebaseApiKey) {
  const res = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${firebaseApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok) return { ok: false, error: data?.error?.message || 'invalid' };
  return { ok: true, idToken: data.id_token };
}
