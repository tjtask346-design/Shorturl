import { getDb } from './_db.js';
import { visitorHash, deviceType, browserName, referrerDomain } from './_ua.js';

export default async function handler(req, res) {
  const { code } = req.query;
  if (!code || Array.isArray(code)) return res.status(400).send('Bad request');

  const db = await getDb();
  const doc = await db.collection('links').findOne({ code });
  if (!doc) return res.status(404).send('Link not found');

  const ua = req.headers['user-agent'] || '';
  try {
    await db.collection('clickEvents').insertOne({
      linkId: doc._id,
      timestamp: new Date(),
      visitorHash: visitorHash(req),
      referrer: referrerDomain(req.headers.referer || ''),
      deviceType: deviceType(ua),
      browser: browserName(ua),
    });
    await db.collection('links').updateOne({ _id: doc._id }, { $inc: { clicks: 1 } });
  } catch { /* do not block redirect */ }

  return res.redirect(302, doc.url);
}
