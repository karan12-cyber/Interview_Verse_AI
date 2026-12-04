require('./config/loadEnv');

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const { connectDB } = require('./config/db');
const { passport, configurePassport, isGoogleOAuthConfigured } = require('./config/passport');
const authRoutes = require('./routes/authRoutes');
const resumeRoutes = require('./src/routes/resumeRoutes');

const app = express();

const allowedOrigins = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

configurePassport();
app.use(passport.initialize());

app.get('/', (_req, res) => {
  res.redirect(allowedOrigins[0] || 'http://localhost:5173');
});

app.get('/api/health', async (_req, res) => {
  let database = 'disconnected';
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping({ timeoutMS: 3000 });
      database = 'connected';
    } catch {
      // Report an unavailable dependency without exposing connection details.
    }
  }
  res.status(database === 'connected' ? 200 : 503).json({
    success: database === 'connected',
    service: 'interviewverse-backend',
    database,
    googleOAuthConfigured: isGoogleOAuthConfigured(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/resume', resumeRoutes);

app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    success: false,
    message: err.message || 'Internal server error.',
  });
});

async function startServer() {
  const port = Number(process.env.PORT) || 5000;
  const databaseConnection = await connectDB();
  console.log(`[database] MongoDB connected successfully (database: ${databaseConnection.name}).`);

  if (!isGoogleOAuthConfigured()) {
    console.warn('[auth] Google OAuth disabled: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable.');
  }

  app.listen(port, () => {
    console.log(`InterviewVerse AI backend listening on http://localhost:${port}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[database] Backend did not start because the database connection failed:', err.message);
    process.exit(1);
  });
}

module.exports = { app, startServer };
