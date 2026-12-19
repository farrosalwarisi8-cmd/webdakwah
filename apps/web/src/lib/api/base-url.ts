/**
 * Base URL untuk panggilan API dari server Next.js (Server Component, Server
 * Action, dan route handler).
 *
 * Di Vercel services, service `web` mendeklarasikan binding ke `api` sehingga
 * Vercel menyuntikkan `API_URL` saat runtime di fungsi. Binding tidak tersedia
 * saat build, jadi `NEXT_PUBLIC_API_URL` tetap dipakai sebagai cadangan untuk
 * pengembangan lokal, build, dan deployment non-services.
 *
 * Kode browser tidak memakai modul ini: ia memanggil path relatif `/api/...`
 * yang diteruskan rewrite publik ke service `api`.
 */
const FALLBACK_API_URL = 'http://localhost:3001';

export function getServerApiBaseUrl(): string {
  const baseUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? FALLBACK_API_URL;

  return baseUrl.replace(/\/+$/, '');
}

/** URL API lengkap dari path bisnis, mis. `/public/contents` → `<base>/api/public/contents`. */
export function serverApiUrl(path: string): string {
  return `${getServerApiBaseUrl()}/api${path}`;
}
