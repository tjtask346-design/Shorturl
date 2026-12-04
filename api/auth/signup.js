import bcrypt from 'bcryptjs';
import { getDb } from '../_db.js';
import { signToken, setAuthCookie } from '../_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email address' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (password.length > 72) return res.status(400).json({ error: 'Password too long' });

  const lowerEmail = email.toLowerCase().trim();
  const db = await getDb();
  const users = db.collection('users');

  const existing = await users.findOne({ email: lowerEmail });
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await users.insertOne({
    email: lowerEmail,
    passwordHash,
    createdAt: new Date(),
  });

  const token = signToken({ userId: result.insertedId.toString(), email: lowerEmail });
  setAuthCookie(res, token);
  return res.status(201).json({ email: lowerEmail });
}
