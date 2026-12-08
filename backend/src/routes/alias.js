import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { aliasCheckLimiter } from '../middleware/rateLimit.js';
import { validateAlias } from '../utils/aliasValidation.js';
import { getFirestore } from '../firestore.js';
import { config } from '../config.js';

const router = Router();
const COOLDOWN_DAYS = 7;
const TRANSFER_EXPIRY_DAYS = 7;

// PUBLIC — check alias availability (typing-time feedback)
router.get('/check/:alias', aliasCheckLimiter, async (req, res, next) => {
  try {
    const alias = String(req.params.alias || '').toLowerCase();
    const v = validateAlias(alias);
    if (!v.ok) return res.json({ available: false, reason: v.reason });

    const now = new Date();

    // Check MongoDB first (authoritative when reachable)
    let mongoHit = null;
    try {
      const db = await getDb();
      mongoHit = await db.collection('aliases').findOne({ alias });
    } catch (err) {
      // MongoDB down — fall through to Firestore
    }

    if (mongoHit) {
      if (mongoHit.status === 'reserved') return res.json({ available: false, reason: 'taken' });
      if (mongoHit.status === 'released') {
        if (!mongoHit.cooldownUntil || new Date(mongoHit.cooldownUntil) <= now) return res.json({ available: true });
        return res.json({ available: false, reason: 'cooldown', cooldownUntil: mongoHit.cooldownUntil });
      }
      return res.json({ available: false, reason: 'unknown' });
    }

    // Also check Firestore (catches fallback-only reservations)
    try {
      const fs = getFirestore();
      const snap = await fs.collection('aliases').doc(alias).get();
      if (snap.exists) {
        const data = snap.data();
        if (data.status === 'reserved') return res.json({ available: false, reason: 'taken' });
        if (data.status === 'released') {
          if (!data.cooldownUntil || new Date(data.cooldownUntil) <= now) return res.json({ available: true });
          return res.json({ available: false, reason: 'cooldown', cooldownUntil: data.cooldownUntil });
        }
      }
    } catch (err) {
      // Firestore down too — best guess: available (MongoDB didn't have it)
    }

    return res.json({ available: true });
  } catch (e) { next(e); }
});

// List all aliases owned by current user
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
        hasPendingTransfer: !!a.pendingTransfer,
        pendingTransferToEmail: a.pendingTransfer?.toEmail || null,
        pendingTransferExpiresAt: a.pendingTransfer?.expiresAt || null,
      })),
    });
  } catch (e) { next(e); }
});

// Detail with history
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
        ownerUid: h.ownerUid, from: h.from, to: h.to, reason: h.reason,
      })),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      releasedAt: a.releasedAt,
      cooldownUntil: a.cooldownUntil,
      pendingTransfer: a.pendingTransfer || null,
    });
  } catch (e) { next(e); }
});

// RELEASE alias (start cooldown, disable link)
router.post('/:alias/release', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const alias = req.params.alias;
    const now = new Date();
    const cooldownUntil = new Date(now.getTime() + COOLDOWN_DAYS * 24 * 60 * 60 * 1000);

    const a = await db.collection('aliases').findOne({ alias, ownerUid: req.user.firebaseUid });
    if (!a) return res.status(404).json({ error: 'Not found' });
    if (a.status !== 'reserved') return res.status(400).json({ error: 'Already released' });
    if (a.pendingTransfer) return res.status(409).json({ error: 'Pending transfer — cancel it first' });

    // Update alias → released
    await db.collection('aliases').updateOne(
      { alias, ownerUid: req.user.firebaseUid, status: 'reserved' },
      {
        $set: { status: 'released', releasedAt: now, cooldownUntil, updatedAt: now },
        $push: { history: { ownerUid: req.user.firebaseUid, from: a.updatedAt || a.createdAt, to: now, reason: 'released' } },
      }
    );

    // Disable associated link (do not delete — preserve audit)
    if (a.linkId) {
      await db.collection('links').updateOne(
        { _id: a.linkId, userId: req.user.userId },
        { $set: { isActive: false, updatedAt: now } }
      );
    }

    res.json({ ok: true, cooldownUntil });
  } catch (e) { next(e); }
});

// INITIATE transfer (invite-based)
router.post('/:alias/transfer', requireAuth, async (req, res, next) => {
  try {
    const toEmail = String(req.body?.toEmail || '').trim().toLowerCase();
    if (!toEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toEmail)) {
      return res.status(400).json({ error: 'Valid recipient email required' });
    }
    if (toEmail === (req.user.email || '').toLowerCase()) {
      return res.status(400).json({ error: 'Cannot transfer to yourself' });
    }

    const db = await getDb();
    const alias = req.params.alias;
    const now = new Date();

    const a = await db.collection('aliases').findOne({ alias, ownerUid: req.user.firebaseUid });
    if (!a) return res.status(404).json({ error: 'Alias not found or not owned by you' });
    if (a.status !== 'reserved') return res.status(400).json({ error: 'Cannot transfer a released alias' });
    if (a.pendingTransfer) return res.status(409).json({ error: 'A transfer is already pending — cancel it first' });

    // Recipient must have logged in at least once
    const recipient = await db.collection('users').findOne({ email: toEmail });
    if (!recipient) {
      return res.status(404).json({ error: 'Recipient has no account. They must sign up first.' });
    }
    if (recipient.firebaseUid === req.user.firebaseUid) {
      return res.status(400).json({ error: 'Cannot transfer to yourself' });
    }

    // Recipient must not already own this alias
    const recipientOwns = await db.collection('aliases').findOne({
      alias, ownerUid: recipient.firebaseUid,
    });
    if (recipientOwns) return res.status(409).json({ error: 'Recipient already owns this alias' });

    const pendingTransfer = {
      fromUid: req.user.firebaseUid,
      fromEmail: req.user.email,
      fromName: req.user.name,
      toUid: recipient.firebaseUid,
      toEmail,
      toName: recipient.name,
      initiatedAt: now,
      expiresAt: new Date(now.getTime() + TRANSFER_EXPIRY_DAYS * 24 * 60 * 60 * 1000),
    };

    const upd = await db.collection('aliases').updateOne(
      { alias, ownerUid: req.user.firebaseUid, status: 'reserved', pendingTransfer: null },
      {
        $set: { pendingTransfer, updatedAt: now },
        $push: { history: { ownerUid: req.user.firebaseUid, from: a.updatedAt || a.createdAt, to: null, reason: `transfer_initiated_to_${toEmail}` } },
      }
    );
    if (!upd.matchedCount) return res.status(409).json({ error: 'Transfer state changed — retry' });

    res.json({ ok: true, pendingTransfer });
  } catch (e) { next(e); }
});

// CANCEL pending transfer (initiated by owner)
router.post('/:alias/transfer/cancel', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const alias = req.params.alias;
    const now = new Date();
    const a = await db.collection('aliases').findOne({ alias, ownerUid: req.user.firebaseUid });
    if (!a) return res.status(404).json({ error: 'Not found' });
    if (!a.pendingTransfer) return res.status(400).json({ error: 'No pending transfer' });

    await db.collection('aliases').updateOne(
      { alias, ownerUid: req.user.firebaseUid, 'pendingTransfer.fromUid': req.user.firebaseUid },
      {
        $set: { pendingTransfer: null, updatedAt: now },
        $push: { history: { ownerUid: req.user.firebaseUid, from: now, to: null, reason: 'transfer_cancelled_by_owner' } },
      }
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
