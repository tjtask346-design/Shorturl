import { Router } from 'express';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { nanoid } from 'nanoid';
import { getDb } from '../db.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { createLimiter } from '../middleware/rateLimit.js';
import { validatePublicUrl } from '../utils/urlValidator.js';
import { config } from '../config.js';

const router = Router();
const RESERVED = new Set(['api','login','signup','dashboard','about','faq','contact','analytics','link','privacy','terms','admin','static','_next','_vercel','health']);

const CreateSchema = z.object({
  url: z.string().trim().max(2048),
  customAlias: z.string().trim().regex(/^[a-zA-Z0-9_-]{3,24}$/).optional().nullable(),
});

router.post('/create', createLimiter, optionalAuth, async (req, res, next) => {
  try {
    const parsed = CreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });
    const v = await validatePublicUrl(parsed.data.url);
    if (!v.ok) return res.status(400).json({ error: v.error });

    const db = await getDb();
    let code;
    if (parsed.data.customAlias) {
      const alias = parsed.data.customAlias;
      if (RESERVED.has(alias.toLowerCase())) return res.status(400).json({ error: 'Alias reserved' });
      code = alias;
    } else {
      code = nanoid(8);
      for (let i = 0; i < 3 && await db.collection('links').findOne({ code }); i++) code = nanoid(8);
    }

    try {
      await db.collection('links').insertOne({
        code, url: v.url, userId: req.user?.userId || null,
        customAlias: parsed.data.customAlias || null,
        clicks: 0, createdAt: new Date(),
      });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'Alias taken' });
      throw err;
    }
    res.status(201).json({ shortUrl: `${config.frontendUrl}/${code}`, code });
  } catch (e) { next(e); }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;
    const filter = { userId: req.user.userId };
    const [items, total, agg] = await Promise.all([
      db.collection('links').find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('links').countDocuments(filter),
      db.collection('links').aggregate([
        { $match: filter },
        { $group: { _id: null, totalClicks: { $sum: '$clicks' } } },
      ]).toArray(),
    ]);
    const totalClicks = agg[0]?.totalClicks || 0;
    res.json({
      page, limit, total, totalPages: Math.ceil(total / limit) || 1,
      totalClicks,
      avgClicks: total ? Math.round(totalClicks / total) : 0,
      links: items.map(l => ({
        id: l._id.toString(), code: l.code, url: l.url,
        shortUrl: `${config.frontendUrl}/${l.code}`,
        clicks: l.clicks || 0, customAlias: l.customAlias || null, createdAt: l.createdAt,
      })),
    });
  } catch (e) { next(e); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const l = await db.collection('links').findOne({ _id: new ObjectId(req.params.id), userId: req.user.userId });
    if (!l) return res.status(404).json({ error: 'Not found' });
    res.json({ id: l._id.toString(), code: l.code, url: l.url, shortUrl: `${config.frontendUrl}/${l.code}`, clicks: l.clicks || 0, customAlias: l.customAlias || null, createdAt: l.createdAt });
  } catch (e) { next(e); }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const { customAlias } = req.body || {};
    if (!customAlias || !/^[a-zA-Z0-9_-]{3,24}$/.test(customAlias)) return res.status(400).json({ error: 'Invalid alias' });
    if (RESERVED.has(customAlias.toLowerCase())) return res.status(400).json({ error: 'Alias reserved' });
    const db = await getDb();
    const clash = await db.collection('links').findOne({ code: customAlias, _id: { $ne: new ObjectId(req.params.id) } });
    if (clash) return res.status(409).json({ error: 'Alias taken' });
    try {
      const r = await db.collection('links').updateOne(
        { _id: new ObjectId(req.params.id), userId: req.user.userId },
        { $set: { code: customAlias, customAlias } }
      );
      if (!r.matchedCount) return res.status(404).json({ error: 'Not found' });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'Alias taken' });
      throw err;
    }
    res.json({ ok: true, code: customAlias });
  } catch (e) { next(e); }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const _id = new ObjectId(req.params.id);
    const l = await db.collection('links').findOne({ _id, userId: req.user.userId });
    if (!l) return res.status(404).json({ error: 'Not found' });
    await db.collection('clickEvents').deleteMany({ linkId: _id });
    await db.collection('links').deleteOne({ _id });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/:id/analytics', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const linkId = new ObjectId(req.params.id);
    const link = await db.collection('links').findOne({ _id: linkId, userId: req.user.userId });
    if (!link) return res.status(404).json({ error: 'Not found' });

    const range = req.query.range || '30d';
    const d = new Date();
    if (range === '7d') d.setDate(d.getDate() - 7);
    else if (range === '30d') d.setDate(d.getDate() - 30);
    else if (range === '90d') d.setDate(d.getDate() - 90);
    const match = { linkId, ...(range !== 'all' ? { timestamp: { $gte: d } } : {}) };

    const [uniqueAgg, byDay, byRef, byDev, byBr] = await Promise.all([
      db.collection('clickEvents').aggregate([{ $match: match }, { $group: { _id: '$visitorHash' } }, { $count: 'n' }]).toArray(),
      db.collection('clickEvents').aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
      db.collection('clickEvents').aggregate([{ $match: match }, { $group: { _id: '$referrer', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]).toArray(),
      db.collection('clickEvents').aggregate([{ $match: match }, { $group: { _id: '$deviceType', count: { $sum: 1 } } }, { $sort: { count: -1 } }]).toArray(),
      db.collection('clickEvents').aggregate([{ $match: match }, { $group: { _id: '$browser', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }]).toArray(),
    ]);

    res.json({
      link: { id: link._id.toString(), code: link.code, url: link.url, shortUrl: `${config.frontendUrl}/${link.code}`, clicks: link.clicks || 0, createdAt: link.createdAt },
      range,
      totals: { clicks: byDay.reduce((s, x) => s + x.count, 0), uniqueVisitors: uniqueAgg[0]?.n || 0 },
      byDay: byDay.map(x => ({ date: x._id, count: x.count })),
      referrers: byRef.map(x => ({ name: x._id || 'direct', count: x.count })),
      devices: byDev.map(x => ({ name: x._id || 'unknown', count: x.count })),
      browsers: byBr.map(x => ({ name: x._id || 'unknown', count: x.count })),
    });
  } catch (e) { next(e); }
});

export default router;
