import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailService } from '../src/modules/notifications/email.service.js';

function createService(values: Record<string, string | undefined>) {
  const config = {
    get: vi.fn((key: string) => values[key]),
  };

  return new EmailService(config as unknown as ConfigService);
}

const originalFetch = globalThis.fetch;

describe('EmailService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('melewati pengiriman tanpa error bila RESEND_API_KEY atau EMAIL_FROM kosong', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = createService({ FRONTEND_ORIGINS: 'https://webdakwah.id' });

    await expect(
      service.sendNotification({
        to: 'kontributor@example.com',
        title: 'Konten Anda sudah terbit',
        message: '"Kajian" sudah tayang.',
        href: '/dashboard/konten/abc',
      }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mengirim email lewat Resend dengan tautan dashboard dan isi yang di-escape', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = createService({
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'WebDakwah <notifikasi@webdakwah.id>',
      FRONTEND_ORIGINS: 'https://webdakwah.id, https://www.webdakwah.id',
    });

    await service.sendNotification({
      to: 'kontributor@example.com',
      title: 'Konten Anda perlu diperbaiki',
      message: '"<Kajian>" perlu <diperbaiki>.',
      href: '/dashboard/konten/abc',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Content-Type': 'application/json',
    });

    const body = JSON.parse(String(init.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };

    expect(body.from).toBe('WebDakwah <notifikasi@webdakwah.id>');
    expect(body.to).toEqual(['kontributor@example.com']);
    expect(body.subject).toBe('Konten Anda perlu diperbaiki');
    expect(body.html).toContain('&quot;&lt;Kajian&gt;&quot; perlu &lt;diperbaiki&gt;.');
    expect(body.html).toContain('https://webdakwah.id/dashboard/konten/abc');
    expect(body.html).not.toContain('<Kajian>');
    expect(body.text).toContain('https://webdakwah.id/dashboard/konten/abc');
  });

  it('tidak melempar error saat Resend membalas non-2xx atau jaringan gagal', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 422 }))
      .mockRejectedValueOnce(new Error('network down'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = createService({
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'notifikasi@webdakwah.id',
      FRONTEND_ORIGINS: 'https://webdakwah.id',
    });
    const email = {
      to: 'kontributor@example.com',
      title: 'Konten Anda sudah terbit',
      message: '"Kajian" sudah tayang.',
      href: '/dashboard/konten/abc',
    };

    await expect(service.sendNotification(email)).resolves.toBeUndefined();
    await expect(service.sendNotification(email)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
