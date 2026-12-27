import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5200),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  APP_URL: z.string().url().optional(),
  PUBLIC_SITE_URL: z.string().url().default('http://localhost:3200'),
  ALLOWED_ORIGIN: z.string().min(1).default('http://localhost:3200'),
  ALLOWED_ORIGINS: z.string().optional(),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/pharmacy_ansari'),
  MONGODB_DB_NAME: z.string().trim().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().default(''),
  CLOUDINARY_API_KEY: z.string().trim().default(''),
  CLOUDINARY_API_SECRET: z.string().trim().default(''),
  STORE_ID: z.string().trim().default('primary'),
  STORE_TIMEZONE: z.string().trim().default('Asia/Kolkata'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(25).default(5),
  MAX_EXCEL_SIZE_MB: z.coerce.number().int().min(1).max(50).default(10),
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().trim().default(''),
  SMTP_FROM: z.string().trim().default(''),
  SESSION_SECRET: z.string().min(32).default('dev-only-change-me-in-production-session-secret-64-chars-minimum'),
  CSRF_SECRET: z.string().min(32).default('dev-only-change-me-in-production-csrf-secret-64-chars-minimum'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  UPLOADS_DIR: z.string().min(1).default('./uploads'),
  ALLOW_DEMO_SEED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  TRANSLATION_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  TRANSLATION_PROVIDER: z
    .enum(['auto', 'libretranslate', 'mymemory', 'none'])
    .default('auto'),
  TRANSLATION_API_KEY: z.string().trim().default(''),
  TRANSLATION_API_URL: z.string().trim().default(''),
});

function loadEnv() {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const env = parsed.data;
  const rawOrigins = (env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN)
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (rawOrigins.includes('*')) {
    throw new Error('ALLOWED_ORIGIN / ALLOWED_ORIGINS cannot contain "*" when credentialed cookies are used');
  }

  if (env.NODE_ENV === 'production') {
    if (!process.env.MONGODB_URI || env.MONGODB_URI.includes('<db_username>') || env.MONGODB_URI.includes('<password>')) {
      throw new Error('Production requires an explicit, valid MONGODB_URI without placeholders');
    }
    if (env.ALLOW_DEMO_SEED) {
      throw new Error('ALLOW_DEMO_SEED must be disabled in production');
    }
    if (
      env.SESSION_SECRET.includes('dev-only-change-me') ||
      env.CSRF_SECRET.includes('dev-only-change-me')
    ) {
      throw new Error('Production requires strong non-default SESSION_SECRET and CSRF_SECRET');
    }
    const pubUrl = new URL(env.APP_URL || env.PUBLIC_SITE_URL);
    if (
      pubUrl.hostname === 'localhost' ||
      pubUrl.hostname === '127.0.0.1' ||
      pubUrl.protocol !== 'https:'
    ) {
      throw new Error('Production PUBLIC_SITE_URL / APP_URL must be a real HTTPS domain (not localhost/127.0.0.1)');
    }
  }

  const cloudinaryEnabled =
    (env.NODE_ENV !== 'test' || process.env.CLOUDINARY_TEST_LIVE === 'true') &&
    Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

  if (env.NODE_ENV === 'production' && !cloudinaryEnabled) {
    throw new Error(
      'Production requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET'
    );
  }

  return {
    ...env,
    PUBLIC_SITE_URL: (env.APP_URL || env.PUBLIC_SITE_URL).replace(/\/+$/, ''),
    ALLOWED_ORIGIN: rawOrigins[0] || env.ALLOWED_ORIGIN.replace(/\/+$/, ''),
    ALLOWED_ORIGINS_LIST: rawOrigins,
    CLOUDINARY_ENABLED: cloudinaryEnabled,
    UPLOADS_ROOT: path.resolve(env.UPLOADS_DIR),
  };
}

export const env = loadEnv();
