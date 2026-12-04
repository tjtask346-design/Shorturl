import bcrypt from 'bcryptjs';
import { getDb } from '../_db.js';
import { signToken, setAuthCookie } from '../_auth.js';
import { rateLimit, getClientIp } from '../_rateLimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields required' });

  const cleanName = String(name).trim();
  if (cleanName.length < 2 || cleanName.length > 50) return res.status(400).json({ error: 'Name must be 2–50 characters' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });
  if (password.length < 6 || password.length > 72) return res.status(400).json({ error: 'Password must be 6–72 characters' });

  const db = await getDb();
  const ip = getClientIp(req);
  const rl = await rateLimit(db, `signup:${ip}`, 5, 3600);
  if (!rl.allowed) return res.status(429).json({ error: 'Too many signups. Try again later.' });

  const lowerEmail = email.toLowerCase().trim();
  const users = db.collection('users');
  if (await users.findOne({ email: lowerEmail })) return res.status(409).json({ error: 'Email already registered' });

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await users.insertOne({ name: cleanName, email: lowerEmail, passwordHash, emailVerified: false, createdAt: new Date(), updatedAt: new Date() });

  const token = signToken({ userId: result.insertedId.toString(), email: lowerEmail });
  setAuthCookie(res, token);
  return res.status(201).json({ name: cleanName, email: lowerEmail });
}
