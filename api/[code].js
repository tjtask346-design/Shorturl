import { neon } from '@neondatabase/serverless';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const { code } = req.query;
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`SELECT destination_url FROM links WHERE code = ${code} LIMIT 1`;
  if (rows.length === 0) return new Response('Not found', { status: 404 });
  return Response.redirect(rows[0].destination_url, 301);
}
