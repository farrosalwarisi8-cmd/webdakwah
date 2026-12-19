'use client';

import { Download } from 'lucide-react';

/**
 * Tombol unduh PDF artikel. Memakai dialog cetak peramban agar pengguna bisa
 * memilih "Simpan sebagai PDF"; tidak ada pustaka atau layanan tambahan, dan
 * teks Arab serta gambar tetap tercetak dengan benar.
 */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      aria-label="Unduh artikel sebagai PDF"
      title="Unduh artikel sebagai PDF (pilih Simpan sebagai PDF di dialog cetak)"
      className="btn-press inline-flex min-h-11 items-center gap-2 rounded-full border border-ink-200 bg-white px-4 py-2 text-sm font-medium text-ink-700 transition hover:border-brand-300 hover:text-brand-700"
    >
      <Download aria-hidden className="size-4" />
      <span>Unduh PDF</span>
    </button>
  );
}
