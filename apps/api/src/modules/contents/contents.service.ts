import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  can,
  canWriteContent,
  contentInputSchema,
  contentRejectSchema,
  extractR2Urls,
  isR2PublicUrl,
  type ContentInput,
  type ContentListQuery,
  type ContentStatus,
  type ManagedContentQuery,
  type PaginationQuery,
  type Permission,
} from '@webdakwah/shared';
import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';

import { sanitizeContentBody, sanitizeContentBodyForRead } from '../../common/content-html.js';
import type { AuthProfile } from '../auth/auth.types.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RevalidationService } from '../revalidation/revalidation.service.js';
import { StorageService } from '../storage/storage.service.js';
import { TaxonomyService } from '../taxonomy/taxonomy.service.js';

const CONTENT_SUMMARY_SELECT = {
  id: true,
  type: true,
  status: true,
  title: true,
  slug: true,
  excerpt: true,
  mediaUrl: true,
  reviewNote: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, email: true, fullName: true } },
  categories: { select: { category: { select: { id: true, name: true, slug: true } } } },
  tags: { select: { tag: { select: { id: true, name: true, slug: true } } } },
  speaker: { select: { id: true, name: true, slug: true } },
};

const CONTENT_DETAIL_SELECT = {
  ...CONTENT_SUMMARY_SELECT,
  body: true,
  transcript: true,
  links: {
    select: { id: true, title: true, url: true, order: true },
    orderBy: { order: 'asc' as const },
  },
};

/** Status yang masih boleh disunting penulis. */
const AUTHOR_EDITABLE: readonly ContentStatus[] = ['DRAFT', 'REJECTED'];

/** Status yang bisa diajukan untuk review. */
const SUBMITTABLE: readonly ContentStatus[] = ['DRAFT', 'REJECTED'];

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

function slugify(value: string): string {
  const base = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return base || 'konten';
}

