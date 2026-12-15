const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./setup/env');
const { initDB, closeDB } = require('./setup/db');
const requestIdMiddleware = require('./middleware/requestId');
const corsMiddleware = require('./middleware/cors');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { flutterwaveWebhook } = require('./controllers/webhookController');
const apiRoutes = require('./routes');
const { startScheduledPublisher, stopScheduledPublisher } = require('./jobs/publishScheduledContent');
const { runMigrations } = require('./database/migrate');
const {
  ensureCoverDir,
  ensureLessonMediaDir,
} = require('./services/lms/uploadService');
const mailService = require('./services/mailService');

env.validateAuthEnv();
ensureCoverDir();
ensureLessonMediaDir();

const app = express();

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(requestIdMiddleware);
app.use(corsMiddleware);
app.post(
  '/api/v1/payments/webhooks/flutterwave',
  express.raw({ type: 'application/json' }),
  flutterwaveWebhook
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use(
  '/uploads',
  express.static(path.resolve(__dirname, 'uploads'), {
    fallthrough: true,
    maxAge: '7d',
    // Enable byte-range requests so video players can buffer/seek.
    acceptRanges: true,
    setHeaders(res, filePath) {
      if (/\.(mp4|webm|mov)$/i.test(filePath)) {
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  })
);
app.use('/api/v1', apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

let httpServer = null;

async function shutdown(signal) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  try {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    stopScheduledPublisher();
    await closeDB();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}

async function startServer() {
  try {
    const autoMigrate = String(process.env.RUN_MIGRATIONS_ON_START || 'true').toLowerCase() === 'true';
    if (autoMigrate) {
      console.log('Running database migrations…');
      await runMigrations();
    }
    await initDB();
    httpServer = app.listen(env.port, () => {
      console.log(`ACL & AAIRI Backend listening on http://localhost:${env.port} (${env.nodeEnv})`);
      startScheduledPublisher();
      void mailService.verifyOnStartup();
    });
    httpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${env.port} is already in use. Another API process is running — leave that one, or stop it and save again.`);
        process.exit(0);
      }
      throw err;
    });

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
