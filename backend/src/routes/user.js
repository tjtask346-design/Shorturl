import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import admin from '../firebase.js';

const router = Router();

router.post('/update', requireAuth, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (name.length < 2 || name.length > 50) {
      return res.status(400).json({ error: 'Name must be 2-50 chars' });
    }
    const db = await getDb();
    await db.collection('users').updateOne(
      { _id: new ObjectId(req.user.userId) },
      { $set: { name, updatedAt: new Date() } }
    );
    res.json({ ok: true, name });
  } catch (e) { next(e); }
});

router.post('/delete', requireAuth, async (req, res, next) => {
  try {
    // 1) Clean up Mongo data first — irreversible Firebase delete happens LAST
    //    so a Mongo failure can still be retried without orphaning links.
    const db = await getDb();
    const ids = (await db.collection('links')
      .find({ userId: req.user.userId })
      .project({ _id: 1 })
      .toArray()).map(l => l._id);
    if (ids.length) await db.collection('clickEvents').deleteMany({ linkId: { $in: ids } });
    await db.collection('links').deleteMany({ userId: req.user.userId });
    await db.collection('users').deleteOne({ _id: new ObjectId(req.user.userId) });

    // 2) Only after DB cleanup succeeded, delete the Firebase user
    try { await admin.auth().deleteUser(req.user.firebaseUid); }
    catch (e) { console.error('[user/delete] Firebase delete failed:', e.message); }

    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
