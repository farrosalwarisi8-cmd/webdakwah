import { ForbiddenException } from '@nestjs/common';
import type { ContentInput } from '@webdakwah/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthProfile } from '../src/modules/auth/auth.types.js';
import { ContentsService } from '../src/modules/contents/contents.service.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';
import type { StorageService } from '../src/modules/storage/storage.service.js';

const CONTENT_ID = '33333333-3333-4333-8333-333333333333';
const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const PUBLIC_BASE = 'https://proyek.supabase.co/storage/v1/object/public/media';
const OLD_URL = `${PUBLIC_BASE}/media/${OWNER_ID}/lama.mp3`;
const NEW_URL = `${PUBLIC_BASE}/media/${OWNER_ID}/baru.mp3`;
const IMG_URL = `${PUBLIC_BASE}/media/${OWNER_ID}/gambar.png`;

const owner: AuthProfile = {
  id: OWNER_ID,
  email: 'kontributor@example.com',
  fullName: 'Kontributor',
  role: 'CONTRIBUTOR',
  isActive: true,
  accountStatus: 'APPROVED',
};

const admin: AuthProfile = {
  ...owner,
  id: '44444444-4444-4444-8444-444444444444',
  role: 'ADMIN',
};

const baseRow = {
  id: CONTENT_ID,
  authorId: OWNER_ID,
  status: 'DRAFT' as const,
  title: 'Kajian Sabar',
  type: 'AUDIO' as const,
  excerpt: 'Ringkasan',
  body: null,
  mediaUrl: OLD_URL,
};

function input(mediaUrl: string): ContentInput {
  return {
    type: 'AUDIO',
    title: baseRow.title,
    excerpt: 'Ringkasan',
    body: '',
    mediaUrl,
    categoryIds: [],
    tagNames: [],
    speakerId: null,
  };
}

function createService(row: typeof baseRow = baseRow) {
  const prisma = {
    content: {
      findUnique: vi.fn().mockResolvedValue(row),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      update: vi.fn().mockResolvedValue({ id: CONTENT_ID }),
      delete: vi.fn().mockResolvedValue({ id: CONTENT_ID }),
    },
  };
  const storage = {
    isConfigured: true,
    deleteByPublicUrl: vi.fn().mockResolvedValue(true),
  };

  const service = new ContentsService(
    prisma as unknown as PrismaService,
    undefined,
    storage as unknown as StorageService,
    undefined,
  );

  return { prisma, storage, service };
}

describe('ContentsService — pembersihan media Supabase Storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menghapus objek lama saat media diganti', async () => {
    const { service, storage } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input(NEW_URL));

    expect(storage.deleteByPublicUrl).toHaveBeenCalledTimes(1);
    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
  });

  it('menghapus objek lama saat tautan media dikosongkan', async () => {
    const { service, storage } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input('   '));

    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
  });

  it('tidak menghapus saat media tetap sama', async () => {
    const { service, storage } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input(OLD_URL));

    expect(storage.deleteByPublicUrl).not.toHaveBeenCalled();
  });

  it('menghapus objek untuk folder milik penulis konten, bukan pemanggil', async () => {
    const { service, storage } = createService(baseRow);

    await service.update(admin, CONTENT_ID, input(NEW_URL));

    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
  });

  it('menghapus objek saat konten dihapus', async () => {
    const { service, prisma, storage } = createService(baseRow);

    await service.remove(owner, CONTENT_ID);

    expect(prisma.content.delete).toHaveBeenCalledWith({ where: { id: CONTENT_ID } });
    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
  });

  it('tidak menghapus objek saat konten terbit tidak boleh dihapus', async () => {
    const { service, storage } = createService({ ...baseRow, status: 'PUBLISHED' });

    await expect(service.remove(admin, CONTENT_ID)).rejects.toBeInstanceOf(ForbiddenException);

    expect(storage.deleteByPublicUrl).not.toHaveBeenCalled();
  });

  it('menghapus objek media dari isi saat konten dihapus', async () => {
    const row = {
      ...baseRow,
      body: '<p>Gambar <img src="' + IMG_URL + '" alt="G"></p>',
    };
    const { service, storage } = createService(row);

    await service.remove(owner, CONTENT_ID);

    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(IMG_URL, OWNER_ID);
  });

  it('menghapus objek media dari isi saat media diganti', async () => {
    const row = {
      ...baseRow,
      body: '<p>Kajian <audio src="' + OLD_URL + '">',
    };
    const { service, storage } = createService(row);

    await service.update(owner, CONTENT_ID, input(NEW_URL));

    expect(storage.deleteByPublicUrl).toHaveBeenCalledTimes(1);
    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(OLD_URL, OWNER_ID);
  });

  it('purge mengosongkan body dan melepas objek media dari isi', async () => {
    const row = {
      ...baseRow,
      body: '<p><img src="' + IMG_URL + '"></p>',
    };
    const { service, prisma, storage } = createService(row);

    await service.purge(owner, CONTENT_ID);

    expect(prisma.content.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { body: '', transcript: null },
      }),
    );
    expect(storage.deleteByPublicUrl).toHaveBeenCalledWith(IMG_URL, OWNER_ID);
  });
});
