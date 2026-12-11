import { Router } from 'express';
import { scoreRequest } from '../utils/botDetector.js';
import { getDb } from '../db.js';

const router = Router();

router.get('/version', (req, res) => {
  res.json({
    ok: true,
    build: 'bot-detection-v2',
    routes: ['POST /api/verify-visit', 'GET /api/bot-stats', 'GET /api/version'],
    ts: Date.now(),
  });
});

router.post('/verify-visit', async (req, res, next) => {
  try {
    const beacon = req.body || {};
    const result = scoreRequest(req, beacon);
    res.json({
      ok: true,
      likelyBot: result.likelyBot,
      score: result.score,
      labels: result.labels,
    });
  } catch (e) { next(e); }
});

router.get('/bot-stats', async (req, res, next) => {
  try {
    const db = await getDb();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [total, bots] = await Promise.all([
      db.collection('clickEvents').countDocuments({ timestamp: { $gte: since } }),
      db.collection('clickEvents').countDocuments({ timestamp: { $gte: since }, isBot: true }),
    ]);
    res.json({ total, bots, pct: total ? Math.round((bots / total) * 100) : 0 });
  } catch (e) { next(e); }
});

export default router;
