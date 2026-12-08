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
const RESERVED = new Set([
  'api','login','signup','register','dashboard','settings','auth','support','help',
  'about','faq','contact','analytics','link','privacy','terms','admin','static',
  '_next','_vercel','health','aliases','me','account'
]);
const ALIAS_RE = /^[a-z0-9-]{3,40}$/;

const CreateSchema = z.object({
  url: z.string().trim().max(2048),
  customAlias: z.string().trim().regex(ALIAS_RE).optional().nullable(),
});

// ─── helpers ──────────────────────────────────────────────────
async function claimAlias(db, { alias, ownerUid, linkId, reason = 'claimed' }) {
  const now = new Date();
  // 1) Try to reuse a released alias whose cooldown has expired
  const reused = await db.collection('aliases').findOneAndUpdate(
    {
      alias,
      status: 'released',
      $or: [{ cooldownUntil: null }, { cooldownUntil: { $lte: now } }],
    },
    {
      $set: {
        ownerUid, status: 'reserved', linkId,
        updatedAt: now, releasedAt: null, cooldownUntil: null, pendingTransfer: null,
      },
      $push: { history: { ownerUid, from: now, to: null, reason } },
    },
    { returnDocument: 'after' }
  );
  if (reused) return reused;

  // 2) Fresh insert
  try {
    await db.collection('aliases').insertOne({
      alias, ownerUid, status: 'reserved', linkId,
      history: [{ ownerUid, from: now, to: null, reason }],
      createdAt: now, updatedAt: now,
      releasedAt: null, cooldownUntil: null, pendingTransfer: null,
    });
    return null;
  } catch (err) {
    if (err.code === 11000) {
      // Reserved by someone else, or released but cooldown not yet expired
      throw Object.assign(new Error('ALIAS_TAKEN'), { code: 'ALIAS_TAKEN' });
    }
    throw err;
  }
}

async function pushHistory(db, alias, entry) {
  await db.collection('aliases').updateOne(
    { alias },
    { $push: { history: entry }, $set: { updatedAt: new Date() } }
  );
}

// ─── CREATE ───────────────────────────────────────────────────
router.post('/create', createLimiter, optionalAuth, async (req, res, next) => {
  try {
    const parsed = CreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input (alias: lowercase a-z, 0-9, -, 3-40 chars)' });

    const v = await validatePublicUrl(parsed.data.url);
    if (!v.ok) return res.status(400).json({ error: v.error });

    const db = await getDb();
    const ownerUid = req.user?.firebaseUid || null;

    let code;
    if (parsed.data.customAlias) {
      const alias = parsed.data.customAlias;
      if (RESERVED.has(alias)) return res.status(400).json({ error: 'Alias reserved' });
      code = alias;
    } else {
      // fallback auto-gen (only if user didn't pick one)
      do { code = nanoid(8).toLowerCase().replace(/[^a-z0-9]/g, ''); }
      while (code.length < 8 || await db.collection('links').findOne({ code }));
    }

    // Insert link first
    let linkId;
    try {
      const ins = await db.collection('links').insertOne({
        code,
        url: v.url,
        userId: req.user?.userId || null,
        customAlias: parsed.data.customAlias || null,
        clicks: 0,
        isActive: true,
        storageProvider: 'mongodb',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      linkId = ins.insertedId;
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This alias is already taken. Please choose another one.' });
      throw err;
    }

    // Register alias ownership
    if (ownerUid) {
      try {
        await claimAlias(db, { alias: code, ownerUid, linkId });
      } catch (err) {
        if (err.code === 11000 || err.code === 'ALIAS_TAKEN') {
          await db.collection('links').deleteOne({ _id: linkId });
          return res.status(409).json({ error: 'This alias is already taken. Please choose another one.' });
        }
        throw err;
      }
    }

    res.status(201).json({
      shortUrl: `${config.frontendUrl}/${code}`,
      code,
      isActive: true,
    });
  } catch (e) { next(e); }
});

// ─── LIST ─────────────────────────────────────────────────────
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
        id: l._id.toString(),
        code: l.code,
        url: l.url,
        shortUrl: `${config.frontendUrl}/${l.code}`,
        clicks: l.clicks || 0,
        customAlias: l.customAlias || null,
        isActive: l.isActive !== false,          // backward-compatible default
        storageProvider: l.storageProvider || 'mongodb',
        createdAt: l.createdAt,
        updatedAt: l.updatedAt || l.createdAt,
      })),
    });
  } catch (e) { next(e); }
});

