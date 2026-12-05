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
    const db = await getDb();
    const user = await db.collection('users').findOne({ firebaseUid: decoded.uid });
    req.user = user ? {
      userId: user._id.toString(),
      firebaseUid: decoded.uid,
      email: user.email,
      name: user.name,
    } : null;
  } catch {
    req.user = null;
  }
  next();
}
