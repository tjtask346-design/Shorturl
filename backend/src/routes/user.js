import { Router } from 'express';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import { getDb } from '../db.js';
import { requireAuth, clearAuthCookie } from '../middleware/auth.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

const router = Router();

router.post('/update', requireAuth, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (name.length < 2 || name.length > 50) return res.status(400).json({ error: 'Name must be 2-50 chars' });
    const db = await getDb();
    await db.collection('users').updateOne({ _id: new ObjectId(req.user.userId) }, { $set: { name, updatedAt: new Date() } });
    res.json({ ok: true, name });
  } catch (e) { next(e); }
});

router.post('/password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Both passwords required' });
    if (newPassword.length < 8 || newPassword.length > 72) return res.status(400).json({ error: 'New password must be 8-72 chars' });
    const db = await getDb();
    const u = await db.collection('users').findOne({ _id: new ObjectId(req.user.userId) });
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (!await verifyPassword(currentPassword, u.passwordHash)) return res.status(401).json({ error: 'Current password incorrect' });
    const passwordHash = await hashPassword(newPassword);
    await db.collection('users').updateOne({ _id: u._id }, { $set: { passwordHash, updatedAt: new Date() } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/delete', requireAuth, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Password required' });
    const db = await getDb();
    const u = await db.collection('users').findOne({ _id: new ObjectId(req.user.userId) });
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (!await verifyPassword(password, u.passwordHash)) return res.status(401).json({ error: 'Password incorrect' });

    const ids = (await db.collection('links').find({ userId: req.user.userId }).project({ _id: 1 }).toArray()).map(l => l._id);
    if (ids.length) await db.collection('clickEvents').deleteMany({ linkId: { $in: ids } });
    await db.collection('links').deleteMany({ userId: req.user.userId });
    await db.collection('users').deleteOne({ _id: u._id });
    clearAuthCookie(res);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
