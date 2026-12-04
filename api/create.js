import { nanoid } from 'nanoid';
import { getDb } from './_db.js';
import { getUser } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { url } = req.body || {};
  try { new URL(url); } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  const user = getUser(req);
  const db = await getDb();
  const code = nanoid(8);
  await db.collection('links').insertOne({
    code,
    url,
    userId: user ? user.userId : null,
    clicks: 0,
    createdAt: new Date(),
  });

  const origin = req.headers.origin || `https://${req.headers.host}`;
  return res.status(201).json({ shortUrl: `${origin}/${code}` });
}
