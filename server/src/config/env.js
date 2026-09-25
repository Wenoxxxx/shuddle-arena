import { z } from 'zod';

/** Validate startup configuration; invalid or insecure production values stop startup. */
export function readConfig(env = process.env) {
  const config = z.object({
    MONGODB_URI: z.string().startsWith('mongodb'),
    SESSION_SECRET: z.string().min(32).refine(value => !value.startsWith('replace-'), 'Set a random session secret'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
    COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    SESSION_MAX_AGE_MS: z.coerce.number().int().min(60000).max(2592000000).default(86400000),
    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
  }).parse(env);
  if (env.NODE_ENV === 'production' && !config.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE=true is required in production');
  }
  return config;
}
