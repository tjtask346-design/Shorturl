import { Router } from 'express';
import { getDb } from '../db.js';
import { visitorHash, deviceType, browserName, referrerDomain } from '../utils/ua.js';

const router = Router();

router.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(code)) return res.status(400).send('Bad code');
    const db = await getDb();
    const link = await db.collection('links').findOne({ code });
    if (!link) return res.status(404).send('Not found');

    // Disabled link → 404 (do not redirect)
    if (link.isActive === false) return res.status(404).send('Not found');

    // Re-validate target (defense-in-depth)
    let target;
    try { target = new URL(link.url); }
    catch { return res.status(500).send('Invalid target'); }
    if (!['http:', 'https:'].includes(target.protocol)) return res.status(500).send('Invalid target');

    const ua = req.headers['user-agent'] || '';
    db.collection('clickEvents').insertOne({
      linkId: link._id, timestamp: new Date(),
      visitorHash: visitorHash(req),
      referrer: referrerDomain(req.headers.referer || ''),
      deviceType: deviceType(ua), browser: browserName(ua),
    }).catch(() => {});
    db.collection('links').updateOne({ _id: link._id }, { $inc: { clicks: 1 } }).catch(() => {});

    return res.redirect(302, target.toString());
  } catch (e) { next(e); }
});

export default router;
