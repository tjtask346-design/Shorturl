import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { signToken } from '../utils/jwt.js';
import { requireAuth, setAuthCookie, clearAuthCookie } from '../middleware/auth.js';
import { signupLimiter, loginLimiter } from '../middleware/rateLimit.js';
import { ObjectId } from 'mongodb';

const router = Router();

const SignupSchema = z.object({
  name: z.string().trim().min(2).max(50),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
});
const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(72),
});

router.post('/signup', signupLimiter, async (req, res, next) => {
  try {
    const parsed = SignupSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
    const { name, email, password } = parsed.data;
    const db = await getDb();
    if (await db.collection('users').findOne({ email })) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    const passwordHash = await hashPassword(password);
    const r = await db.collection('users').insertOne({
      name, email, passwordHash, emailVerified: false,
      failedAttempts: 0, lockedUntil: null,
      createdAt: new Date(), updatedAt: new Date(),
    });
    const token = signToken({ userId: r.insertedId.toString(), email });
    setAuthCookie(res, token);
    return res.status(201).json({ name, email });
  } catch (e) { next(e); }
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });
    const { email, password } = parsed.data;
    const db = await getDb();
    const u = await db.collection('users').findOne({ email });
    if (!u) {
      // Timing-safe: still run bcrypt to avoid user enumeration via timing
      await verifyPassword(password, '$2a$12$invalidsaltinvalidsaltinvalidsalte');
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (u.lockedUntil && u.lockedUntil > new Date()) {
      return res.status(423).json({ error: 'Account locked. Try again in 15 minutes.' });
    }
    const ok = await verifyPassword(password, u.passwordHash);
    if (!ok) {
      const failed = (u.failedAttempts || 0) + 1;
      const update = { failedAttempts: failed, updatedAt: new Date() };
      if (failed >= 5) update.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      await db.collection('users').updateOne({ _id: u._id }, { $set: update });
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (u.failedAttempts || u.lockedUntil) {
      await db.collection('users').updateOne({ _id: u._id }, { $set: { failedAttempts: 0, lockedUntil: null } });
    }
    const token = signToken({ userId: u._id.toString(), email: u.email });
    setAuthCookie(res, token);
    return res.status(200).json({ name: u.name, email: u.email });
  } catch (e) { next(e); }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.status(200).json({ ok: true });
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const u = await db.collection('users').findOne({ _id: new ObjectId(req.user.userId) });
    if (!u) return res.status(401).json({ error: 'Not authenticated' });
    res.json({ userId: req.user.userId, email: u.email, name: u.name });
  } catch (e) { next(e); }
});

export default router;
