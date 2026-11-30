import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDB, { getMongoStatus } from './config/db.js';
import authRoutes from './routes/auth.js';
import interviewRoutes from './routes/interviews.js';
import { isGeminiConfigured } from './gemini.js';
import { isSupabaseConfigured, testSupabaseConnection } from './supabase.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

const app = express();
const PORT = process.env.PORT || 5000;

const isProd = process.env.NODE_ENV === 'production';
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (curl, server-to-server, healthchecks) with no Origin header
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0) {
      // Allow all origins only when CORS_ORIGIN is not configured (e.g., local dev)
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '10mb' }));

// Health and Diagnostics endpoint
app.get('/api/health', async (req, res) => {
  const supabaseStatus = await testSupabaseConnection();
  const mongoStatus = getMongoStatus();
  return res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    services: {
      mongoDB: {
        configured: mongoStatus.configured,
        connected: mongoStatus.connected,
        status: mongoStatus.connected ? 'Connected (MongoDB Atlas)' : mongoStatus.state
      },
      geminiAi: {
        configured: isGeminiConfigured,
        model: 'gemini-2.5-flash',
        status: isGeminiConfigured ? 'Ready (Gemini API Active)' : 'Demo Mode (Intelligent Curated Engine)'
      },
      supabasePostgreSQL: {
        configured: isSupabaseConfigured,
        connected: supabaseStatus.connected,
        message: supabaseStatus.message
      }
    }
  });
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/interviews', interviewRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'CORS policy: origin not allowed' });
  }
  res.status(500).json({
    error: 'Internal Server Error',
    ...(isProd ? {} : { message: err.message || 'An unexpected error occurred' })
  });
});

// Start Server after MongoDB Atlas connection
async function startServer() {
  // Fail fast in production if JWT_SECRET is missing
  if (isProd && (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim())) {
    console.error('FATAL: JWT_SECRET environment variable is required in production.');
    process.exit(1);
  }

  await connectDB();

  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🚀 PrepPulse AI Server running on http://localhost:${PORT}`);
    console.log(`🍃 MongoDB Atlas Status: CONNECTED`);
    console.log(`🤖 Gemini AI Status: ${isGeminiConfigured ? 'ACTIVE (@google/genai)' : 'FALLBACK ENGINE (Add GEMINI_API_KEY to activate)'}`);
    console.log(`🗄️ Supabase Status: ${isSupabaseConfigured ? 'CONFIGURED' : 'LOCAL PERSISTENT STORE (Add SUPABASE_URL to activate)'}`);
    console.log(`=======================================================`);
  });
}

startServer();
