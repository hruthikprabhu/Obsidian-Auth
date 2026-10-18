const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const dotenv = require('dotenv');
const helmet = require('helmet');
const path = require('path');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const userRoutes = require('./routes/userRoutes');
const managerRoutes = require('./routes/managerRoutes');
const fileRoutes = require('./routes/fileRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const authMiddleware = require('./middleware/authMiddleware');
const { csrfProtection } = require('./middleware/csrfProtection');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const roleMiddleware = require('./middleware/roleMiddleware');
const { getMissingAwsConfig, isS3Configured } = require('./config/s3');
const { getScannerStatus } = require('./services/malwareScanService');
const { initializeTempFileCleanupScheduler } = require('./services/tempFileCleanupService');
const sanitizeRequest = require('./middleware/sanitizeRequest');
const ensureDefaultAdmin = require('./utils/ensureDefaultAdmin');
const ensureDefaultSubscriptionPlans = require('./utils/ensureDefaultSubscriptionPlans');

const loadEnvironment = () => {
  const candidatePaths = [
    path.join(__dirname, '.env'),
    path.join(__dirname, '..', '.env'),
  ];

  candidatePaths.forEach((envPath) => {
    dotenv.config({
      path: envPath,
      override: false,
    });
  });
};

loadEnvironment();

const parsedPort = Number.parseInt(process.env.PORT, 10);
const REQUESTED_PORT = Number.isFinite(parsedPort) ? parsedPort : 5000;

const PORT_FALLBACK_ENABLED =
  process.env.PORT_FALLBACK === 'true' ||
  (process.env.PORT_FALLBACK !== 'false' && process.env.NODE_ENV !== 'production');

const parsedFallbackRange = Number.parseInt(process.env.PORT_FALLBACK_RANGE, 10);
const PORT_FALLBACK_RANGE = Number.isFinite(parsedFallbackRange) ? parsedFallbackRange : 20;
const MAX_PORT = PORT_FALLBACK_ENABLED
  ? REQUESTED_PORT + PORT_FALLBACK_RANGE
  : REQUESTED_PORT;

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CHART_JS_DIST_DIR = path.join(__dirname, 'node_modules', 'chart.js', 'dist');

const isLocalDevOrigin = (origin) => {
  try {
    const parsed = new URL(origin);
    return ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch (error) {
    return false;
  }
};

const getAllowedOrigins = () => {
  const configuredOrigins = [
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGINS,
  ]
    .filter(Boolean)
    .flatMap((value) => String(value).split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  return new Set([
    ...configuredOrigins,
    `http://localhost:${REQUESTED_PORT}`,
    `http://127.0.0.1:${REQUESTED_PORT}`,
  ]);
};

const app = express();
app.set('trust proxy', process.env.TRUST_PROXY === 'false' ? false : true);

const allowedOrigins = getAllowedOrigins();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'", 'https://api64.ipify.org'],
        imgSrc: ["'self'", 'data:'],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      const allowLocalDevOrigin =
        process.env.NODE_ENV !== 'production' && origin && isLocalDevOrigin(origin);

      if (!origin || allowedOrigins.has(origin) || allowLocalDevOrigin) {
        return callback(null, true);
      }

      const error = new Error('CORS origin not allowed');
      error.statusCode = 403;
      return callback(error);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Client-Public-Ip',
      'X-CSRF-Token',
      'X-Device-Fingerprint',
      'X-Device-Name',
      'X-Device-Timezone',
    ],
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(sanitizeRequest);
app.get(
  '/admin/analytics',
  authMiddleware,
  roleMiddleware('admin'),
  (req, res) => res.redirect(302, '/admin/analytics.html')
);
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.use('/vendor/chartjs', express.static(CHART_JS_DIST_DIR));

app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/health', (req, res) => {
  return getScannerStatus()
    .catch((error) => ({
      healthy: false,
      message: error.message,
    }))
    .then((scanner) => res.status(200).json({
      success: true,
      message: 'Server is running',
      timestamp: new Date().toISOString(),
      storage: {
        provider: 's3',
        configured: isS3Configured(),
        ...(process.env.NODE_ENV !== 'production'
          ? { missingEnvironmentVariables: getMissingAwsConfig() }
          : {}),
      },
      security: {
        scannerHealthy: Boolean(scanner?.healthy),
        scannerMessage: scanner?.message || 'Scanner status unavailable.',
      },
    }));
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', csrfProtection, adminRoutes);
app.use('/api/user', csrfProtection, userRoutes);
app.use('/api/manager', csrfProtection, managerRoutes);
app.use('/api/files', csrfProtection, fileRoutes);
app.use('/api/subscriptions', csrfProtection, subscriptionRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

let PORT = REQUESTED_PORT;
initializeTempFileCleanupScheduler();

connectDB().then(() => {
  ensureDefaultAdmin()
    .then(() => {
      return ensureDefaultSubscriptionPlans();
    })
    .then(() => {
      const server = app.listen(PORT, () => {
        const address = server.address();
        if (address && typeof address === 'object' && typeof address.port === 'number') {
          PORT = address.port;
        }

        if (PORT !== REQUESTED_PORT) {
          console.warn(`[WARN] Using port ${PORT} (requested ${REQUESTED_PORT}).`);
        }

        if (!isS3Configured()) {
          console.warn(
            `[WARN] AWS S3 uploads are disabled. Missing environment variables: ${getMissingAwsConfig().join(', ')}`
          );
        }

        console.log('\n========================================');
        console.log('  ObsidianAuth Server Running');
        console.log('========================================');
        console.log(`  Frontend: http://localhost:${PORT}/`);
        console.log(`  API:      http://localhost:${PORT}/api`);
        console.log(`  Health:   http://localhost:${PORT}/health`);
        console.log('========================================\n');
      });

      server.on('error', (error) => {
        if (error && error.code === 'EADDRINUSE' && PORT_FALLBACK_ENABLED && PORT < MAX_PORT) {
          const nextPort = PORT + 1;
          console.warn(`\n[WARN] Port ${PORT} is already in use. Trying ${nextPort}...`);
          PORT = nextPort;
          setTimeout(() => server.listen(PORT), 200);
          return;
        }

        if (error && error.code === 'EADDRINUSE') {
          console.error(`\n[ERROR] Port ${PORT} is already in use.`);
          console.error(
            `Stop the other server process, or run with a different port (PowerShell example):\n  $env:PORT=5001; node server.js\n`
          );
          process.exit(1);
        }

        console.error('[ERROR] Server failed to start:', error);
        process.exit(1);
      });
    })
    .catch((error) => {
      console.error(`Startup seed error: ${error.message}`);
      process.exit(1);
    });
});
