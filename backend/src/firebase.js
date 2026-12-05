import admin from 'firebase-admin';

if (!admin.apps.length) {
  let creds = null;
  const raw = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (raw) {
    try {
      creds = JSON.parse(raw);
      if (creds.private_key) {
        creds.private_key = creds.private_key.replace(/\\n/g, '\n');
      }
    } catch (e) {
      console.error('FATAL: Cannot parse GOOGLE_APPLICATION_CREDENTIALS:', e.message);
      process.exit(1);
    }
  }
  admin.initializeApp({
    credential: creds ? admin.credential.cert(creds) : admin.credential.applicationDefault(),
  });
  console.log('[Firebase Admin] Initialized');
}
export default admin;
