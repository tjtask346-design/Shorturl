const required = ['GOOGLE_APPLICATION_CREDENTIALS', 'MONGODB_URI'];
for (const k of required) {
  if (!process.env[k]) {
    console.error(`\n❌ FATAL: Missing env var ${k}\n`);
    process.exit(1);
  }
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
};

// Print sanitized URI for debug (password hidden)
function sanitizeUri(uri) {
  try {
    return uri.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:***@');
  } catch { return '<unparseable>'; }
}
export const uriDebug = sanitizeUri(config.mongoUri);
