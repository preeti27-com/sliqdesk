import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv({ quiet: true });

const bool = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WORKER_HEALTH_PORT: z.coerce.number().int().positive().default(4001),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  // Only the API signs and verifies tokens, so the worker may run without it.
  JWT_SECRET: z
    .string()
    .transform((value) => value || undefined)
    .pipe(z.string().min(32, 'must be at least 32 characters').optional())
    .optional(),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(28_800),
  COOKIE_SECURE: bool.default(false),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Number of reverse proxies in front of the API; needed for correct client IPs.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  SLA_MINUTES: z.coerce.number().positive().default(5),
  SLA_SWEEP_SECONDS: z.coerce.number().int().positive().default(60),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;

export function requireJwtSecret(): string {
  if (!env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required to run the API (at least 32 characters).');
  }
  return env.JWT_SECRET;
}
