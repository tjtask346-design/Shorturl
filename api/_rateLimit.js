export function getClientIp(req) {
  return (req.headers['x-forwarded-for']?.split(',')[0].trim()
    || req.headers['x-real-ip']
    || req.socket?.remoteAddress || 'unknown');
}

export async function rateLimit(db, key, limit, windowSeconds) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
  const coll = db.collection('rateLimit');
  const active = await coll.findOne({ _id: key, expiresAt: { $gt: now } });
  if (active) {
    if (active.count >= limit) return { allowed: false, remaining: 0 };
    const r = await coll.findOneAndUpdate({ _id: key }, { $inc: { count: 1 } }, { returnDocument: 'after' });
    return { allowed: true, remaining: Math.max(0, limit - (r?.count ?? active.count + 1)) };
  }
  await coll.updateOne({ _id: key }, { $set: { count: 1, expiresAt } }, { upsert: true });
  return { allowed: true, remaining: limit - 1 };
}
