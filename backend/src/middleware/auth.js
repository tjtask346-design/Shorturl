import admin from '../firebase.js';
import { getDb } from '../db.js';

async function syncUser(decoded) {
  const db = await getDb();
  const res = await db.collection('users').findOneAndUpdate(
    { firebaseUid: decoded.uid },
    {
      $set: {
        email: decoded.email || null,
        name: decoded.name || (decoded.email ? decoded.email.split('@')[0] : 'User'),
        picture: decoded.picture || null,
        emailVerified: !!decoded.email_verified,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      },
      $setOnInsert: { firebaseUid: decoded.uid, createdAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' }
  );
  return res.value ?? res;
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing authorization header' });
  }
  try {
    const decoded = await admin.auth().verifyIdToken(header.slice(7));
    const user = await syncUser(decoded);
    req.user = {
      userId: user._id.toString(),
      firebaseUid: decoded.uid,
      email: user.email,
      name: user.name,
    };
    next();
  } catch (err) {
    if (err.code === 'auth/id-token-expired') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  try {
    const decoded = await admin.auth().verifyIdToken(header.slice(7));
    // IMPORTANT: use syncUser so anonymous-then-login flows get a real userId
    const user = await syncUser(decoded);
    req.user = {
      userId: user._id.toString(),
      firebaseUid: decoded.uid,
      email: user.email,
      name: user.name,
    };
  } catch {
    req.user = null;
  }
  next();
}


/**
 * Same as requireAuth, but enforces email verification when
 * REQUIRE_EMAIL_VERIFIED=true is set in env. No-op otherwise.
 *
 * Use on sensitive routes (create/delete/transfer) once enabled.
 */
export async function requireVerifiedAuth(req, res, next) {
  if (process.env.REQUIRE_EMAIL_VERIFIED !== 'true') {
    return requireAuth(req, res, next);
  }
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing authorization header' });
  }
  try {
    const decoded = await admin.auth().verifyIdToken(header.slice(7));
    if (!decoded.email_verified) {
      return res.status(403).json({
        error: 'Email verification required. Please check your inbox and click the verification link.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
    const user = await syncUser(decoded);
    req.user = {
      userId: user._id.toString(),
      firebaseUid: decoded.uid,
      email: user.email,
      name: user.name,
    };
    next();
  } catch (err) {
    if (err.code === 'auth/id-token-expired') return res.status(401).json({ error: 'Token expired' });
    return res.status(401).json({ error: 'Invalid token' });
  }
}
