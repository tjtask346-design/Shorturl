import { ObjectId } from 'mongodb';
import { getDb } from '../../_db.js';
import { getUser } from '../../_auth.js';

function rangeStart(range) {
  const d = new Date();
  if (range === '7d') d.setDate(d.getDate() - 7);
  else if (range === '30d') d.setDate(d.getDate() - 30);
  else if (range === '90d') d.setDate(d.getDate() - 90);
  else return null;
  return d;
}

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { id } = req.query;
  if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'Invalid id' });

  const db = await getDb();
  const linkId = new ObjectId(id);
  const link = await db.collection('links').findOne({ _id: linkId, userId: user.userId });
  if (!link) return res.status(404).json({ error: 'Link not found' });

  const range = req.query.range || '30d';
  const start = rangeStart(range);
  const match = { linkId, ...(start ? { timestamp: { $gte: start } } : {}) };

  const [uniqueAgg, byDay, byRef, byDev, byBr] = await Promise.all([
    db.collection('clickEvents').aggregate([
      { $match: match }, { $group: { _id: '$visitorHash' } }, { $count: 'n' }
    ]).toArray(),
    db.collection('clickEvents').aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]).toArray(),
    db.collection('clickEvents').aggregate([
      { $match: match }, { $group: { _id: '$referrer', count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 10 }
    ]).toArray(),
    db.collection('clickEvents').aggregate([
      { $match: match }, { $group: { _id: '$deviceType', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]).toArray(),
    db.collection('clickEvents').aggregate([
      { $match: match }, { $group: { _id: '$browser', count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 10 }
    ]).toArray(),
  ]);

  return res.status(200).json({
    link: {
      id: link._id.toString(), code: link.code, url: link.url,
      shortUrl: `https://${req.headers.host}/${link.code}`,
      clicks: link.clicks || 0, createdAt: link.createdAt,
    },
    range,
    totals: {
      clicks: byDay.reduce((s, d) => s + d.count, 0),
      uniqueVisitors: uniqueAgg[0]?.n || 0,
    },
    byDay: byDay.map(d => ({ date: d._id, count: d.count })),
    referrers: byRef.map(d => ({ name: d._id || 'direct', count: d.count })),
    devices: byDev.map(d => ({ name: d._id || 'unknown', count: d.count })),
    browsers: byBr.map(d => ({ name: d._id || 'unknown', count: d.count })),
  });
}
