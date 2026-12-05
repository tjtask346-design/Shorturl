import { Router } from 'express';
import { getDb } from '../db.js';
import { visitorHash, deviceType, browserName, referrerDomain } from '../utils/ua.js';

const router = Router();

router.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(code)) return res.status(400).send('Bad code');
    const db = await getDb();
    const link = await db.collection('links').findOne({ code });
    if (!link) return res.status(404).send('Not found');

    const ua = req.headers['user-agent'] || '';
    // Fire-and-forget analytics
    db.collection('clickEvents').insertOne({
      linkId: link._id, timestamp: new Date(),
      visitorHash: visitorHash(req),
      referrer: referrerDomain(req.headers.referer || ''),
      deviceType: deviceType(ua), browser: browserName(ua),
    }).catch(() => {});
    db.collection('links').updateOne({ _id: link._id }, { $inc: { clicks: 1 } }).catch(() => {});

    return res.redirect(302, link.url);
  } catch (e) { next(e); }
});

export default router;
