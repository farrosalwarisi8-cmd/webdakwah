const WORDS_PER_MINUTE = 200;

/** Buang tag HTML dan entitas agar hitungan kata hanya dari teks yang dibaca. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Perkiraan waktu baca artikel dalam menit, dibulatkan ke atas minimal 1.
 * Mengembalikan `null` bila isi kosong atau tidak bisa dihitung.
 */
export function estimateReadingMinutes(html: string | null | undefined): number | null {
  if (!html) {
    return null;
  }

  const text = plainText(html);

  if (!text) {
    return null;
  }

  const words = text.split(' ').length;

  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
