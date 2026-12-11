import { Router } from 'express';
import { scoreRequest } from '../utils/botDetector.js';
import { getDb } from '../db.js';

const router = Router();

/**
 * POST /api/verify-visit
 * Client beacon sends a fingerprint on page load.
 * Server combines with headers → returns bot score.
 * No auth required (public, rate-limited at app level).
 */
router.post('/visit', async (req, res, next) => {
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

/**
 * GET /api/bot-stats  (public, for the small footer badge)
 * Returns % of clicks flagged as bots in the last 24h.
 */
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
