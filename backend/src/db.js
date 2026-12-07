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
  family: 4,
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
        clientPromise = null;
        throw err;
      });
  }
  const c = await clientPromise;
  const db = c.db(config.mongoDb);

  if (!indexesDone) {
    try {
      await db.collection('users').createIndex({ firebaseUid: 1 }, { unique: true, sparse: true });
      await db.collection('links').createIndex({ code: 1 }, { unique: true });
      await db.collection('links').createIndex({ userId: 1, createdAt: -1 });
      await db.collection('clickEvents').createIndex({ linkId: 1, timestamp: -1 });
      await db.collection('clickEvents').createIndex({ linkId: 1, visitorHash: 1 });
      indexesDone = true;
      console.log('[MongoDB] ✅ Indexes ensured');
    } catch (e) {
      // Do NOT flip indexesDone — will retry on next getDb() call
      console.error('[MongoDB] ⚠️  Index ensure failed (will retry):', e.message);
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

export async function closeDb() {
  if (clientPromise) {
    try {
      const c = await clientPromise;
      await c.close();
      console.log('[MongoDB] ✅ Connection closed');
    } catch (e) {
      console.error('[MongoDB] Close failed:', e.message);
    }
    clientPromise = null;
    isConnected = false;
  }
}
