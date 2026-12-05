import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '30d', algorithm: 'HS256' });
}
export function verifyToken(token) {
  try { return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }); }
  catch { return null; }
}
