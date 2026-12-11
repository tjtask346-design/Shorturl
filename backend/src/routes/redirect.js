import { Router } from 'express';
import { getDb } from '../db.js';
import { findLinkByCode, incrementFirestoreClick } from '../utils/storageFallback.js';
import { scoreRequest, visitorHash } from '../utils/botDetector.js';
import { deviceType, browserName, referrerDomain } from '../utils/ua.js';
import { config } from '../config.js';

const router = Router();

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Link not found — ShortLinx</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#10131D;color:#F5F7FF;font-family:'Plus Jakarta Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.box{max-width:520px;text-align:center;background:#202635;padding:48px 32px;border-radius:24px;box-shadow:8px 8px 24px rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.06)}
h1{font-size:5rem;color:#39FF88;margin-bottom:8px;line-height:1;font-weight:800}
h2{font-size:1.4rem;margin-bottom:16px}
p{color:#A7B0C0;margin-bottom:28px;line-height:1.6}
a{display:inline-block;padding:12px 28px;background:linear-gradient(145deg,#39FF88,#00DFA5);color:#0a1a10;border-radius:999px;text-decoration:none;font-weight:700}
</style></head><body>
<div class="box"><h1>404</h1><h2>Link not found</h2>
<p>This short link doesn't exist or has been disabled.</p>
<a href="https://shortlinx.cc.cd/">Back to ShortLinx</a>
</div></body></html>`;

router.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(code)) return res.status(400).send('Bad code');

    const found = await findLinkByCode(code);
    if (!found) return res.status(404).send(NOT_FOUND_HTML);

    const { link, provider } = found;
    if (link.isActive === false) return res.status(404).send(NOT_FOUND_HTML);

    // Re-validate target
    let target;
    try { target = new URL(link.url); } catch { return res.status(500).send('Invalid target'); }
    if (!['http:', 'https:'].includes(target.protocol)) return res.status(500).send('Invalid target');

    // ─── SILENT BOT DETECTION ──────────────────────
    // No page load, no JS challenge — pure header analysis.
    // This runs in ~1ms and the user sees only the 302.
    const botCheck = scoreRequest(req, null);
    const mode = config.botMode; // 'log' | 'ignore' | 'block'

    if (mode === 'block' && botCheck.likelyBot) {
      // Optional strict mode: serve 404 to obvious bots
      // (User doesn't see this — only bots that follow the redirect do)
      return res.status(404).send(NOT_FOUND_HTML);
    }

    const ua = req.headers['user-agent'] || '';
    const shouldCount = mode === 'log' || !botCheck.likelyBot;

    if (provider === 'mongodb') {
      const db = await getDb().catch(() => null);
      if (db) {
        // Always record the click event (with bot flag), but only
        // increment the visible counter for likely-human visits.
        db.collection('clickEvents').insertOne({
          linkId: link._id,
          timestamp: new Date(),
          visitorHash: visitorHash(req),
          referrer: referrerDomain(req.headers.referer || ''),
          deviceType: deviceType(ua),
          browser: browserName(ua),
          isBot: botCheck.likelyBot,
          botScore: botCheck.score,
          botLabels: botCheck.labels,
        }).catch(() => {});

        if (shouldCount) {
          db.collection('links').updateOne({ _id: link._id }, { $inc: { clicks: 1 } }).catch(() => {});
        }
      }
    } else {
      if (shouldCount) incrementFirestoreClick(code).catch(() => {});
    }

    return res.redirect(302, target.toString());
  } catch (e) { next(e); }
});

export default router;