// ─── GET ONE ──────────────────────────────────────────────────
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const l = await db.collection('links').findOne({ _id: new ObjectId(req.params.id), userId: req.user.userId });
    if (!l) return res.status(404).json({ error: 'Not found' });
    res.json({
      id: l._id.toString(), code: l.code, url: l.url,
      shortUrl: `${config.frontendUrl}/${l.code}`,
      clicks: l.clicks || 0, customAlias: l.customAlias || null,
      isActive: l.isActive !== false,
      createdAt: l.createdAt, updatedAt: l.updatedAt || l.createdAt,
    });
  } catch (e) { next(e); }
});

// ─── DISABLE ──────────────────────────────────────────────────
router.post('/:id/disable', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const r = await db.collection('links').updateOne(
      { _id: new ObjectId(req.params.id), userId: req.user.userId },
      { $set: { isActive: false, updatedAt: new Date() } }
    );
    if (!r.matchedCount) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true, isActive: false });
  } catch (e) { next(e); }
});

// ─── ENABLE ───────────────────────────────────────────────────
router.post('/:id/enable', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const r = await db.collection('links').updateOne(
      { _id: new ObjectId(req.params.id), userId: req.user.userId },
      { $set: { isActive: true, updatedAt: new Date() } }
    );
    if (!r.matchedCount) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true, isActive: true });
  } catch (e) { next(e); }
});

// ─── PATCH (rename alias) ─────────────────────────────────────
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const { customAlias } = req.body || {};
    if (!customAlias || !ALIAS_RE.test(customAlias)) {
      return res.status(400).json({ error: 'Invalid alias (lowercase a-z, 0-9, -, 3-40 chars)' });
    }
    if (RESERVED.has(customAlias)) return res.status(400).json({ error: 'Alias reserved' });

    const db = await getDb();
    const _id = new ObjectId(req.params.id);
    const l = await db.collection('links').findOne({ _id, userId: req.user.userId });
    if (!l) return res.status(404).json({ error: 'Not found' });
    if (l.code === customAlias) return res.json({ ok: true, code: customAlias });

    const clash = await db.collection('links').findOne({ code: customAlias, _id: { $ne: _id } });
    if (clash) return res.status(409).json({ error: 'This alias is already taken. Please choose another one.' });

    try {
      await db.collection('links').updateOne(
        { _id, userId: req.user.userId },
        { $set: { code: customAlias, customAlias, updatedAt: new Date() } }
      );
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This alias is already taken. Please choose another one.' });
      throw err;
    }

    // Update alias record — release old, claim new
    const oldAlias = await db.collection('aliases').findOne({ alias: l.code, ownerUid: req.user.firebaseUid });
    if (oldAlias) {
      await pushHistory(db, l.code, {
        ownerUid: req.user.firebaseUid,
        from: oldAlias.updatedAt || oldAlias.createdAt,
        to: new Date(),
        reason: 'renamed',
      });
      await db.collection('aliases').updateOne(
        { alias: l.code },
        { $set: { status: 'released', releasedAt: new Date(), linkId: null } }
      );
    }
    try { await claimAlias(db, { alias: customAlias, ownerUid: req.user.firebaseUid, linkId: _id, reason: 'renamed' }); }
    catch (err) {
      if (err.code === 11000 || err.code === 'ALIAS_TAKEN') {
        return res.status(409).json({ error: 'This alias is already taken. Please choose another one.' });
      }
      throw err;
    }

    res.json({ ok: true, code: customAlias });
  } catch (e) { next(e); }
});

// ─── DELETE (release alias, preserve history) ─────────────────
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const db = await getDb();
    const _id = new ObjectId(req.params.id);
    const l = await db.collection('links').findOne({ _id, userId: req.user.userId });
    if (!l) return res.status(404).json({ error: 'Not found' });

    await db.collection('clickEvents').deleteMany({ linkId: _id });
    await db.collection('links').deleteOne({ _id });

    // Do NOT delete alias row — preserve history, mark as released
    const al = await db.collection('aliases').findOne({ alias: l.code, ownerUid: req.user.firebaseUid });
    if (al) {
      await pushHistory(db, l.code, {
        ownerUid: req.user.firebaseUid,
        from: al.updatedAt || al.createdAt,
        to: new Date(),
        reason: 'deleted',
      });
      await db.collection('aliases').updateOne(
        { alias: l.code },
        { $set: { status: 'released', releasedAt: new Date(), linkId: null, cooldownUntil: new Date(Date.now() + 7*24*60*60*1000) } }
      );
    }

    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ─── ANALYTICS ────────────────────────────────────────────────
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
      link: { id: link._id.toString(), code: link.code, url: link.url, shortUrl: `${config.frontendUrl}/${link.code}`, clicks: link.clicks || 0, isActive: link.isActive !== false, createdAt: link.createdAt },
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
