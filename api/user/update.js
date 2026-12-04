import { ObjectId } from 'mongodb';
import { getDb } from '../_db.js';
import { getUser } from '../_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { name } = req.body || {};
  const clean = String(name || '').trim();
  if (clean.length < 2 || clean.length > 50) return res.status(400).json({ error: 'Name must be 2–50 characters' });

  const db = await getDb();
  await db.collection('users').updateOne({ _id: new ObjectId(user.userId) }, { $set: { name: clean, updatedAt: new Date() } });
  return res.status(200).json({ ok: true, name: clean });
}
