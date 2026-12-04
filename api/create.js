import { nanoid } from 'nanoid';
import { getDb } from './_db.js';
import { getUser } from './_auth.js';
import { rateLimit, getClientIp } from './_rateLimit.js';

const RESERVED = new Set(['api','login','signup','dashboard','about','faq','contact','analytics','link','privacy','terms','admin','static','_next','_vercel']);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { url, customAlias } = req.body || {};
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  const db = await getDb();
  const user = getUser(req);
  const ip = getClientIp(req);

  const rl = await rateLimit(db, `create:${ip}`, user ? 30 : 10, 60);
  if (!rl.allowed) return res.status(429).json({ error: 'Too many requests. Try again in a minute.' });

  let code;
  if (customAlias) {
    const alias = String(customAlias).trim();
    if (!/^[a-zA-Z0-9_-]{3,24}$/.test(alias)) {
      return res.status(400).json({ error: 'Alias must be 3–24 chars: letters, numbers, _ or -' });
    }
    if (RESERVED.has(alias.toLowerCase())) {
      return res.status(400).json({ error: 'That alias is reserved' });
    }
    const exists = await db.collection('links').findOne({ code: alias });
    if (exists) return res.status(409).json({ error: 'Alias already taken' });
    code = alias;
  } else {
    code = nanoid(8);
    let tries = 0;
    while (await db.collection('links').findOne({ code }) && tries++ < 3) code = nanoid(8);
  }

  await db.collection('links').insertOne({
    code,
    url,
    userId: user ? user.userId : null,
    customAlias: customAlias || null,
    clicks: 0,
    createdAt: new Date(),
  });

  const origin = req.headers.origin || `https://${req.headers.host}`;
  return res.status(201).json({ shortUrl: `${origin}/${code}`, code });
}
