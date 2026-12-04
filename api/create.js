import { neon } from '@neondatabase/serverless';
import { nanoid } from 'nanoid';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }
  const { url } = await req.json();
  try { new URL(url); } catch {
    return new Response(JSON.stringify({ error: 'Invalid URL' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    });
  }
  const sql = neon(process.env.DATABASE_URL);
  const code = nanoid(8);
  await sql`INSERT INTO links (code, destination_url) VALUES (${code}, ${url})`;
  const shortUrl = `${new URL(req.url).origin}/${code}`;
  return new Response(JSON.stringify({ shortUrl }), {
    status: 201, headers: { 'Content-Type': 'application/json' },
  });
}
