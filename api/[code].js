import { getDb } from './_db.js';

export default async function handler(req, res) {
  const { code } = req.query;
  const db = await getDb();
  const doc = await db.collection('links').findOne({ code });
  if (!doc) return res.status(404).send('Not found');

  db.collection('links')
    .updateOne({ code }, { $inc: { clicks: 1 } })
    .catch(() => {});

  return res.redirect(301, doc.url);
}
