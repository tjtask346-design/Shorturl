import { ObjectId } from 'mongodb';
import { getDb } from '../_db.js';
import { getUser } from '../_auth.js';

export default async function handler(req, res) {
  const token = getUser(req);
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    const db = await getDb();
    const u = await db.collection('users').findOne({ _id: new ObjectId(token.userId) });
    if (!u) return res.status(401).json({ error: 'Not authenticated' });
    return res.status(200).json({ userId: token.userId, email: u.email, name: u.name || u.email.split('@')[0] });
  } catch {
    return res.status(401).json({ error: 'Not authenticated' });
  }
}
