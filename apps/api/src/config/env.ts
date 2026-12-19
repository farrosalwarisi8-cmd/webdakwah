import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Daftar origin frontend yang diizinkan, dipisah koma. */
  FRONTEND_ORIGINS: z.string().default('http://localhost:3000'),
  /** Connection pooler Supabase (port 6543) untuk aplikasi. */
  DATABASE_URL: z.string().min(1).optional(),
  /** Project URL Supabase, dipakai memverifikasi token lewat JWKS. */
  SUPABASE_URL: z.url().optional(),
  /** Hanya untuk proyek Supabase lama yang masih memakai HS256. */
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  /** Opsional: override endpoint JWKS (mis. saat memakai domain kustom). */
  SUPABASE_JWKS_URL: z.url().optional(),
  /**
   * Binding internal ke service `web` di Vercel services. Vercel mengisi nilai
   * ini saat runtime; jangan diatur manual. Dipakai membentuk webhook revalidasi.
   */
  WEB_URL: z.url().optional(),
  /** Override webhook revalidasi (lokal/deployment non-services). */
  FRONTEND_REVALIDATE_URL: z.url().optional(),
  REVALIDATE_SECRET: z.string().min(16).optional(),
  /** Kunci server Supabase; dipakai Storage dan pengelolaan pengguna. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  /** Bucket Supabase Storage untuk unggah media (default `media`). */
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default('media'),
  /** Kunci API Resend untuk email notifikasi (opsional; tanpa ini email dilewati). */
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Pengirim email notifikasi, mis. `WebDakwah <notifikasi@domain>` (opsional). */
  EMAIL_FROM: z.string().min(1).optional(),
  /** Batas anti-banjir (permintaan/menit). Endpoint terautentikasi dihitung per pengguna. */
  THROTTLE_GLOBAL_PER_MIN: z.coerce.number().int().positive().default(600),
  THROTTLE_UPLOAD_PER_MIN: z.coerce.number().int().positive().default(10),
  THROTTLE_SEARCH_PER_MIN: z.coerce.number().int().positive().default(600),
  THROTTLE_SESSION_PER_MIN: z.coerce.number().int().positive().default(60),
  THROTTLE_LIVE_PER_MIN: z.coerce.number().int().positive().default(120),
  /** Kuota presign per pengguna; admin bebas kuota harian dan punya batas jam sendiri. */
  UPLOAD_QUOTA_PER_HOUR: z.coerce.number().int().positive().default(20),
  UPLOAD_QUOTA_PER_DAY: z.coerce.number().int().positive().default(60),
  UPLOAD_QUOTA_ADMIN_PER_HOUR: z.coerce.number().int().positive().default(100),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Variabel opsional yang dikosongkan (mis. `SUPABASE_SERVICE_ROLE_KEY=` dari `.env` atau
 * dashboard hosting) diperlakukan sebagai tidak diisi, bukan sebagai string
 * kosong. Tanpa ini, field seperti URL/min-length menolak nilai kosong dan
 * server gagal start meski fitur tersebut memang belum dipakai.
 */
function withoutEmptyValues(config: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(config).filter(
      ([, value]) => !(typeof value === 'string' && value.trim() === ''),
    ),
  );
}

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(withoutEmptyValues(config));

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');

    throw new Error(`Konfigurasi environment tidak valid:\n${details}`);
  }

  return parsed.data;
}

/** Origin frontend dalam bentuk array, siap dipakai CORS. */
export function parseOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
