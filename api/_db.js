import { MongoClient } from 'mongodb';

let clientPromise;
let indexesEnsured = false;

export function getDb() {
  if (!clientPromise) {
    const client = new MongoClient(process.env.MONGODB_URI);
    clientPromise = client.connect();
  }
  return clientPromise.then(async (c) => {
    const db = c.db(process.env.MONGODB_DB || 'shortener');
    if (!indexesEnsured) {
      indexesEnsured = true;
      try {
        await db.collection('users').createIndex({ email: 1 }, { unique: true });
        await db.collection('links').createIndex({ code: 1 }, { unique: true });
        await db.collection('links').createIndex({ userId: 1, createdAt: -1 });
        await db.collection('clickEvents').createIndex({ linkId: 1, timestamp: -1 });
        await db.collection('clickEvents').createIndex({ linkId: 1, visitorHash: 1 });
        await db.collection('rateLimit').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      } catch (e) { /* best effort */ }
    }
    return db;
  });
}
