/**
 * Shared alias validation rules.
 * Used by links.js (create/rename) and alias.js (public check endpoint).
 */
export const ALIAS_RE = /^[a-z0-9-]{3,40}$/;

export const RESERVED = new Set([
  // System / routing words
  'api','login','signup','register','dashboard','settings','auth','support','help',
  'about','faq','contact','analytics','link','privacy','terms','admin','static',
  '_next','_vercel','health','aliases','me','account','transfers','reset-password',
  'forgot-password','404','500','static','assets','public','favicon',
]);

/**
 * @param {string} alias
 * @returns {{ ok: boolean, reason?: 'invalid'|'reserved_word' }}
 */
export function validateAlias(alias) {
  if (typeof alias !== 'string') return { ok: false, reason: 'invalid' };
  if (!ALIAS_RE.test(alias)) return { ok: false, reason: 'invalid' };
  if (RESERVED.has(alias)) return { ok: false, reason: 'reserved_word' };
  return { ok: true };
}
