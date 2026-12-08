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
import authRoutes from './routes/auth.js';
import linksRoutes from './routes/links.js';
import userRoutes from './routes/user.js';
import aliasRoutes from './routes/alias.js';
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
app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now(), ...getConnectionState() }));
app.get('/health/db', async (req, res) => {
  const result = await pingDb();
  res.status(result.ok ? 200 : 503).json(result);
});

app.use('/api', generalLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/user', userRoutes);
app.use('/api/aliases', aliasRoutes);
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
