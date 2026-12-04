import bcrypt from 'bcryptjs';
import { getDb } from '../_db.js';
import { signToken, setAuthCookie } from '../_auth.js';
import { rateLimit, getClientIp } from '../_rateLimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const db = await getDb();
  const ip = getClientIp(req);
  const rl = await rateLimit(db, `login:${ip}`, 10, 60);
  if (!rl.allowed) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });

  const lowerEmail = email.toLowerCase().trim();
  const u = await db.collection('users').findOne({ email: lowerEmail });
  if (!u) return res.status(401).json({ error: 'Invalid email or password' });

  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

  const token = signToken({ userId: u._id.toString(), email: u.email });
  setAuthCookie(res, token);
  return res.status(200).json({ name: u.name || u.email.split('@')[0], email: u.email });
}
