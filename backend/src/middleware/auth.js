import { verifyToken } from '../utils/jwt.js';

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  return header.split(';').reduce((acc, c) => {
    const [k, ...v] = c.trim().split('=');
    if (k) acc[k] = decodeURIComponent(v.join('='));
    return acc;
  }, {});
}
export function requireAuth(req, res, next) {
  const token = parseCookies(req)['slx_auth'];
  const payload = token ? verifyToken(token) : null;
  if (!payload) return res.status(401).json({ error: 'Not authenticated' });
  req.user = payload;
  next();
}
export function optionalAuth(req, res, next) {
  const token = parseCookies(req)['slx_auth'];
  req.user = token ? verifyToken(token) : null;
  next();
}
export function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('slx_auth', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}
export function clearAuthCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('slx_auth', {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });
}
