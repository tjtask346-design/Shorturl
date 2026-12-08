#!/usr/bin/env node
/**
 * Phase 1 migration:
 *   1. Backup links + users + clickEvents to JSON
 *   2. Add isActive/updatedAt/storageProvider to existing links (idempotent)
 *   3. Create aliases collection + unique index
 *   4. Backfill alias records for owned links (idempotent)
 *
 * Usage:
 *   node scripts/migrate-phase1.js --dry-run
 *   node scripts/migrate-phase1.js --apply
 *
 * Safe:
 *   - Re-runnable (idempotent)
 *   - Never deletes links
 *   - Skips aliases that already exist
 *   - Adds fields only where missing
 */
import 'dotenv/config';
import { MongoClient, ObjectId } from 'mongodb';
import fs from 'fs';
import path from 'path';

const DRY = process.argv.includes('--dry-run');
const APPLY = process.argv.includes('--apply');
if (!DRY && !APPLY) {
  console.error('Usage: node scripts/migrate-phase1.js [--dry-run | --apply]');
  process.exit(1);
}

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'shortener';
if (!uri) { console.error('❌ MONGODB_URI not set'); process.exit(1); }

const client = new MongoClient(uri, { family: 4 });
await client.connect();
const db = client.db(dbName);
console.log(`[migrate] Connected → ${dbName} | mode=${DRY ? 'DRY-RUN' : 'APPLY'}`);

// ─── 1. Backup to JSON (always, regardless of mode) ───
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.resolve('backups', `phase1-${ts}`);
fs.mkdirSync(backupDir, { recursive: true });
console.log(`[backup] Writing to ${backupDir}`);

for (const coll of ['users', 'links', 'clickEvents']) {
  const docs = await db.collection(coll).find({}).toArray();
  fs.writeFileSync(path.join(backupDir, `${coll}.json`), JSON.stringify(docs, null, 2));
  console.log(`[backup]   ${coll}: ${docs.length} docs`);
}

if (DRY) {
  console.log('\n[dry-run] Would do the following:');
  const needsFields = await db.collection('links').countDocuments({ isActive: { $exists: false } });
  console.log(`  • add isActive/updatedAt/storageProvider to ${needsFields} links`);
  const ownedLinks = await db.collection('links').countDocuments({ userId: { $ne: null } });
  console.log(`  • backfill aliases for up to ${ownedLinks} owned links`);
  console.log(`  • create unique index on aliases.alias`);
  console.log('\n[dry-run] No changes made. Run with --apply to execute.');
  await client.close();
  process.exit(0);
}

// ─── 2. Add fields to links (idempotent) ───
console.log('\n[step 2] Adding isActive/updatedAt/storageProvider to links...');
const r1 = await db.collection('links').updateMany(
  { isActive: { $exists: false } },
  { $set: { isActive: true, updatedAt: new Date(), storageProvider: 'mongodb' } }
);
console.log(`  ✓ modified ${r1.modifiedCount} links (already had fields: skipped)`);

// ─── 3. Create aliases collection + indexes ───
console.log('\n[step 3] Creating aliases collection + indexes...');
await db.collection('aliases').createIndex({ alias: 1 }, { unique: true });
await db.collection('aliases').createIndex({ ownerUid: 1, status: 1 });
await db.collection('aliases').createIndex({ linkId: 1 });
console.log('  ✓ indexes ensured');

// ─── 4. Backfill aliases for owned links ───
console.log('\n[step 4] Backfilling aliases for owned links...');
const ownedLinks = await db.collection('links')
  .find({ userId: { $ne: null } })
  .toArray();

let created = 0, skipped = 0, failed = 0;
for (const link of ownedLinks) {
  const existing = await db.collection('aliases').findOne({ alias: link.code });
  if (existing) { skipped++; continue; }

  let user;
  try { user = await db.collection('users').findOne({ _id: new ObjectId(link.userId) }); }
  catch { failed++; console.log(`  ✗ ${link.code}: bad userId`); continue; }
  if (!user || !user.firebaseUid) {
    failed++;
    console.log(`  ✗ ${link.code}: owner not found`);
    continue;
  }

  try {
    await db.collection('aliases').insertOne({
      alias: link.code,
      ownerUid: user.firebaseUid,
      status: 'reserved',
      linkId: link._id,
      history: [{
        ownerUid: user.firebaseUid,
        from: link.createdAt || new Date(),
        to: null,
        reason: 'migrated',
      }],
      createdAt: link.createdAt || new Date(),
      updatedAt: new Date(),
      releasedAt: null,
      cooldownUntil: null,
      pendingTransfer: null,
    });
    created++;
  } catch (e) {
    if (e.code === 11000) { skipped++; }
    else { failed++; console.log(`  ✗ ${link.code}: ${e.message}`); }
  }
}

console.log(`\n[step 4] Done: created=${created}, skipped=${skipped}, failed=${failed}`);
console.log(`\n✅ Migration complete. Backup saved at: ${backupDir}`);
console.log(`   If anything looks wrong, restore from JSON backup.`);

await client.close();
