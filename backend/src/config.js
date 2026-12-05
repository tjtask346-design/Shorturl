const required = ['MONGODB_URI'];
for (const k of required) {
  if (!process.env[k]) {
    console.error(`FATAL: Missing env var ${k}`);
    process.exit(1);
  }
}
if (!process.env.JWT_SECRET) {
  console.warn('⚠️  JWT_SECRET missing — auth may not work (Firebase handles tokens though)');
}
export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI,
  mongoDb: process.env.MONGODB_DB || 'shortener',
  jwtSecret: process.env.JWT_SECRET || 'unused-with-firebase',
  frontendUrl: process.env.FRONTEND_URL || 'https://shortlinx.cc.cd',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'https://shortlinx.cc.cd,https://www.shortlinx.cc.cd,http://localhost:3000')
    .split(',').map(s => s.trim()).filter(Boolean),
  isProd: process.env.NODE_ENV === 'production',
};
