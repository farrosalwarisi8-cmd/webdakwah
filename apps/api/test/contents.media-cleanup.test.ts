import { ForbiddenException } from '@nestjs/common';
import type { ContentInput } from '@webdakwah/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthProfile } from '../src/modules/auth/auth.types.js';
import { ContentsService } from '../src/modules/contents/contents.service.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

const CONTENT_ID = '33333333-3333-4333-8333-333333333333';
const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OLD_URL = `https://media.example.r2.cloudflarestorage.com/media/${OWNER_ID}/lama.mp3`;
const NEW_URL = `https://media.example.r2.cloudflarestorage.com/media/${OWNER_ID}/baru.mp3`;
const IMG_URL = `https://media.example.r2.cloudflarestorage.com/media/${OWNER_ID}/gambar.png`;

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

  const service = new ContentsService(
    prisma as unknown as PrismaService,
    undefined,
    undefined,
    undefined,
  ) as ContentsService & {
    deleteR2ObjectsIfOwned: (urls: string[], ownerId: string) => Promise<void>;
  };

  // Spy on deleteR2ObjectsIfOwned so tests can assert its arguments
  vi.spyOn(ContentsService.prototype as any, 'deleteR2ObjectsIfOwned').mockResolvedValue(undefined);

  return { prisma, service };
}

describe('ContentsService — pembersihan media R2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menghapus objek R2 lama saat media diganti', async () => {
    const { service } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input(NEW_URL));

    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL], OWNER_ID);
  });

  it('menghapus objek R2 lama saat tautan media dikosongkan', async () => {
    const { service } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input('   '));

    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL], OWNER_ID);
  });

  it('tidak menghapus saat media tetap sama', async () => {
    const { service } = createService(baseRow);

    await service.update(owner, CONTENT_ID, input(OLD_URL));

    expect(service.deleteR2ObjectsIfOwned).not.toHaveBeenCalled();
  });

  it('menghapus objek untuk folder milik penulis konten, bukan pemanggil', async () => {
    const { service } = createService(baseRow);

    await service.update(admin, CONTENT_ID, input(NEW_URL));

    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL], OWNER_ID);
  });

  it('menghapus objek saat konten dihapus', async () => {
    const { service, prisma } = createService(baseRow);

    await service.remove(owner, CONTENT_ID);

    expect(prisma.content.delete).toHaveBeenCalledWith({ where: { id: CONTENT_ID } });
    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL], OWNER_ID);
  });

  it('tidak menghapus objek saat konten terbit tidak boleh dihapus', async () => {
    const { service } = createService({ ...baseRow, status: 'PUBLISHED' });

    await expect(service.remove(admin, CONTENT_ID)).rejects.toBeInstanceOf(ForbiddenException);

    expect(service.deleteR2ObjectsIfOwned).not.toHaveBeenCalled();
  });

  it('menghapus objek R2 dari isi saat konten dihapus', async () => {
    const row = {
      ...baseRow,
      body: '<p>Gambar <img src="' + IMG_URL + '" alt="G"></p>',
    };
    const { service } = createService(row);

    await service.remove(owner, CONTENT_ID);

    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL, IMG_URL], OWNER_ID);
  });

  it('menghapus objek R2 dari isi saat media diganti', async () => {
    const row = {
      ...baseRow,
      body: '<p>Kajian <audio src="https://media.example.r2.cloudflarestorage.com/media/' + OWNER_ID + '/lama.mp3">',
    };
    const { service } = createService(row);

    await service.update(owner, CONTENT_ID, input(NEW_URL));

    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([OLD_URL], OWNER_ID);
  });

  it('purge mengosongkan body dan melepas objek R2 dari isi', async () => {
    const row = {
      ...baseRow,
      body: '<p><img src="' + IMG_URL + '"></p>',
    };
    const { service, prisma } = createService(row);

    await service.purge(owner, CONTENT_ID);

    expect(prisma.content.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { body: '', transcript: null },
      }),
    );
    expect(service.deleteR2ObjectsIfOwned).toHaveBeenCalledWith([IMG_URL], OWNER_ID);
  });
});
