import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import { config } from './config.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import linksRoutes from './routes/links.js';
import userRoutes from './routes/user.js';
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
    return cb(new Error('Not allowed by CORS'));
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

app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

app.use('/api', generalLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/user', userRoutes);
app.use('/api', linksRoutes);
app.use('/', redirectRoutes);

app.use(notFound);
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`[ShortLinx API] Listening on ${config.port} | env=${config.env}`);
  console.log(`[ShortLinx API] Frontend: ${config.frontendUrl}`);
  console.log(`[ShortLinx API] Origins: ${config.allowedOrigins.join(', ')}`);
});
