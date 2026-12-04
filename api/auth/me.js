import { getUser } from '../_auth.js';

export default async function handler(req, res) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  return res.status(200).json({ email: user.email, userId: user.userId });
}
