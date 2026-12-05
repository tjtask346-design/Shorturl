import crypto from 'crypto';
export function getClientIp(req) {
  return (req.headers['x-forwarded-for']?.split(',')[0].trim()
    || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}
export function visitorHash(req) {
  const ip = getClientIp(req), ua = req.headers['user-agent'] || '';
  return crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 16);
}
export function deviceType(ua = '') {
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}
export function browserName(ua = '') {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua)) return 'Opera';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Other';
}
export function referrerDomain(ref = '') {
  try { return new URL(ref).hostname || 'direct'; } catch { return 'direct'; }
}
