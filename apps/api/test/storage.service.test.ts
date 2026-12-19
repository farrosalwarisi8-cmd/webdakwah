import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

import { createClient } from '@supabase/supabase-js';

import { StorageService } from '../src/modules/storage/storage.service.js';

const PROFILE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const SUPABASE_URL = 'https://proyek.supabase.co';

const CONFIGURED = {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: 'kunci-server',
  SUPABASE_STORAGE_BUCKET: 'webdakwah-media',
};

const PUBLIC_BASE = `${SUPABASE_URL}/storage/v1/object/public/webdakwah-media`;

function createService(values: Record<string, string | undefined>) {
  const config = {
    get: vi.fn((key: string) => values[key]),
  };

  return new StorageService(config as unknown as ConfigService);
}

function storageMock() {
  const api = {
    createSignedUploadUrl: vi.fn(),
    remove: vi.fn(),
  };

  vi.mocked(createClient).mockReturnValue({
    storage: { from: vi.fn(() => api) },
  } as unknown as ReturnType<typeof createClient>);

  return api;
}

describe('StorageService — presign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menolak presign saat konfigurasi Supabase Storage belum lengkap', async () => {
    const service = createService({ SUPABASE_URL });

    await expect(
      service.createPresignedPut(PROFILE_ID, { contentType: 'audio/mpeg', size: 1024 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('membuat URL unggah dengan kunci pada folder pengguna', async () => {
    const api = storageMock();
    api.createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://proyek.supabase.co/storage/v1/object/upload/sign/x?token=t' },
      error: null,
    });
    const service = createService(CONFIGURED);

    const result = await service.createPresignedPut(PROFILE_ID, {
      contentType: 'audio/mpeg',
      size: 2048,
    });

    expect(result.publicUrl).toMatch(
      new RegExp(`^${PUBLIC_BASE}/media/${PROFILE_ID}/[0-9a-f-]+\\.mp3$`),
    );
    expect(result).toMatchObject({
      uploadUrl: 'https://proyek.supabase.co/storage/v1/object/upload/sign/x?token=t',
      expiresIn: 7200,
    });
    expect(api.createSignedUploadUrl).toHaveBeenCalledWith(result.key);
    expect(result.key).toMatch(new RegExp(`^media/${PROFILE_ID}/[0-9a-f-]+\\.mp3$`));
  });

  it('memakai bucket default media bila SUPABASE_STORAGE_BUCKET kosong', async () => {
    const api = storageMock();
    api.createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://proyek.supabase.co/storage/v1/object/upload/sign/x?token=t' },
      error: null,
    });
    const service = createService({
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: 'kunci-server',
    });

    const result = await service.createPresignedPut(PROFILE_ID, {
      contentType: 'image/webp',
      size: 1024,
    });

    expect(
      result.publicUrl.startsWith(`${SUPABASE_URL}/storage/v1/object/public/media/media/`),
    ).toBe(true);
    expect(result.key.endsWith('.webp')).toBe(true);
  });

  it('memakai ekstensi video yang sesuai', async () => {
    const api = storageMock();
    api.createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://proyek.supabase.co/storage/v1/object/upload/sign/x?token=t' },
      error: null,
    });
    const service = createService(CONFIGURED);

    const result = await service.createPresignedPut(PROFILE_ID, {
      contentType: 'video/webm',
      size: 1024,
    });

    expect(result.key.endsWith('.webm')).toBe(true);
  });

  it('gagal jelas bila Supabase Storage mengembalikan error', async () => {
    const api = storageMock();
    api.createSignedUploadUrl.mockResolvedValue({
      data: null,
      error: { message: 'Bucket not found' },
    });
    const service = createService(CONFIGURED);

    await expect(
      service.createPresignedPut(PROFILE_ID, { contentType: 'image/png', size: 1024 }),
    ).rejects.toThrow('Bucket not found');
  });
});

describe('StorageService — hapus objek', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menghapus objek yang berada di folder pemilik konten', async () => {
    const api = storageMock();
    api.remove.mockResolvedValue({ data: [], error: null });
    const service = createService(CONFIGURED);

    const deleted = await service.deleteByPublicUrl(
      `${PUBLIC_BASE}/media/${PROFILE_ID}/video.mp4`,
      PROFILE_ID,
    );

    expect(deleted).toBe(true);
    expect(api.remove).toHaveBeenCalledWith([`media/${PROFILE_ID}/video.mp4`]);
  });

  it('mengabaikan URL eksternal, bucket lain, dan folder pengguna lain', async () => {
    const api = storageMock();
    const service = createService(CONFIGURED);

    await expect(
      service.deleteByPublicUrl('https://cdn.lain.test/media/x/video.mp4', PROFILE_ID),
    ).resolves.toBe(false);
    await expect(
      service.deleteByPublicUrl(
        `${SUPABASE_URL}/storage/v1/object/public/bucket-lain/media/${PROFILE_ID}/video.mp4`,
        PROFILE_ID,
      ),
    ).resolves.toBe(false);
    await expect(
      service.deleteByPublicUrl(`${PUBLIC_BASE}/media/${OTHER_ID}/video.mp4`, PROFILE_ID),
    ).resolves.toBe(false);
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('tidak menggagalkan aksi saat storage error', async () => {
    const api = storageMock();
    api.remove.mockResolvedValue({ data: null, error: { message: 'jaringan putus' } });
    const service = createService(CONFIGURED);

    await expect(
      service.deleteByPublicUrl(`${PUBLIC_BASE}/media/${PROFILE_ID}/video.mp4`, PROFILE_ID),
    ).resolves.toBe(false);
  });

  it('tidak menghapus apa pun bila storage belum dikonfigurasi', async () => {
    const service = createService({});

    await expect(
      service.deleteByPublicUrl(`${PUBLIC_BASE}/media/${PROFILE_ID}/video.mp4`, PROFILE_ID),
    ).resolves.toBe(false);
  });
});
