import dns from 'dns/promises';

const PRIVATE_HOSTS = ['localhost','127.0.0.1','0.0.0.0','::1','169.254.169.254'];
const PRIVATE_RANGES = [
  /^10\./, /^172\.(1[6-9]|2[0-9]|3[01])\./, /^192\.168\./,
  /^127\./, /^169\.254\./, /^0\./,
  /^::1$/, /^fc00:/i, /^fd00:/i, /^fe80:/i,
];

export async function validatePublicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return { ok: false, error: 'Invalid URL' }; }
  if (!['http:', 'https:'].includes(u.protocol)) return { ok: false, error: 'Only http/https allowed' };
  if (!u.hostname) return { ok: false, error: 'Missing hostname' };
  if (PRIVATE_HOSTS.includes(u.hostname.toLowerCase())) return { ok: false, error: 'Private hosts blocked' };
  if (u.port && !['80','443',''].includes(u.port)) return { ok: false, error: 'Custom ports blocked' };

  try {
    const addrs = await dns.lookup(u.hostname, { all: true });
    for (const a of addrs) {
      if (PRIVATE_RANGES.some(r => r.test(a.address))) {
        return { ok: false, error: 'URL resolves to private address' };
      }
    }
  } catch { /* DNS failure = allow (target may not exist yet) */ }

  return { ok: true, url: u.toString() };
}
