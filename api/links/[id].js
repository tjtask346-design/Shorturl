import { ObjectId } from 'mongodb';
import { getDb } from '../_db.js';
import { getUser } from '../_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });

  const { id } = req.query;
  if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'Invalid id' });

  const db = await getDb();
  const coll = db.collection('links');
  const _id = new ObjectId(id);
  const doc = await coll.findOne({ _id, userId: user.userId });
  if (!doc) return res.status(404).json({ error: 'Link not found' });

  if (req.method === 'GET') {
    const origin = `https://${req.headers.host}`;
    return res.status(200).json({
      id: doc._id.toString(), code: doc.code, url: doc.url,
      shortUrl: `${origin}/${doc.code}`, clicks: doc.clicks || 0,
      customAlias: doc.customAlias || null, createdAt: doc.createdAt,
    });
  }

  if (req.method === 'PATCH') {
    const { customAlias } = req.body || {};
    if (!customAlias) return res.status(400).json({ error: 'customAlias required' });
    const alias = String(customAlias).trim();
    if (!/^[a-zA-Z0-9_-]{3,24}$/.test(alias)) return res.status(400).json({ error: 'Invalid alias format' });
    const clash = await db.collection('links').findOne({ code: alias, _id: { $ne: _id } });
    if (clash) return res.status(409).json({ error: 'Alias already taken' });
    await coll.updateOne({ _id }, { $set: { code: alias, customAlias: alias } });
    return res.status(200).json({ ok: true, code: alias });
  }

  if (req.method === 'DELETE') {
    await db.collection('clickEvents').deleteMany({ linkId: _id });
    await coll.deleteOne({ _id });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
