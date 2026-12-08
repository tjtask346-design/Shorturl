import { Router } from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';

const router = Router();

// Expired transfer cleanup (lazy: run on every list call)
async function expireStale(db, now) {
  const stale = await db.collection('aliases').find({
    'pendingTransfer.expiresAt': { $lt: now },
  }).toArray();
  for (const a of stale) {
    await db.collection('aliases').updateOne(
      { alias: a.alias, 'pendingTransfer.expiresAt': { $lt: now } },
      {
        $set: { pendingTransfer: null, updatedAt: now },
        $push: { history: { ownerUid: a.ownerUid, from: now, to: null, reason: 'transfer_expired' } },
      }
    );
  }
}

// INCOMING — pending transfers awaiting my decision
router.get('/incoming', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const now = new Date();
    await expireStale(db, now);

    const items = await db.collection('aliases').find({
      'pendingTransfer.toUid': req.user.firebaseUid,
      'pendingTransfer.expiresAt': { $gte: now },
    }).toArray();

    res.json({
      total: items.length,
      transfers: items.map(a => ({
        alias: a.alias,
        shortUrl: `${config.frontendUrl}/${a.alias}`,
        fromEmail: a.pendingTransfer.fromEmail,
        fromName: a.pendingTransfer.fromName,
        initiatedAt: a.pendingTransfer.initiatedAt,
        expiresAt: a.pendingTransfer.expiresAt,
      })),
    });
  } catch (e) { next(e); }
});

// OUTGOING — transfers I initiated
router.get('/outgoing', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const now = new Date();
    await expireStale(db, now);

    const items = await db.collection('aliases').find({
      'pendingTransfer.fromUid': req.user.firebaseUid,
      'pendingTransfer.expiresAt': { $gte: now },
    }).toArray();

    res.json({
      total: items.length,
      transfers: items.map(a => ({
        alias: a.alias,
        toEmail: a.pendingTransfer.toEmail,
        toName: a.pendingTransfer.toName,
        initiatedAt: a.pendingTransfer.initiatedAt,
        expiresAt: a.pendingTransfer.expiresAt,
      })),
    });
  } catch (e) { next(e); }
});

// ACCEPT — atomic ownership transfer
router.post('/:alias/accept', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const alias = req.params.alias;
    const now = new Date();

    const a = await db.collection('aliases').findOne({ alias });
    if (!a) return res.status(404).json({ error: 'Alias not found' });
    if (!a.pendingTransfer) return res.status(400).json({ error: 'No pending transfer' });
    if (a.pendingTransfer.toUid !== req.user.firebaseUid) {
      return res.status(403).json({ error: 'Not your transfer to accept' });
    }
    if (new Date(a.pendingTransfer.expiresAt) < now) {
      return res.status(410).json({ error: 'Transfer expired' });
    }

    // Recipient Mongo _id (needed to update links.userId)
    const receiver = await db.collection('users').findOne({ firebaseUid: req.user.firebaseUid });
    if (!receiver) return res.status(500).json({ error: 'Receiver user record missing' });

    // Atomic accept — status guard prevents double-accept race
    const updated = await db.collection('aliases').findOneAndUpdate(
      {
        alias,
        'pendingTransfer.toUid': req.user.firebaseUid,
        status: 'reserved',
      },
      {
        $set: { ownerUid: req.user.firebaseUid, pendingTransfer: null, updatedAt: now },
        $push: { history: { ownerUid: req.user.firebaseUid, from: now, to: null, reason: `transferred_in_from_${a.pendingTransfer.fromEmail}` } },
      },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(409).json({ error: 'Transfer state changed — retry' });

    // Update link ownership (userId field)
    if (updated.linkId) {
      await db.collection('links').updateOne(
        { _id: updated.linkId },
        { $set: { userId: receiver._id.toString(), updatedAt: now } }
      );
    }

    res.json({ ok: true, alias });
  } catch (e) { next(e); }
});

// REJECT
router.post('/:alias/reject', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const alias = req.params.alias;
    const now = new Date();

    const a = await db.collection('aliases').findOne({ alias });
    if (!a) return res.status(404).json({ error: 'Alias not found' });
    if (!a.pendingTransfer) return res.status(400).json({ error: 'No pending transfer' });
    if (a.pendingTransfer.toUid !== req.user.firebaseUid) {
      return res.status(403).json({ error: 'Not your transfer to reject' });
    }

    await db.collection('aliases').updateOne(
      { alias, 'pendingTransfer.toUid': req.user.firebaseUid },
      {
        $set: { pendingTransfer: null, updatedAt: now },
        $push: { history: { ownerUid: a.ownerUid, from: now, to: null, reason: `transfer_rejected_by_${req.user.email}` } },
      }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
