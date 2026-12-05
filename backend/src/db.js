import { MongoClient } from 'mongodb';
import { config, uriDebug } from './config.js';

let clientPromise;
let indexesDone = false;
let lastError = null;
let isConnected = false;

const clientOptions = {
  serverSelectionTimeoutMS: 15000,
  connectTimeoutMS: 15000,
  socketTimeoutMS: 30000,
  maxPoolSize: 10,
  // 🔑 Fix for Render SSL alert 80 (driver 6.9+ issue)
  autoSelectFamily: false,
  retryWrites: true,
  retryReads: true,
};

export async function getDb() {
  if (!clientPromise) {
    console.log(`[MongoDB] Connecting to: ${uriDebug}`);
    console.log(`[MongoDB] Database: ${config.mongoDb}`);
    const client = new MongoClient(config.mongoUri, clientOptions);
    clientPromise = client.connect()
      .then((c) => {
        isConnected = true;
        lastError = null;
        console.log('[MongoDB] ✅ Connected successfully');
        return c;
      })
      .catch((err) => {
        isConnected = false;
        lastError = err.message;
        console.error('[MongoDB] ❌ Connection FAILED:', err.message);
        console.error('[MongoDB] Error code:', err.code);
        console.error('[MongoDB] Error name:', err.name);
        clientPromise = null; // allow retry on next request
        throw err;
      });
  }
  const c = await clientPromise;
  const db = c.db(config.mongoDb);

  if (!indexesDone) {
    indexesDone = true;
    try {
      await db.collection('users').createIndex({ firebaseUid: 1 }, { unique: true, sparse: true });
      await db.collection('links').createIndex({ code: 1 }, { unique: true });
      await db.collection('links').createIndex({ userId: 1, createdAt: -1 });
      await db.collection('clickEvents').createIndex({ linkId: 1, timestamp: -1 });
      await db.collection('clickEvents').createIndex({ linkId: 1, visitorHash: 1 });
      console.log('[MongoDB] ✅ Indexes ensured');
    } catch (e) {
      console.error('[MongoDB] ⚠️  Index ensure failed:', e.message);
    }
  }
  return db;
}

export async function pingDb() {
  try {
    const db = await getDb();
    const result = await db.admin().ping();
    return { ok: true, result, uri: uriDebug, db: config.mongoDb };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      code: err.code,
      name: err.name,
      uri: uriDebug,
      db: config.mongoDb,
    };
  }
}

export function getConnectionState() {
  return { isConnected, lastError };
}
