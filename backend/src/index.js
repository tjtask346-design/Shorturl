import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import { config } from './config.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFound } from './middleware/error.js';
import { pingDb, getConnectionState, closeDb } from './db.js';
import { pingFirestore, getFirestoreState } from './firestore.js';
import { getMongoStorageMb, isOverStorageThreshold } from './utils/storageFallback.js';
import authRoutes from './routes/auth.js';
import linksRoutes from './routes/links.js';
import userRoutes from './routes/user.js';
import aliasRoutes from './routes/alias.js';
import verifyRoutes from './routes/verify.js';
import transferRoutes from './routes/transfer.js';
import redirectRoutes from './routes/redirect.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));
app.use(compression());

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (config.allowedOrigins.includes(origin)) return cb(null, true);
    // Do NOT throw — silently omit CORS header so browser shows a clean CORS error
    return cb(null, false);
  },
  credentials: true,
  methods: ['GET','POST','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
  maxAge: 86400,
}));

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(mongoSanitize());
app.use(hpp());

// Health
app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now(), ...getConnectionState(), firestore: getFirestoreState() }));
app.get('/health/db', async (req, res) => {
  const result = await pingDb();
  res.status(result.ok ? 200 : 503).json(result);
});

app.get('/health/firestore', async (req, res) => {
  const result = await pingFirestore();
  res.status(result.ok ? 200 : 503).json(result);
});

app.get('/health/storage', async (req, res) => {
  const [mongoMb, overThreshold] = await Promise.all([
    getMongoStorageMb(),
    isOverStorageThreshold(),
  ]);
  res.json({
    mongodbMb: mongoMb,
    overThreshold,
    thresholdMb: parseInt(process.env.MONGODB_STORAGE_THRESHOLD_MB) || 400,
  });
});

// Manual migration trigger — cron calls this every 5 min
// Protected by ADMIN_MIGRATE_TOKEN env var
app.post('/api/admin/migrate-firestore', async (req, res) => {
  const token = req.headers['x-migrate-token'];
  if (!process.env.ADMIN_MIGRATE_TOKEN || token !== process.env.ADMIN_MIGRATE_TOKEN) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const { execFile } = await import('child_process');
    const path = await import('path');
    const scriptPath = path.resolve(process.cwd(), 'scripts/migrate-firestore-to-mongo.js');
    execFile('node', [scriptPath, '--apply'], { timeout: 60000, env: process.env }, (err, stdout, stderr) => {
      if (err) return res.status(500).json({ error: err.message, stderr });
      res.json({ ok: true, output: stdout, stderr });
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.use('/api', generalLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/user', userRoutes);
app.use('/api/aliases', aliasRoutes);
app.use('/api', verifyRoutes);
app.use('/api/transfers', transferRoutes);
app.use('/', redirectRoutes);

app.use(notFound);
app.use(errorHandler);

const server = app.listen(config.port, async () => {
  console.log(`[ShortLinx API] Listening on ${config.port} | env=${config.env}`);
  console.log(`[ShortLinx API] Frontend: ${config.frontendUrl}`);
  console.log(`[ShortLinx API] Origins: ${config.allowedOrigins.join(', ')}`);

  console.log('\n[MongoDB] Testing connection on startup...');
  const r = await pingDb();
  if (r.ok) {
    console.log('[MongoDB] ✅ Startup ping SUCCESS');
  } else {
    console.log('[MongoDB] ❌ Startup ping FAILED');
    console.log('[MongoDB]    Error:', r.error);
    console.log('[MongoDB]    Code:', r.code);
    console.log('[MongoDB]    URI:', r.uri);
  }
});

// Graceful shutdown
async function shutdown(signal) {
  console.log(`\n[Shutdown] Received ${signal}, closing server...`);
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
