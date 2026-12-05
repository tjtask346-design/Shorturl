import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import { config } from './config.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { csrfProtect } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import linksRoutes from './routes/links.js';
import userRoutes from './routes/user.js';
import redirectRoutes from './routes/redirect.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));
app.use(compression());

// Strict CORS
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // non-browser clients (curl, mobile)
    if (config.allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET','POST','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','X-Requested-With'],
  maxAge: 86400,
}));

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(cookieParser());
app.use(mongoSanitize());
app.use(hpp());

// Health check
app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

// CSRF check on API state-changing routes
app.use('/api', csrfProtect, generalLimiter);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/user', userRoutes);
app.use('/api', linksRoutes); // /api/create
app.use('/', redirectRoutes); // /:code (must be last)

app.use(notFound);
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`[ShortLinx API] Listening on port ${config.port}`);
  console.log(`[ShortLinx API] Env: ${config.env}`);
  console.log(`[ShortLinx API] Frontend: ${config.frontendUrl}`);
  console.log(`[ShortLinx API] Allowed origins: ${config.allowedOrigins.join(', ')}`);
});
