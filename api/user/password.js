import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { getDb } from '../_db.js';
import { getUser } from '../_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Both passwords required' });
  if (newPassword.length < 6 || newPassword.length > 72) return res.status(400).json({ error: 'New password must be 6–72 characters' });

  const db = await getDb();
  const u = await db.collection('users').findOne({ _id: new ObjectId(user.userId) });
  if (!u) return res.status(404).json({ error: 'User not found' });

  const ok = await bcrypt.compare(currentPassword, u.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Current password is incorrect' });

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await db.collection('users').updateOne({ _id: u._id }, { $set: { passwordHash, updatedAt: new Date() } });
  return res.status(200).json({ ok: true });
}
