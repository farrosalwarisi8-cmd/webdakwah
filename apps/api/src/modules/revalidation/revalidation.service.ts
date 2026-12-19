import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Memberi tahu web bahwa konten publik berubah, supaya cache 60 detik tidak
 * membuat konten terbit/arsip tertinggal. Kegagalan webhook tidak boleh
 * menggagalkan aksi admin — cache akan kedaluwarsa sendiri.
 */
@Injectable()
export class RevalidationService {
  private readonly logger = new Logger(RevalidationService.name);

  constructor(private readonly config: ConfigService) {}

  /**
   * `FRONTEND_REVALIDATE_URL` dipakai bila diisi (lokal/deployment non-services).
   * Di Vercel services, binding ke service `web` menyuntikkan `WEB_URL`, lalu
   * route handler `/api/revalidate` disusun dari URL internal itu.
   */
  private resolveUrl(): string | undefined {
    const explicitUrl = this.config.get<string>('FRONTEND_REVALIDATE_URL');

    if (explicitUrl) {
      return explicitUrl;
    }

    const webUrl = this.config.get<string>('WEB_URL');

    if (!webUrl) {
      return undefined;
    }

    try {
      return new URL('/api/revalidate', webUrl).toString();
    } catch {
      this.logger.warn('WEB_URL dari binding bukan URL yang valid; revalidasi dilewati.');
      return undefined;
    }
  }

  async trigger(): Promise<void> {
    const url = this.resolveUrl();
    const secret = this.config.get<string>('REVALIDATE_SECRET');

    if (!url || !secret) {
      return;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'x-revalidate-secret': secret },
        signal: AbortSignal.timeout(3000),
      });

      if (!response.ok) {
        this.logger.warn(`Revalidasi web gagal: HTTP ${response.status}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Tidak bisa memicu revalidasi web: ${message}`);
    }
  }
}
