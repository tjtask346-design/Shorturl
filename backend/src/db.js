import { MongoClient } from 'mongodb';
import { config } from './config.js';

let clientPromise;
let indexesDone = false;

export async function getDb() {
  if (!clientPromise) {
    const client = new MongoClient(config.mongoUri, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 10,
    });
    clientPromise = client.connect();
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
    } catch (e) { console.error('Index ensure:', e.message); }
  }
  return db;
}
