import admin from 'firebase-admin';
import fs from 'fs';
import { config } from './config.js';

if (!admin.apps.length) {
  let creds = null;
  const src = config.googleCreds;

  if (src.type === 'json') {
    creds = JSON.parse(src.value);
    if (creds.private_key) creds.private_key = creds.private_key.replace(/\\n/g, '\n');
    console.log('[Firebase Admin] Using JSON from env var');
  } else if (src.type === 'path') {
    const raw = fs.readFileSync(src.value, 'utf8');
    creds = JSON.parse(raw);
    if (creds.private_key) creds.private_key = creds.private_key.replace(/\\n/g, '\n');
    console.log('[Firebase Admin] Using JSON from file:', src.value);
  }

  if (!creds) {
    console.error('FATAL: No Firebase credentials resolved');
    process.exit(1);
  }

  admin.initializeApp({ credential: admin.credential.cert(creds) });
  console.log('[Firebase Admin] ✅ Initialized for project:', creds.project_id);
}
export default admin;
