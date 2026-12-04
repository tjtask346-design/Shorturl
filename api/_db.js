import { MongoClient } from 'mongodb';

let clientPromise;

export function getDb() {
  if (!clientPromise) {
    const client = new MongoClient(process.env.MONGODB_URI);
    clientPromise = client.connect();
  }
  return clientPromise.then((c) => c.db(process.env.MONGODB_DB || 'shortener'));
}
