/**
 * Storage fallback orchestration.
 * MongoDB = primary. Firestore = temporary fallback when MongoDB is
 * unavailable OR storage exceeds threshold.
 *
 * CRITICAL INVARIANTS:
 *   1. MongoDB unique index is authoritative when MongoDB is reachable.
 *   2. Firestore uses doc-id (code) as authoritative when MongoDB is down.
 *   3. Cross-DB conflict resolution: MongoDB wins. Firestore records are
 *      only "trusted" for redirects when storageProvider === 'firestore'.
 *   4. Never silently overwrite. E11000 → surface 409.
 *   5. Never report success unless record persisted somewhere.
 */
import { getDb } from '../db.js';
import { getFirestore } from '../firestore.js';

const STORAGE_THRESHOLD_MB = parseInt(process.env.MONGODB_STORAGE_THRESHOLD_MB) || 400;

// ─── Error classification ─────────────────────────────────────
export function isMongoUnavailable(err) {
  if (!err) return false;
  const name = err.name || '';
  const msg = (err.message || '').toLowerCase();
  if (name === 'MongoServerSelectionError') return true;
  if (name === 'MongoNetworkError') return true;
  if (name === 'MongoTimeoutError') return true;
  if (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT') return true;
  if (/timed out|server selection|network|connection refused/.test(msg)) return true;
  return false;
}

export function isMongoStorageFull(err) {
  if (!err) return false;
  // MongoDB quota codes vary; be generous
  if (err.code === 14031) return true;         // quotaExceeded
  if (err.code === 'QUOTA_EXCEEDED') return true;
  const msg = (err.message || '').toLowerCase();
  if (/quota|storage.*full|disk.*full|no space/.test(msg)) return true;
  return false;
}

// ─── Storage threshold check ──────────────────────────────────
export async function getMongoStorageMb() {
  try {
    const db = await getDb();
    const stats = await db.command({ dbStats: 1 });
    const bytes = (stats.dataSize || 0) + (stats.indexSize || 0);
    return bytes / (1024 * 1024);
  } catch {
    return null;
  }
}

export async function isOverStorageThreshold() {
  const mb = await getMongoStorageMb();
  if (mb === null) return false; // can't determine → assume OK
  return mb >= STORAGE_THRESHOLD_MB;
}

// ─── Firestore fire-and-forget mirror ─────────────────────────
export async function mirrorLinkToFirestore(link) {
  try {
    const fs = getFirestore();
    const code = link.code;
    if (!code) return;

    // links/{code} — denormalized for fast redirect lookup
    await fs.collection('links').doc(code).set({
      code,
      url: link.url,
      userId: link.userId || null,
      ownerUid: link.ownerUid || null,
      customAlias: link.customAlias || null,
      clicks: link.clicks || 0,
      isActive: link.isActive !== false,
      storageProvider: 'mongodb',        // mirrored copy
      createdAt: link.createdAt || new Date(),
      updatedAt: link.updatedAt || new Date(),
      mirroredAt: new Date(),
    }, { merge: true });

    // aliases/{code} — mirror ownership
    if (link.ownerUid) {
      const aliasDoc = await fs.collection('aliases').doc(code).get();
      if (!aliasDoc.exists) {
        await fs.collection('aliases').doc(code).set({
          alias: code,
          ownerUid: link.ownerUid,
          status: 'reserved',
          linkId: code,                  // In Firestore fallback mode, linkId === code
          createdAt: link.createdAt || new Date(),
          updatedAt: new Date(),
          storageProvider: 'mongodb',
        });
      }
    }
  } catch (err) {
    // Mirror failures are non-fatal — MongoDB is source of truth
    console.warn('[mirror] Firestore mirror failed for', link.code, '::', err.message);
  }
}

export async function deleteFirestoreMirror(code) {
  try {
    const fs = getFirestore();
    await fs.collection('links').doc(code).delete();
    // Alias row is kept (audit) — mark as released instead of delete
    const aliasRef = fs.collection('aliases').doc(code);
    const aliasSnap = await aliasRef.get();
    if (aliasSnap.exists) {
      await aliasRef.update({ status: 'released', releasedAt: new Date(), updatedAt: new Date() });
    }
  } catch (err) {
    console.warn('[mirror] Firestore delete failed for', code, '::', err.message);
  }
}

// ─── CREATE with fallback ─────────────────────────────────────
/**
 * @param {object} input { code, url, userId, ownerUid, customAlias }
 * @returns {Promise<{ ok: boolean, provider: 'mongodb'|'firestore', code?, error?, status? }>}
 */
export async function createLinkWithFallback(input) {
  const { code, url, userId, ownerUid, customAlias } = input;
  const now = new Date();

  // Strategy 1: Try MongoDB first
  try {
    const db = await getDb();

    // Pre-check storage threshold (proactive, not error-based)
    if (await isOverStorageThreshold()) {
      console.warn('[create] MongoDB storage above threshold — using Firestore');
      return await createInFirestore({ code, url, userId, ownerUid, customAlias, now, reason: 'storage_threshold' });
    }

    const ins = await db.collection('links').insertOne({
      code,
      url,
      userId: userId || null,
      customAlias: customAlias || null,
      clicks: 0,
      isActive: true,
      storageProvider: 'mongodb',
      createdAt: now,
      updatedAt: now,
    });

    // Register alias ownership in MongoDB
    if (ownerUid) {
      try {
        await db.collection('aliases').insertOne({
          alias: code,
          ownerUid,
          status: 'reserved',
          linkId: ins.insertedId,
          history: [{ ownerUid, from: now, to: null, reason: 'claimed' }],
          createdAt: now,
          updatedAt: now,
          releasedAt: null,
          cooldownUntil: null,
          pendingTransfer: null,
        });
      } catch (err) {
        if (err.code === 11000) {
          await db.collection('links').deleteOne({ _id: ins.insertedId });
          return { ok: false, status: 409, error: 'This alias is already taken. Please choose another one.' };
        }
        // Alias registration failure after link insert — clean up and rethrow
        await db.collection('links').deleteOne({ _id: ins.insertedId });
        throw err;
      }
    }

    // Async mirror (non-blocking)
    mirrorLinkToFirestore({ code, url, userId, ownerUid, customAlias, clicks: 0, isActive: true, createdAt: now, updatedAt: now })
      .catch(() => {});

    return { ok: true, provider: 'mongodb', code, linkId: ins.insertedId.toString() };
  } catch (err) {
    // Classify error → decide fallback
    if (err.code === 11000) {
      return { ok: false, status: 409, error: 'This alias is already taken. Please choose another one.' };
    }
    if (isMongoUnavailable(err) || isMongoStorageFull(err)) {
      console.warn('[create] MongoDB fallback triggered:', err.name, err.message);
      return await createInFirestore({
        code, url, userId, ownerUid, customAlias, now,
        reason: isMongoStorageFull(err) ? 'storage_full' : 'mongo_unavailable',
      });
    }
    // Unknown error — do NOT fallback silently
    throw err;
  }
}

async function createInFirestore({ code, url, userId, ownerUid, customAlias, now, reason }) {
  try {
    const fs = getFirestore();

    // Firestore transaction — atomic alias reservation + link creation
    const result = await fs.runTransaction(async (tx) => {
      const aliasRef = fs.collection('aliases').doc(code);
      const aliasSnap = await tx.get(aliasRef);
      if (aliasSnap.exists) {
        const data = aliasSnap.data();
        // Reserved and owned → taken
        if (data.status === 'reserved') throw Object.assign(new Error('ALIAS_TAKEN'), { code: 'ALIAS_TAKEN' });
        // Released but in cooldown → taken
        if (data.status === 'released' && data.cooldownUntil && new Date(data.cooldownUntil) > now) {
          throw Object.assign(new Error('ALIAS_COOLDOWN'), { code: 'ALIAS_COOLDOWN' });
        }
        // Released + cooldown expired → allow reuse
      }

      const linkRef = fs.collection('links').doc(code);
      tx.set(linkRef, {
        code, url,
        userId: userId || null,
        ownerUid: ownerUid || null,
        customAlias: customAlias || null,
        clicks: 0,
        isActive: true,
        storageProvider: 'firestore',
        createdAt: now,
        updatedAt: now,
      });

      if (ownerUid) {
        tx.set(aliasRef, {
          alias: code,
          ownerUid,
          status: 'reserved',
          linkId: code,
          history: [{ ownerUid, from: now, to: null, reason: 'claimed_during_fallback' }],
          createdAt: now,
          updatedAt: now,
          releasedAt: null,
          cooldownUntil: null,
          pendingTransfer: null,
          storageProvider: 'firestore',
        });
      }

      return { ok: true };
    });

    console.log(`[create] Firestore fallback success (${reason}) :: ${code}`);
    return { ok: true, provider: 'firestore', code };
  } catch (err) {
    if (err.code === 'ALIAS_TAKEN' || err.code === 'ALIAS_COOLDOWN') {
      return { ok: false, status: 409, error: 'This alias is already taken. Please choose another one.' };
    }
    console.error('[create] Firestore fallback FAILED:', err.message);
    return { ok: false, status: 503, error: 'Both databases unavailable. Please try again in a few minutes.' };
  }
}

// ─── FIND for redirect ────────────────────────────────────────
/**
 * Returns { link, provider } or null.
 * MongoDB first; Firestore second.
 */
export async function findLinkByCode(code) {
  // Try MongoDB
  try {
    const db = await getDb();
    const link = await db.collection('links').findOne({ code });
    if (link) return { link: { ...link, storageProvider: link.storageProvider || 'mongodb' }, provider: 'mongodb' };
  } catch (err) {
    if (!isMongoUnavailable(err)) {
      // Unexpected MongoDB error — log but continue to Firestore
      console.warn('[find] MongoDB error:', err.message);
    }
  }

  // Try Firestore
  try {
    const fs = getFirestore();
    const doc = await fs.collection('links').doc(code).get();
    if (doc.exists) {
      const data = doc.data();
      // Only trust Firestore as authoritative for 'firestore' provider
      // (mirrored copies should be found in MongoDB first)
      return { link: data, provider: data.storageProvider || 'firestore' };
    }
  } catch (err) {
    console.warn('[find] Firestore error:', err.message);
  }

  return null;
}

// ─── CLICK tracking in Firestore fallback ─────────────────────
export async function incrementFirestoreClick(code) {
  try {
    const fs = getFirestore();
    const { FieldValue } = await import('firebase-admin/firestore');
    await fs.collection('links').doc(code).update({
      clicks: FieldValue.increment(1),
      updatedAt: new Date(),
    });
  } catch (err) {
    console.warn('[click] Firestore increment failed:', err.message);
  }
}
