import { getDb } from './_db.js';
import { getUser } from './_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const db = await getDb();
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const skip = (page - 1) * limit;
  const filter = { userId: user.userId };

  const [items, total] = await Promise.all([
    db.collection('links').find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    db.collection('links').countDocuments(filter),
  ]);

  const origin = `https://${req.headers.host}`;
  return res.status(200).json({
    page, limit, total, totalPages: Math.ceil(total / limit) || 1,
    links: items.map(l => ({
      id: l._id.toString(), code: l.code, url: l.url,
      shortUrl: `${origin}/${l.code}`, clicks: l.clicks || 0,
      customAlias: l.customAlias || null, createdAt: l.createdAt,
    })),
  });
}
