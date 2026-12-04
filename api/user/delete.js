import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import { getDb } from '../_db.js';
import { getUser, clearAuthCookie } from '../_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { password } = req.body || {};
  if (!password) return res.status(400).json({ error: 'Password required to delete account' });

  const db = await getDb();
  const u = await db.collection('users').findOne({ _id: new ObjectId(user.userId) });
  if (!u) return res.status(404).json({ error: 'User not found' });

  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Password is incorrect' });

  const linkIds = (await db.collection('links').find({ userId: user.userId }).project({ _id: 1 }).toArray()).map(l => l._id);
  if (linkIds.length) await db.collection('clickEvents').deleteMany({ linkId: { $in: linkIds } });
  await db.collection('links').deleteMany({ userId: user.userId });
  await db.collection('users').deleteOne({ _id: u._id });
  clearAuthCookie(res);
  return res.status(200).json({ ok: true });
}
