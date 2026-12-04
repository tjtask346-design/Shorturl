import jwt from 'jsonwebtoken';

const COOKIE = 'snip_auth';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET env var is not set');
  }
  return process.env.JWT_SECRET;
}

export function signToken(payload) {
  return jwt.sign(payload, secret(), { expiresIn: '30d' });
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  return header.split(';').reduce((acc, c) => {
    const [k, ...v] = c.trim().split('=');
    if (k) acc[k] = decodeURIComponent(v.join('='));
    return acc;
  }, {});
}

export function setAuthCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`
  );
}

export function clearAuthCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
}

export function getUser(req) {
  try {
    const token = parseCookies(req)[COOKIE];
    if (!token) return null;
    return jwt.verify(token, secret());
  } catch {
    return null;
  }
}