@Injectable()
export class ContentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly revalidation?: RevalidationService,
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly taxonomy?: TaxonomyService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async listMine(profile: AuthProfile, query: ContentListQuery) {
    const where = {
      authorId: profile.id,
      ...(query.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.content.findMany({
        where,
        select: CONTENT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.content.count({ where }),
    ]);

    return {
      items: items.map((item) => this.mapContent(item)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    };
  }

  /** Antrean moderasi: hanya admin, urut dari yang paling lama menunggu. */
  async listReviewQueue(profile: AuthProfile, query: PaginationQuery) {
    this.assertModerator(profile);

    const where = { status: 'PENDING_REVIEW' as const };

    const [items, total] = await Promise.all([
      this.prisma.content.findMany({
        where,
        select: CONTENT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'asc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.content.count({ where }),
    ]);

    return {
      items: items.map((item) => this.mapContent(item)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    };
  }

  /** Daftar terbitan untuk admin, termasuk yang sudah diarsipkan. */
  async listManaged(profile: AuthProfile, query: ManagedContentQuery) {
    this.assertModerator(profile);

    const where = { status: query.status };

    const [items, total] = await Promise.all([
      this.prisma.content.findMany({
        where,
        select: CONTENT_SUMMARY_SELECT,
        orderBy: { publishedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.content.count({ where }),
    ]);

    return {
      items: items.map((item) => this.mapContent(item)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    };
  }

  /** PUBLISHED -> ARCHIVED; konten hilang dari semua halaman publik. */
  async archive(profile: AuthProfile, id: string) {
    this.assertModerator(profile);

    const row = await this.findRow(id);

    if (row.status !== 'PUBLISHED') {
      throw new BadRequestException('Hanya konten yang sudah terbit yang bisa diarsipkan.');
    }

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'ARCHIVED' },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.revalidation?.trigger();

    return this.mapContent(updated);
  }

  /** ARCHIVED -> PUBLISHED; tanggal terbit pertama dipertahankan. */
  async unarchive(profile: AuthProfile, id: string) {
    this.assertModerator(profile);

    const row = await this.findRow(id);

    if (row.status !== 'ARCHIVED') {
      throw new BadRequestException('Hanya konten yang diarsipkan yang bisa dipulihkan.');
    }

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'PUBLISHED' },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.revalidation?.trigger();

    return this.mapContent(updated);
  }

  async publish(profile: AuthProfile, id: string) {
    this.assertModerator(profile);
    await this.findPendingRow(id);

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'PUBLISHED', publishedAt: new Date(), reviewNote: null },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.notifications?.notifyPublished(profile, updated);
    await this.revalidation?.trigger();

    return this.mapContent(updated);
  }

  async reject(profile: AuthProfile, id: string, reviewNote: string) {
    this.assertModerator(profile);

    const parsed = contentRejectSchema.safeParse({ reviewNote });

    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((issue) => issue.message));
    }

    await this.findPendingRow(id);

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'REJECTED', reviewNote: parsed.data.reviewNote },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.notifications?.notifyRejected(profile, updated);

    return this.mapContent(updated);
  }

  async getById(profile: AuthProfile, id: string) {
    const content = await this.prisma.content.findFirst({
      where: {
        id,
        ...(profile.role === 'ADMIN' ? {} : { authorId: profile.id }),
      },
      select: CONTENT_DETAIL_SELECT,
    });

    if (!content) {
      throw new NotFoundException('Konten tidak ditemukan.');
    }

    return this.mapContent(content);
  }

  async create(profile: AuthProfile, input: ContentInput) {
    this.assertPermission(profile.role, 'content:create');
    this.assertCanWrite(profile);

    await this.taxonomy?.ensureCategories(input.categoryIds);
    await this.taxonomy?.ensureSpeaker(input.speakerId ?? null);
    const tags = (await this.taxonomy?.upsertTags(input.tagNames)) ?? [];

    const created = await this.prisma.content.create({
      data: {
        authorId: profile.id,
        type: input.type,
        status: 'DRAFT',
        title: input.title,
        slug: await this.buildSlug(input.title),
        excerpt: emptyToNull(input.excerpt),
        body: sanitizeContentBody(input.body),
        transcript: input.type === 'AUDIO' ? emptyToNull(input.transcript) : null,
        mediaUrl: emptyToNull(input.mediaUrl),
        speakerId: input.speakerId ?? null,
        categories: {
          create: input.categoryIds.map((categoryId) => ({ categoryId })),
        },
        tags: {
          create: tags.map((tag) => ({ tagId: tag.id })),
        },
        links: {
          create: (input.links ?? []).map((link, index) => ({
            title: link.title,
            url: link.url,
            order: link.order ?? index,
          })),
        },
      },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.taxonomy?.cleanupOrphanTags();

    return this.mapContent(created);
  }

  async update(profile: AuthProfile, id: string, input: ContentInput) {
    const row = await this.findOwnedRow(id, profile);
    this.assertEditable(profile, row);

    await this.taxonomy?.ensureCategories(input.categoryIds);
    await this.taxonomy?.ensureSpeaker(input.speakerId ?? null);
    const tags = (await this.taxonomy?.upsertTags(input.tagNames)) ?? [];

    const mediaUrl = emptyToNull(input.mediaUrl);
    const data = {
      type: input.type,
      title: input.title,
      excerpt: emptyToNull(input.excerpt),
      body: sanitizeContentBody(input.body),
      transcript: input.type === 'AUDIO' ? emptyToNull(input.transcript) : null,
      mediaUrl,
      speakerId: input.speakerId ?? null,
      categories: {
        deleteMany: {},
        create: input.categoryIds.map((categoryId) => ({ categoryId })),
      },
      tags: {
        deleteMany: {},
        create: tags.map((tag) => ({ tagId: tag.id })),
      },
      links: {
        deleteMany: {},
        create: (input.links ?? []).map((link, index) => ({
          title: link.title,
          url: link.url,
          order: link.order ?? index,
        })),
      },
      ...(input.title === row.title ? {} : { slug: await this.buildSlug(input.title) }),
    };

    const updated = await this.prisma.content.update({
      where: { id },
      data,
      select: CONTENT_DETAIL_SELECT,
    });

    // Bandingkan URL R2 dari mediaUrl dan isi lama vs baru. Hanya URL R2 milik
    // bucket ini dan berada di folder  yang akan dihapus.
    // Penghapusan selalu best-effort: kegagalan storage tidak menggagalkan aksi utama.
    const r2UrlsForDeleted = new Set<string>();

    // URL R2 dari mediaUrl lama
    if (row.mediaUrl && isR2PublicUrl(row.mediaUrl)) {
      r2UrlsForDeleted.add(row.mediaUrl);
    }

    // URL R2 dari isi lama
    for (const url of extractR2Urls(String(row.body ?? ''))) {
      if (isR2PublicUrl(url)) {
        r2UrlsForDeleted.add(url);
      }
    }

    // URL R2 dari mediaUrl baru
    if (mediaUrl && isR2PublicUrl(mediaUrl)) {
      r2UrlsForDeleted.add(mediaUrl);
    }

    // URL R2 dari isi baru
    for (const url of extractR2Urls(String(sanitizeContentBody(input.body)))) {
      if (isR2PublicUrl(url)) {
        r2UrlsForDeleted.add(url);
      }
    }

    // Hapus URL R2 yang terlepas (ada di lama tapi tidak di baru)
    const oldUrls = new Set<string>();
    if (row.mediaUrl && isR2PublicUrl(row.mediaUrl)) {
      oldUrls.add(row.mediaUrl);
    }
    for (const url of extractR2Urls(String(row.body ?? ''))) {
      if (isR2PublicUrl(url)) {
        oldUrls.add(url);
      }
    }

    for (const url of extractR2Urls(String(sanitizeContentBody(input.body)))) {
      if (isR2PublicUrl(url)) {
        oldUrls.delete(url);
      }
    }

    if (mediaUrl && isR2PublicUrl(mediaUrl)) {
      oldUrls.delete(mediaUrl);
    }

    const orphanedUrls = Array.from(oldUrls);
    if (orphanedUrls.length > 0) {
      await this.deleteR2ObjectsIfOwned(orphanedUrls, row.authorId);
    }

    await this.taxonomy?.cleanupOrphanTags();

    return this.mapContent(updated);
  }

  /** DRAFT/REJECTED -> PENDING_REVIEW; isian wajib diperiksa ulang di sini. */
  async submit(profile: AuthProfile, id: string) {
    this.assertPermission(profile.role, 'content:create');
    this.assertCanWrite(profile);

    const row = await this.findOwnedRow(id, profile);

    if (row.categories.length === 0) {
      throw new BadRequestException('Minimal satu kategori wajib dipilih sebelum diajukan.');
    }

    if (!SUBMITTABLE.includes(row.status)) {
      throw new BadRequestException(
        'Hanya draft atau konten yang ditolak yang bisa diajukan untuk review.',
      );
    }

    const parsed = contentInputSchema.safeParse({
      type: row.type,
      title: row.title,
      excerpt: row.excerpt ?? '',
      body: row.body ?? '',
      transcript: row.transcript ?? '',
      mediaUrl: row.mediaUrl ?? '',
    });

    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((issue) => issue.message));
    }

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'PENDING_REVIEW', reviewNote: null },
      select: CONTENT_DETAIL_SELECT,
    });

    await this.notifications?.notifySubmitted(profile, updated);

    return this.mapContent(updated);
  }

  /** PENDING_REVIEW -> DRAFT agar penulis bisa memperbaiki kirimannya. */
  async withdraw(profile: AuthProfile, id: string) {
    const row = await this.findOwnedRow(id, profile);

    if (row.status !== 'PENDING_REVIEW') {
      throw new BadRequestException('Hanya konten yang sedang ditinjau yang bisa ditarik kembali.');
    }

    const updated = await this.prisma.content.update({
      where: { id },
      data: { status: 'DRAFT' },
      select: CONTENT_DETAIL_SELECT,
    });

    return this.mapContent(updated);
  }

  async remove(profile: AuthProfile, id: string) {
    const row = await this.findOwnedRow(id, profile);

    if (profile.role === 'ADMIN') {
      if (row.status === 'PUBLISHED' || row.status === 'ARCHIVED') {
        throw new ForbiddenException(
          'Konten yang sudah terbit atau diarsipkan tidak bisa dihapus.',
        );
      }
    } else {
      if (!can(profile.role, 'content:update-own') || !AUTHOR_EDITABLE.includes(row.status)) {
        throw new ForbiddenException('Hanya draft atau konten yang ditolak yang bisa dihapus.');
      }
    }

    await this.prisma.content.delete({ where: { id } });

    // Hapus URL R2 yang terkait (mediaUrl + URL dalam isi body).
    // Hanya URL milik bucket ini dan berada di folder media/<pemilik-konten>/ yang
    // akan dihapus. Penghapusan selalu best-effort.
    const r2UrlsForDeleted = new Set<string>();
    if (row.mediaUrl && isR2PublicUrl(row.mediaUrl)) {
      r2UrlsForDeleted.add(row.mediaUrl);
    }
    for (const url of extractR2Urls(String(row.body ?? ''))) {
      if (isR2PublicUrl(url)) {
        r2UrlsForDeleted.add(url);
      }
    }
    if (r2UrlsForDeleted.size > 0) {
      await this.deleteR2ObjectsIfOwned(Array.from(r2UrlsForDeleted), row.authorId);
    }

    await this.taxonomy?.cleanupOrphanTags();

    return { ok: true };
  }

  /** Hapus seluruh isi HTML konten dan lepaskan objek R2 yang terkait.
   *
   * Body (dan transcript) dikosongkan, serta URL R2 di dalam isi
   * (baik yang ada di  maupun yang bersembunyi di HTML) dibersihkan.
   * Penghapusan objek R2 selalu best-effort: kegagalan storage tidak
   * menggagalkan aksi utama.
   */
  async purge(profile: AuthProfile, id: string) {
    const row = await this.findOwnedRow(id, profile);
    this.assertEditable(profile, row);

    await this.prisma.content.update({
      where: { id },
      data: {
        body: '',
        transcript: null,
      },
    });

    const r2UrlsForDeleted = new Set<string>();
    for (const url of extractR2Urls(String(row.body ?? ''))) {
      if (isR2PublicUrl(url)) {
        r2UrlsForDeleted.add(url);
      }
    }

    await this.deleteR2ObjectsIfOwned(Array.from(r2UrlsForDeleted), row.authorId);
  }

  /** Hapus objek R2 terkait, hanya untuk URL milik bucket ini dan berada di . Penghapusan selalu best-effort. */
  private async deleteR2ObjectsIfOwned(publicUrls: string[], ownerId: string): Promise<void> {
    if (!this.storage?.isConfigured || publicUrls.length === 0) {
      return;
    }

    const client = this.storage.getClient;
    const bucket = this.storage.bucketName;
    const prefix = 'media/' + ownerId + '/';

    for (const url of publicUrls) {
      const parsed = new URL(url);
      const key = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean).join('/');
      // Hanya hapus jika key dimulai dengan prefix 'media/<ownerId>/'
      if (!key.startsWith(prefix)) {
        continue;
      }

      try {
        await client.send(new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }));
      } catch (err) {
        // Log error, lanjutkan ke URL berikutnya.
        // Gagal hapus satu objek tidak menggagalkan aksi utama.
        console.error('Gagal menghapus objek R2:', url, err);
      }
    }
  }

  private mapContent<T>(row: T): T {
    if (!row || Array.isArray(row)) {
      return row;
    }

    const record = row as Record<string, unknown>;
    const categories = Array.isArray(record.categories)
      ? record.categories.map((item) =>
          item && typeof item === 'object' && 'category' in item
            ? (item as { category: unknown }).category
            : item,
        )
      : record.categories;
    const tags = Array.isArray(record.tags)
      ? record.tags.map((item) =>
          item && typeof item === 'object' && 'tag' in item ? (item as { tag: unknown }).tag : item,
        )
      : record.tags;
    const links = Array.isArray(record.links) ? record.links : [];
    const mapped: Record<string, unknown> = { ...record, categories, tags, links };

    if (typeof record.body === 'string') {
      mapped.body = sanitizeContentBodyForRead(record.body);
    }

    return mapped as T;
  }

  private assertPermission(role: AuthProfile['role'], permission: Permission): void {
    if (!can(role, permission)) {
      throw new ForbiddenException('Anda tidak memiliki izin untuk tindakan ini.');
    }
  }

  /**
   * Akun pendaftaran mandiri yang belum disetujui tetap bisa login dan membaca
   * dashboard, tetapi tidak boleh membuat atau mengajukan konten.
   */
  private assertCanWrite(profile: AuthProfile): void {
    if (!canWriteContent(profile.accountStatus)) {
      throw new ForbiddenException(
        profile.accountStatus === 'REJECTED'
          ? 'Pendaftaran akun Anda ditolak admin, jadi konten belum bisa dibuat.'
          : 'Akun Anda masih menunggu persetujuan admin, jadi konten belum bisa dibuat.',
      );
    }
  }

  /** Moderasi memakai izin terbit, bukan hanya role yang dikirim klien. */
  private assertModerator(profile: AuthProfile): void {
    this.assertPermission(profile.role, 'content:publish');
  }

  private async findRow(id: string) {
    const row = await this.prisma.content.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!row) {
      throw new NotFoundException('Konten tidak ditemukan.');
    }

    return row;
  }

  private async findPendingRow(id: string) {
    const row = await this.findRow(id);

    if (row.status !== 'PENDING_REVIEW') {
      throw new BadRequestException(
        'Hanya konten yang menunggu review yang bisa diterbitkan atau ditolak.',
      );
    }

    return row;
  }

  /**
   * Menyembunyikan keberadaan konten milik orang lain: penulis lain mendapat
   * 404, bukan 403, supaya tidak bisa menebak id.
   */
  private async findOwnedRow(id: string, profile: AuthProfile) {
    const row = await this.prisma.content.findUnique({
      where: { id },
      select: {
        id: true,
        authorId: true,
        status: true,
        title: true,
        type: true,
        excerpt: true,
        body: true,
        transcript: true,
        mediaUrl: true,
        categories: { select: { categoryId: true } },
        tags: { select: { tagId: true } },
        speaker: { select: { id: true } },
      },
    });

    if (!row || (profile.role !== 'ADMIN' && row.authorId !== profile.id)) {
      throw new NotFoundException('Konten tidak ditemukan.');
    }

    return row;
  }

  private assertEditable(profile: AuthProfile, row: { status: ContentStatus }): void {
    if (profile.role === 'ADMIN') {
      if (row.status === 'PUBLISHED' || row.status === 'ARCHIVED') {
        throw new ForbiddenException(
          'Konten yang sudah terbit atau diarsipkan tidak bisa disunting.',
        );
      }

      return;
    }

    if (!AUTHOR_EDITABLE.includes(row.status)) {
      throw new ForbiddenException(
        'Konten yang sedang ditinjau tidak bisa disunting. Tarik kembali dahulu.',
      );
    }
  }

  private async buildSlug(title: string): Promise<string> {
    const base = slugify(title);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `${base}-${randomUUID().slice(0, 6)}`;
      const exists = await this.prisma.content.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });

      if (!exists) {
        return candidate;
      }
    }

    return `${base}-${randomUUID()}`;
  }
}
