import { Router } from 'express';
import { getDb } from '../db.js';
import { visitorHash, deviceType, browserName, referrerDomain } from '../utils/ua.js';
import { findLinkByCode, incrementFirestoreClick } from '../utils/storageFallback.js';

const router = Router();

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Link not found — ShortLinx</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#10131D;color:#F5F7FF;font-family:'Plus Jakarta Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.box{max-width:520px;text-align:center;background:#202635;padding:48px 32px;border-radius:24px;box-shadow:8px 8px 24px rgba(0,0,0,.4),-4px -4px 16px rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.06)}
h1{font-size:5rem;color:#39FF88;margin-bottom:8px;line-height:1;font-weight:800}
h2{font-size:1.4rem;margin-bottom:16px;color:#F5F7FF}
p{color:#A7B0C0;margin-bottom:28px;line-height:1.6}
a{display:inline-block;padding:12px 28px;background:linear-gradient(145deg,#39FF88,#00DFA5);color:#0a1a10;border-radius:999px;text-decoration:none;font-weight:700;box-shadow:0 8px 20px -6px rgba(57,255,136,.5)}
a:hover{transform:translateY(-1px)}
</style></head>
<body>
<div class="box">
  <h1>404</h1>
  <h2>Link not found</h2>
  <p>This short link doesn't exist or has been disabled by its owner.</p>
  <a href="https://shortlinx.cc.cd/">Back to ShortLinx</a>
</div>
</body></html>`;



router.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(code)) return res.status(400).send('Bad code');

    const found = await findLinkByCode(code);
    if (!found) return res.status(404).send(NOT_FOUND_HTML);

    const { link, provider } = found;
    if (link.isActive === false) return res.status(404).send(NOT_FOUND_HTML);

    // Re-validate target (defense-in-depth)
    let target;
    try { target = new URL(link.url); }
    catch { return res.status(500).send('Invalid target'); }
    if (!['http:', 'https:'].includes(target.protocol)) return res.status(500).send('Invalid target');

    const ua = req.headers['user-agent'] || '';

    // Click tracking — depends on provider
    if (provider === 'mongodb') {
      const db = await getDb().catch(() => null);
      if (db) {
        db.collection('clickEvents').insertOne({
          linkId: link._id, timestamp: new Date(),
          visitorHash: visitorHash(req),
          referrer: referrerDomain(req.headers.referer || ''),
          deviceType: deviceType(ua), browser: browserName(ua),
        }).catch(() => {});
        db.collection('links').updateOne({ _id: link._id }, { $inc: { clicks: 1 } }).catch(() => {});
      }
    } else {
      // Firestore-only link
      incrementFirestoreClick(code).catch(() => {});
    }

    return res.redirect(302, target.toString());
  } catch (e) { next(e); }
});

export default router;
