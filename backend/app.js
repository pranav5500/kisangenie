import './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import multer from 'multer';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './routes/authRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import diseaseRoutes from './routes/diseaseRoutes.js';
import cropRoutes from './routes/cropRoutes.js';
import fertilizerRoutes from './routes/fertilizerRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import iotRoutes from './routes/iotRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// Middlewares
app.use(express.json({ limit: '10mb' })); // Limit body size for image uploads
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Sanitize against NoSQL query injection (Express 5 safe: mutate in place without reassigning req.query)
app.use((req, res, next) => {
  if (req.body) mongoSanitize.sanitize(req.body);
  if (req.params) mongoSanitize.sanitize(req.params);
  if (req.query) mongoSanitize.sanitize(req.query);
  next();
});

const normalizeOrigin = (origin) => origin?.replace(/\/+$/, '');

const allowedOrigins = [
  normalizeOrigin(process.env.CLIENT_URL),
  'https://skilled-slategray-bee-55.hostingersite.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
].filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(normalizeOrigin(origin))) {
      callback(null, true);
    } else {
      const err = new Error('Not allowed by CORS');
      err.statusCode = 403;
      callback(err);
    }
  },
  credentials: true,
}));

// Set security HTTP headers
app.use(helmet());



// Compress all responses
app.use(compression());

// Development logging
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Global Rate Limiting for general API routes (dedicated limiters govern auth & IoT polling/telemetry)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,
  skip: (req) => {
    const reqPath = req.originalUrl.split('?')[0];
    return (
      reqPath === '/api/iot/readings' ||
      /^\/api\/iot\/fields\/[^/]+\/latest$/.test(reqPath) ||
      reqPath === '/api/auth/login' ||
      reqPath === '/api/auth/google' ||
      reqPath === '/api/auth/register'
    );
  },
  message: 'Too many requests from this IP, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply the rate limiting middleware to API calls only
app.use('/api/', apiLimiter);

// Basic route for testing
app.get('/', (req, res) => {
  res.send('KisanGenie API is running...');
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/disease', diseaseRoutes);
app.use('/api/crop', cropRoutes);
app.use('/api/fertilizer', fertilizerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/iot', iotRoutes);

// Serve frontend in production
if (process.env.NODE_ENV === 'production') {
  // Set static folder
  app.use(express.static(path.join(__dirname, '../frontend/dist')));

  // Any route that is not an API route will be redirected to React's index.html
  app.get(/.*/, (req, res) =>
    res.sendFile(path.resolve(__dirname, '../frontend', 'dist', 'index.html'))
  );
} else {
  // 404 handler for API routes in development
  app.use((req, res, next) => {
    res.status(404).json({ message: 'API Route Not Found' });
  });
}

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  if (err instanceof multer.MulterError || err.statusCode === 400) {
    return res.status(400).json({
      message: err.message || 'Bad Request',
    });
  }
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    message: process.env.NODE_ENV === 'production'
      ? 'Internal Server Error'
      : (err.message || 'Internal Server Error'),
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
});

export default app;
