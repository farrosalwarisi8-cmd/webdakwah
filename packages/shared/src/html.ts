import { CONTENT_HTML_TAGS } from './constants/content.js';

/** Mencocokkan tag pembuka/penutup sederhana, bukan tanda `<` di teks biasa. */
const HTML_TAG_PATTERN = /<\/?([a-z][a-z0-9]*)(?:\s[^<>]*)?\/?>/gi;
const OPENING_TAG_PATTERN = /<([a-z][a-z0-9]*)\b[^>]*>/gi;

const ALLOWED_TAGS = new Set<string>(CONTENT_HTML_TAGS);

/**
 * True bila teks memuat markup seperti `<p>` atau `</strong>`. Perbandingan
 * biasa seperti `5 < 10` atau `a < b` tidak dianggap HTML.
 */
export function hasHtmlMarkup(value: string): boolean {
  return /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?\/?>/i.test(value);
}

/**
 * True bila teks memuat tag yang memang diizinkan untuk isi konten. Dipakai
 * saat merender: markup asing (misalnya `<script>`) tetap di-escape, bukan
 * dirender mentah.
 */
export function looksLikeContentHtml(value: string): boolean {
  for (const match of value.matchAll(HTML_TAG_PATTERN)) {
    const tag = match[1]?.toLowerCase();

    if (tag && ALLOWED_TAGS.has(tag)) {
      return true;
    }
  }

  return false;
}

/** Menghitung elemen pembuka, termasuk tag berbahaya, untuk batas node. */
export function countContentHtmlElements(value: string): number {
  return value.match(OPENING_TAG_PATTERN)?.length ?? 0;
}

/**
 * Merender isi konten untuk `dangerouslySetInnerHTML`: HTML yang sudah
 * disanitasi dipakai apa adanya, sedangkan teks polos lama di-escape dan
 * baris baru diubah menjadi `<br>`.
 */
export function renderContentBody(body: string): string {
  if (!body) return '';

  if (looksLikeContentHtml(body)) {
    return body;
  }

  return body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>');
}

/**
 * Ekstraks semua URL R2 (untuk gambar, audio, video, dan objek tanpa `mediaUrl` lengkap)
 * dari konten HTML mentah.
 */
export function extractR2Urls(html: string): string[] {
  if (typeof html !== 'string') return [];

  const found = new Set<string>();

  for (const match of html.matchAll(HTML_TAG_PATTERN)) {
    const tag = match[1]?.toLowerCase();

    if (
      tag !== 'img' &&
      tag !== 'audio' &&
      tag !== 'video' &&
      tag !== 'source' &&
      tag !== 'track'
    ) {
      continue;
    }

    const attribs: Record<string, string | undefined> = {};
    let rest = match[0];

    // Ambil seluruh tag pembuka/penutup, lalu cari atribut `src` dan `srcset`.
    for (const attr of rest.matchAll(
      /([a-zA-Z][a-zA-Z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    )) {
      const name = attr[1]?.toLowerCase() ?? '';
      const value = attr[2] ?? attr[3] ?? attr[4];

      if (typeof value === 'string') {
        attribs[name] = value.replace(/^['"]|['"]$/g, '');
      }
    }

    const src = attribs.src;
    const srcset = attribs.srcset;

    if (typeof src === 'string' && src.trim()) {
      if (isR2PublicUrl(src.trim())) {
        found.add(src.trim());
      }
    }

    // srcset biasanya berupa pasangan `url descriptor` seperti
    // `https://media.contoh.test/a.png 1x, https://media.contoh.test/b.png 2x`.
    if (typeof srcset === 'string' && srcset.trim()) {
      for (const candidate of srcset.split(',')) {
        const urlCandidate = candidate.trim().split(/\s+/)[0];
        if (urlCandidate && isR2PublicUrl(urlCandidate)) {
          found.add(urlCandidate);
        }
      }
    }
  }

  return Array.from(found);
}

/**
 * True bila URL mengarah ke objek media R2/Cloudflare (host resmi, R2 dev).
 *
 * URL eksternal (YouTube, Spotify, dst.) tidak dipetakan ke R2 sehingga tidak
 * pernah dihapus oleh alur pembersihan ini. Susun daftar host ini saat
 * mengonfigurasi bucket media pada proyek, jangan sesuaikan aturan ini.
 */
export function isR2PublicUrl(value: string): boolean {
  if (typeof value !== 'string') return false;

  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith('http://') && !trimmed.startsWith('https://'))) {
    return false;
  }

  let hostname: string;
  try {
    hostname = new URL(trimmed).hostname.toLowerCase();
  } catch {
    return false;
  }

  if (hostname.endsWith('.r2.cloudflarestorage.com')) {
    return true;
  }

  if (hostname.endsWith('.r2.dev')) {
    return true;
  }

  return false;
}
