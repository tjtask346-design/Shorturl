import 'dotenv/config';
import fs from 'fs';
import path from 'path';

// Resolve GOOGLE_APPLICATION_CREDENTIALS from:
//   1. Env var (JSON string)  → Render "Environment Variables"
//   2. Env var (file path)    → Local dev
//   3. Auto-detect in /etc/secrets/  → Render "Secret Files"
function resolveGoogleCreds() {
  // Priority 1: env var as raw JSON
  const envVal = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (envVal && envVal.trim().startsWith('{')) {
    console.log('[Config] Using GOOGLE_APPLICATION_CREDENTIALS from env var (JSON)');
    return { type: 'json', value: envVal };
  }

  // Priority 2: env var as file path
  if (envVal && fs.existsSync(envVal)) {
    console.log('[Config] Using GOOGLE_APPLICATION_CREDENTIALS as file path:', envVal);
    return { type: 'path', value: envVal };
  }

  // Priority 3: auto-detect in Render's /etc/secrets/
  const secretsDir = '/etc/secrets';
  if (fs.existsSync(secretsDir)) {
    const files = fs.readdirSync(secretsDir);
    console.log('[Config] /etc/secrets contains:', files.join(', '));
    // Prefer files with "google" or "firebase" or "service" or "credential" in the name
    const candidates = files.filter(f =>
      /google|firebase|service|credential|account/i.test(f) && f.endsWith('.json')
    );
    const pick = candidates[0] || files.find(f => f.endsWith('.json'));
    if (pick) {
      const fullPath = path.join(secretsDir, pick);
      console.log('[Config] Auto-detected secret file:', fullPath);
      return { type: 'path', value: fullPath };
    }
  }

  return null;
}

const googleCreds = resolveGoogleCreds();

const required = ['MONGODB_URI'];
for (const k of required) {
  if (!process.env[k]) {
    console.error(`\n❌ FATAL: Missing env var ${k}\n`);
    process.exit(1);
  }
}
if (!googleCreds) {
  console.error('\n❌ FATAL: GOOGLE_APPLICATION_CREDENTIALS not found.');
  console.error('   Checked:');
  console.error('   • Env var "GOOGLE_APPLICATION_CREDENTIALS" (JSON or file path)');
  console.error('   • /etc/secrets/ directory (Render Secret Files)\n');
  process.exit(1);
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI,
  mongoDb: process.env.MONGODB_DB || 'shortener',
  frontendUrl: process.env.FRONTEND_URL || 'https://shortlinx.cc.cd',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'https://shortlinx.cc.cd,https://www.shortlinx.cc.cd,http://localhost:3000')
    .split(',').map(s => s.trim()).filter(Boolean),
  isProd: process.env.NODE_ENV === 'production',
  botMode: process.env.BOT_MODE || 'ignore', // 'log' | 'ignore' | 'block'
  googleCreds,
};

function sanitizeUri(uri) {
  try { return uri.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:***@'); }
  catch { return '<unparseable>'; }
}
export const uriDebug = sanitizeUri(config.mongoUri);
