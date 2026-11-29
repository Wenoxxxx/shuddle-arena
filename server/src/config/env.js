import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const DEV_MONGODB_URI = 'mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0';
const SECRET_PLACEHOLDER_PREFIX = 'replace-';
const coordinate = limit => z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  z.coerce.number().min(-limit).max(limit).optional(),
);

/**
 * Validate startup configuration; invalid or insecure production values stop startup.
 * Outside production, a missing MongoDB URI or session secret falls back to local
 * dev defaults with a loud warning so `npm run dev` boots instead of crashing.
 * Production keeps hard requirements: no fallback, no placeholder, no insecure cookies.
 */
export function readConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  let sessionSecret = env.SESSION_SECRET;
  let mongodbUri = env.MONGODB_URI;

  if (!production) {
    if (!sessionSecret || sessionSecret.length < 32 || sessionSecret.startsWith(SECRET_PLACEHOLDER_PREFIX)) {
      sessionSecret = randomBytes(48).toString('hex');
      console.warn('[shuddle] SESSION_SECRET missing or placeholder — using an ephemeral dev secret; sessions reset on restart. Set server/.env for persistence.');
    }
    if (!mongodbUri) {
      mongodbUri = DEV_MONGODB_URI;
      console.warn(`[shuddle] MONGODB_URI unset — defaulting to ${DEV_MONGODB_URI}`);
    }
  }

  const config = z.object({
    NODE_ENV: z.string().default('development'),
    MONGODB_URI: z.string().startsWith('mongodb'),
    SESSION_SECRET: z.string().min(32).refine(value => !value.startsWith('replace-'), 'Set a random session secret'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    // Browsers send Origin without a path, so a pasted trailing slash would block every write.
    CORS_ORIGIN: z.string().url().default('http://localhost:5173').transform(value => new URL(value).origin),
    COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    SESSION_MAX_AGE_MS: z.coerce.number().int().min(60000).max(2592000000).default(86400000),
    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
    GOOGLE_CLIENT_ID: z.string().default(''),
    GOOGLE_CLIENT_SECRET: z.string().default(''),
    GOOGLE_REDIRECT_URI: z.string().url().default('http://localhost:4000/api/auth/google/callback'),
    GOOGLE_DRIVE_REDIRECT_URI: z.string().url().default('http://localhost:4000/api/drive/callback'),
    BREVO_API_KEY: z.string().default(''),
    BREVO_FROM_EMAIL: z.string().default(''),
    RECAPTCHA_SITE_KEY: z.string().default(''),
    RECAPTCHA_SECRET_KEY: z.string().default(''),
    COURT_LAT: coordinate(90),
    COURT_LNG: coordinate(180),
    CONFIG_ENCRYPTION_KEY_HEX: z.string().default('').refine(
      value => value === '' || /^[0-9a-fA-F]{64}$/.test(value),
      'must be a 32-byte key encoded as 64 hexadecimal characters',
    ),
    PARTNER_INVITE_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(48),
    GUEST_DOCUMENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
    DOCUMENT_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    DOCUMENT_MAX_BYTES: z.coerce.number().int().min(1024).max(20 * 1024 * 1024).default(5 * 1024 * 1024),
    EDIT_LOCK_TTL_SECONDS: z.coerce.number().int().min(60).max(1800).default(300),
  }).parse({ ...env, SESSION_SECRET: sessionSecret, MONGODB_URI: mongodbUri });
  if (production && !config.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE=true is required in production');
  }
  return config;
}
