import bcrypt from 'bcryptjs';
import { getDb } from '../_db.js';
import { signToken, setAuthCookie } from '../_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const lowerEmail = email.toLowerCase().trim();
  const db = await getDb();
  const user = await db.collection('users').findOne({ email: lowerEmail });
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

  const token = signToken({ userId: user._id.toString(), email: user.email });
  setAuthCookie(res, token);
  return res.status(200).json({ email: user.email });
}
