const dotenv = require('dotenv');
const path = require('path');
const { resolveFlutterwaveSecret } = require('../services/payments/flutterwaveKeys');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

function envFlag(name) {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === '') return null;
  const value = String(raw).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;
  return null;
}

function parseDatabaseUrl(raw) {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')).split('/')[0];
    const sslMode = (parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('sslmode') || '').toUpperCase();
    const sslFlag = parsed.searchParams.get('ssl');
    const ssl =
      sslMode === 'REQUIRED' ||
      sslMode === 'VERIFY_CA' ||
      sslMode === 'VERIFY_IDENTITY' ||
      String(sslFlag || '').toLowerCase() === 'true';
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 3306,
      user: decodeURIComponent(parsed.username || ''),
      password: decodeURIComponent(parsed.password || ''),
      database,
      ssl,
    };
  } catch {
    throw new Error('DATABASE_URL is not a valid MySQL connection URI.');
  }
}

const fromUrl = parseDatabaseUrl(process.env.DATABASE_URL);
const sslRequested =
  String(process.env.DB_SSL || (fromUrl?.ssl ? 'true' : 'false')).toLowerCase() === 'true';
const sslCa = process.env.DB_SSL_CA ? process.env.DB_SSL_CA.replace(/\\n/g, '\n') : '';
const sslRejectUnauthorized = sslCa
  ? String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false'
  : String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() === 'true';

function mysqlSsl() {
  if (!sslRequested) return undefined;
  return {
    rejectUnauthorized: sslRejectUnauthorized,
    ...(sslCa ? { ca: sslCa } : {}),
  };
}

const env = {
  port: Number(process.env.PORT) || 8080,
  nodeEnv: process.env.NODE_ENV || 'development',
  allowedOrigins: (
    process.env.ALLOWED_ORIGINS ||
    'http://localhost:5173,http://localhost:5174,http://localhost:5175,http://127.0.0.1:5173,http://127.0.0.1:5175,https://www.aairi.africa,https://aairi.africa,https://admin.aairi.africa,https://aairiadmin.netlify.app'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  db: {
    host: process.env.DB_HOST || fromUrl?.host || '127.0.0.1',
    port: Number(process.env.DB_PORT || fromUrl?.port) || 3306,
    user: process.env.DB_USER || fromUrl?.user || '',
    password: process.env.DB_PASSWORD || fromUrl?.password || '',
    database: process.env.DB_NAME || fromUrl?.database || 'acl_aairi_db',
    connectionLimit: Math.max(1, Number(process.env.DB_CONNECTION_LIMIT) || 10),
    ssl: sslRequested,
    sslOptions: mysqlSsl(),
  },
  mongoUri: process.env.MONGODB_URI || '',
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'ibeere@aairi.africa',
    notifyTo: process.env.MAIL_NOTIFY_TO || 'ibeere@aairi.africa',
    notifyEnquiriesAairi: process.env.MAIL_NOTIFY_ENQUIRIES_AAIRI || process.env.MAIL_NOTIFY_TO || 'ibeere@aairi.africa',
    notifyEnquiriesAcl: process.env.MAIL_NOTIFY_ENQUIRIES_ACL || process.env.MAIL_NOTIFY_TO || 'ibeere@aairi.africa',
    notifyApplications: process.env.MAIL_NOTIFY_APPLICATIONS || process.env.MAIL_NOTIFY_TO || 'ibeere@aairi.africa',
    notifyPayments: process.env.MAIL_NOTIFY_PAYMENTS || process.env.MAIL_NOTIFY_TO || 'ibeere@aairi.africa',
    adminUrl: (process.env.AAIRI_ADMIN_URL || 'http://localhost:5175').replace(/\/+$/, ''),
    lmsUrl: (process.env.LMS_PUBLIC_URL || process.env.AAIRI_PUBLIC_URL || 'https://www.aairi.africa').replace(
      /\/+$/,
      ''
    ),
  },
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  cookieDomain: process.env.COOKIE_DOMAIN || '',
  accessTokenTtl: process.env.JWT_ACCESS_TTL || '15m',
  accessTokenTtlMs: Number(process.env.JWT_ACCESS_TTL_MS) || 15 * 60 * 1000,
  refreshTokenTtlMs: Number(process.env.JWT_REFRESH_TTL_MS) || 7 * 24 * 60 * 60 * 1000,
  payments: (() => {
    const flutterwave = resolveFlutterwaveSecret(process.env);
    const flutterwaveFlag = envFlag('FLUTTERWAVE_ENABLED');
    const bankFlag = envFlag('BANK_TRANSFER_ENABLED');
    const paymentsFlag = envFlag('PAYMENTS_ENABLED');
    const flutterwaveEnabled = Boolean(flutterwave.usable && flutterwaveFlag !== false);
    const bankTransferEnabled = bankFlag !== false;
    return {
      enabled: paymentsFlag === true || flutterwaveEnabled || bankTransferEnabled,
      flutterwaveEnabled,
      bankTransferEnabled,
      flutterwaveSecretKey: flutterwave.key,
      flutterwaveKeyKind: flutterwave.kind,
      flutterwaveConfigMessage: flutterwave.message,
      flutterwaveWebhookSecret: String(process.env.FLUTTERWAVE_WEBHOOK_SECRET || '').trim(),
      flutterwaveBaseUrl: String(process.env.FLUTTERWAVE_BASE_URL || 'https://api.flutterwave.com')
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/v3$/i, ''),
      publicSiteUrl: (process.env.AAIRI_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, ''),
      maxUploadMb: Math.max(1, Number(process.env.PAYMENT_MAX_UPLOAD_MB) || 5),
      uploadDir: process.env.PAYMENT_UPLOAD_DIR || '',
    };
  })(),
  cms: {
    storageProvider: (process.env.CMS_STORAGE_PROVIDER || 'local').toLowerCase(),
    localDir: process.env.CMS_LOCAL_DIR || path.resolve(__dirname, '../uploads/cms'),
    publicBaseUrl: process.env.CMS_PUBLIC_BASE_URL || '',
    maxUploadBytes: Math.max(1, Number(process.env.CMS_MAX_UPLOAD_MB) || 80) * 1024 * 1024,
    jobSecret: process.env.CMS_JOB_SECRET || '',
    s3: {
      region: process.env.CMS_S3_REGION || 'auto',
      endpoint: process.env.CMS_S3_ENDPOINT || '',
      bucket: process.env.CMS_S3_BUCKET || '',
      accessKeyId: process.env.CMS_S3_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.CMS_S3_SECRET_ACCESS_KEY || '',
    },
  },
};

function validateAuthEnv() {
  if (env.nodeEnv === 'production' && !env.jwtAccessSecret) {
    throw new Error('Missing required environment variable: JWT_ACCESS_SECRET');
  }
  if (!env.jwtAccessSecret) {
    env.jwtAccessSecret = 'dev-only-change-me-aairi-admin-access';
  }
}

function validateDbEnv() {
  const missing = [];
  if (!env.db.host) missing.push('DB_HOST');
  if (!env.db.user) missing.push('DB_USER');
  if (!env.db.database) missing.push('DB_NAME');
  if (env.nodeEnv === 'production' && !env.db.password) {
    missing.push('DB_PASSWORD');
  }

  if (missing.length > 0) {
    throw new Error(`Missing required database environment variable(s): ${missing.join(', ')}`);
  }
}

env.validateDbEnv = validateDbEnv;
env.validateAuthEnv = validateAuthEnv;

module.exports = env;
