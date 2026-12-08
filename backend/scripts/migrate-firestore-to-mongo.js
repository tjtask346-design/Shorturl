#!/usr/bin/env node
/**
 * Recovery migration: Firestore → MongoDB
 *
 * Scans Firestore links where storageProvider === 'firestore',
 * attempts to insert them into MongoDB.
 *
 * Safe behaviors:
 *   - Idempotent: skips links already in MongoDB
 *   - Alias conflict → logs, keeps in Firestore, does NOT overwrite
 *   - Preserves createdAt, clicks
 *   - After successful insert, marks Firestore record storageProvider='migrated'
 *   - Cleanup of migrated records happens 24h later (separate call)
 *
 * Usage:
 *   node scripts/migrate-firestore-to-mongo.js [--dry-run | --apply]
 */
import 'dotenv/config';
import admin from '../src/firebase.js';
import { MongoClient } from 'mongodb';

const DRY = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');
if (!DRY && !APPLY) { console.error('Usage: [--dry-run | --apply]'); process.exit(1); }

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'shortener';
if (!uri) { console.error('❌ MONGODB_URI not set'); process.exit(1); }

const client = new MongoClient(uri, { family: 4, serverSelectionTimeoutMS: 30000 });
const fs = admin.firestore();

console.log(`[migrate-fs] mode=${DRY ? 'DRY-RUN' : 'APPLY'} | db=${dbName}`);

await client.connect();
const db = client.db(dbName);
console.log('[migrate-fs] MongoDB connected');

const snapshot = await fs.collection('links').where('storageProvider', '==', 'firestore').get();
console.log(`[migrate-fs] Found ${snapshot.size} Firestore-only links`);

let migrated = 0, skipped = 0, conflict = 0, failed = 0;
const conflicts = [];

for (const doc of snapshot.docs) {
  const data = doc.data();
  const code = data.code || doc.id;

  // Check MongoDB presence
  const existing = await db.collection('links').findOne({ code });
  if (existing) {
    skipped++;
    if (APPLY) {
      await fs.collection('links').doc(doc.id).update({ storageProvider: 'migrated', migratedAt: new Date() });
    }
    continue;
  }

  if (DRY) {
    console.log(`  would-migrate: ${code} → ${data.url}`);
    migrated++;
    continue;
  }

  try {
    // Insert into MongoDB
    const ins = await db.collection('links').insertOne({
      code,
      url: data.url,
      userId: data.userId || null,
      customAlias: data.customAlias || null,
      clicks: data.clicks || 0,
      isActive: data.isActive !== false,
      storageProvider: 'mongodb',
      createdAt: data.createdAt ? new Date(data.createdAt.seconds ? data.createdAt.seconds * 1000 : data.createdAt) : new Date(),
      updatedAt: new Date(),
      migratedFrom: 'firestore',
    });

    // Migrate alias ownership (if present)
    const ownerUid = data.ownerUid;
    if (ownerUid) {
      const aliasAlready = await db.collection('aliases').findOne({ alias: code });
      if (!aliasAlready) {
        const fsAlias = await fs.collection('aliases').doc(code).get();
        const fsAliasData = fsAlias.exists ? fsAlias.data() : {};
        await db.collection('aliases').insertOne({
          alias: code,
          ownerUid,
          status: 'reserved',
          linkId: ins.insertedId,
          history: fsAliasData.history || [{ ownerUid, from: new Date(), to: null, reason: 'migrated_from_firestore' }],
          createdAt: data.createdAt ? new Date(data.createdAt.seconds ? data.createdAt.seconds * 1000 : data.createdAt) : new Date(),
          updatedAt: new Date(),
          releasedAt: null,
          cooldownUntil: null,
          pendingTransfer: null,
        });
      }
    }

    // Mark Firestore record as migrated (keeps a copy for 24h, then cleanup)
    await fs.collection('links').doc(doc.id).update({
      storageProvider: 'migrated',
      migratedAt: new Date(),
    });

    migrated++;
  } catch (err) {
    if (err.code === 11000) {
      conflict++;
      conflicts.push({ code, reason: 'alias_taken_in_mongo' });
      console.warn(`  ✗ conflict: ${code} (alias exists in MongoDB)`);
      await fs.collection('links').doc(doc.id).update({
        migrationConflict: 'alias_taken_in_mongo',
        conflictAt: new Date(),
      }).catch(() => {});
    } else {
      failed++;
      console.error(`  ✗ failed: ${code} :: ${err.message}`);
    }
  }
}

console.log(`\n[migrate-fs] Done: migrated=${migrated}, skipped=${skipped}, conflict=${conflict}, failed=${failed}`);
if (conflicts.length) console.log('[migrate-fs] Conflicts:', conflicts);
if (DRY) console.log('\n[dry-run] No changes made. Run with --apply.');

await client.close();
process.exit(failed > 0 ? 1 : 0);
