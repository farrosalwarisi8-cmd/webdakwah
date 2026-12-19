import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface NotificationEmail {
  to: string;
  title: string;
  message: string;
  href: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Email notifikasi lewat Resend (REST API, tanpa SDK). Best-effort seperti
 * notifikasi dalam aplikasi: bila `RESEND_API_KEY` atau `EMAIL_FROM` belum
 * diisi, pengiriman dilewati tanpa error. Kegagalan jaringan/HTTP hanya dicatat.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly config: ConfigService) {}

  private get apiKey(): string | undefined {
    return this.config.get<string>('RESEND_API_KEY')?.trim() || undefined;
  }

  private get from(): string | undefined {
    return this.config.get<string>('EMAIL_FROM')?.trim() || undefined;
  }

  /** Origin web publik untuk tautan di email; memakai origin pertama FRONTEND_ORIGINS. */
  private siteUrl(): string | undefined {
    const origins = this.config.get<string>('FRONTEND_ORIGINS') ?? '';

    for (const candidate of origins.split(',')) {
      const trimmed = candidate.trim();

      if (!trimmed) continue;

      try {
        return new URL(trimmed).origin;
      } catch {
        // Lewati nilai yang bukan URL.
      }
    }

    return undefined;
  }

  async sendNotification(email: NotificationEmail): Promise<void> {
    const apiKey = this.apiKey;
    const from = this.from;

    if (!apiKey || !from) {
      return;
    }

    const to = email.to.trim();

    if (!to) {
      return;
    }

    const base = this.siteUrl();
    const link = base
      ? `${base}${email.href.startsWith('/') ? email.href : `/${email.href}`}`
      : undefined;
    const subject = email.title;
    const text = link
      ? `${email.message}\n\nBuka dashboard: ${link}\n\nEmail ini dikirim otomatis oleh WebDakwah.`
      : `${email.message}\n\nEmail ini dikirim otomatis oleh WebDakwah.`;
    const action = link
      ? `<p style="margin:24px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;border-radius:9999px;background:#173b32;color:#ffffff;padding:12px 24px;font-size:14px;font-weight:600;text-decoration:none">Buka dashboard</a></p>`
      : '';
    const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#fff9f2;font-family:Arial,Helvetica,sans-serif;color:#26332f">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7ece8;border-radius:16px">
      <tr>
        <td style="padding:24px 28px">
          <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#2c6352">WebDakwah</p>
          <h1 style="margin:0 0 12px;font-size:18px;line-height:1.35;color:#173b32">${escapeHtml(email.title)}</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;color:#3d4b46">${escapeHtml(email.message)}</p>
          ${action}
          <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#6f7d77">Email ini dikirim otomatis oleh WebDakwah. Jangan membalas email ini.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        this.logger.warn(`Email notifikasi gagal: HTTP ${response.status}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Tidak bisa mengirim email notifikasi: ${message}`);
    }
  }
}
