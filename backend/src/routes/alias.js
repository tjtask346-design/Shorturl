import { Router } from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';

const router = Router();

// List all aliases owned by current user (with history)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 30));
    const skip = (page - 1) * limit;
    const filter = { ownerUid: req.user.firebaseUid };
    const [items, total] = await Promise.all([
      db.collection('aliases').find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('aliases').countDocuments(filter),
    ]);
    res.json({
      page, limit, total, totalPages: Math.ceil(total / limit) || 1,
      aliases: items.map(a => ({
        alias: a.alias,
        status: a.status,
        shortUrl: `${config.frontendUrl}/${a.alias}`,
        linkId: a.linkId ? a.linkId.toString() : null,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        releasedAt: a.releasedAt,
        cooldownUntil: a.cooldownUntil,
        historyCount: (a.history || []).length,
      })),
    });
  } catch (e) { next(e); }
});

// Get one alias detail (with full history)
router.get('/:alias', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const a = await db.collection('aliases').findOne({
      alias: req.params.alias,
      ownerUid: req.user.firebaseUid,
    });
    if (!a) return res.status(404).json({ error: 'Not found' });
    res.json({
      alias: a.alias,
      status: a.status,
      shortUrl: `${config.frontendUrl}/${a.alias}`,
      linkId: a.linkId ? a.linkId.toString() : null,
      history: (a.history || []).map(h => ({
        ownerUid: h.ownerUid,
        from: h.from,
        to: h.to,
        reason: h.reason,
      })),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      releasedAt: a.releasedAt,
      cooldownUntil: a.cooldownUntil,
    });
  } catch (e) { next(e); }
});

export default router;
