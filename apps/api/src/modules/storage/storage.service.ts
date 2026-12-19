import { randomUUID } from 'node:crypto';

import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { registerVideoAllowedHost } from '@webdakwah/shared';
import type { UploadMimeType, UploadRequest } from '@webdakwah/shared';

/** Signed upload URL Supabase berlaku 2 jam. */
const SIGNED_UPLOAD_EXPIRES_SEC = 7200;
const DEFAULT_BUCKET = 'media';

const FILE_EXTENSIONS: Record<UploadMimeType, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

interface StorageSettings {
  client: SupabaseClient;
  bucket: string;
  publicBaseUrl: string;
}

/**
 * Satu-satunya tempat konfigurasi penyimpanan media (Supabase Storage).
 * Presign dipakai editor, sedangkan penghapusan dipakai alur konten.
 * Penghapusan selalu best-effort: kegagalan storage tidak boleh menggagalkan
 * aksi utama.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly settings: StorageSettings | null;

  constructor(config: ConfigService) {
    const supabaseUrl = config.get<string>('SUPABASE_URL');
    const serviceRoleKey = config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    const bucket = config.get<string>('SUPABASE_STORAGE_BUCKET') || DEFAULT_BUCKET;

    if (!supabaseUrl || !serviceRoleKey) {
      this.settings = null;
      return;
    }

    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const client = createClient(baseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Host Supabase menjadi tempat unggah berkas video, jadi harus ada di
    // daftar domain yang diizinkan saat isi disaring sebagai VIDEO.
    registerVideoAllowedHost(new URL(baseUrl).hostname);

    this.settings = {
      client,
      bucket,
      publicBaseUrl: `${baseUrl}/storage/v1/object/public/${bucket}`,
    };
  }

  get isConfigured(): boolean {
    return this.settings !== null;
  }

  async createPresignedPut(profileId: string, input: UploadRequest) {
    if (!this.settings) {
      throw new ServiceUnavailableException(
        'Unggah media belum dikonfigurasi di server (SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY).',
      );
    }

    const extension = FILE_EXTENSIONS[input.contentType];
    const key = `media/${profileId}/${randomUUID()}.${extension}`;

    const { data, error } = await this.settings.client.storage
      .from(this.settings.bucket)
      .createSignedUploadUrl(key);

    if (error || !data?.signedUrl) {
      throw new ServiceUnavailableException(
        `Gagal menyiapkan URL unggah Supabase Storage: ${error?.message ?? 'tidak ada URL'}`,
      );
    }

    return {
      uploadUrl: data.signedUrl,
      publicUrl: `${this.settings.publicBaseUrl}/${key}`,
      key,
      expiresIn: SIGNED_UPLOAD_EXPIRES_SEC,
    };
  }

  /**
   * Hapus objek hanya bila URL benar-benar milik bucket ini dan berada di
   * folder `media/<pemilik-konten>/`. URL eksternal atau folder pengguna lain
   * tidak pernah disentuh. Mengembalikan `true` bila penghapusan berhasil.
   */
  async deleteByPublicUrl(publicUrl: string, ownerId: string): Promise<boolean> {
    if (!this.settings) {
      return false;
    }

    const { publicBaseUrl, bucket, client } = this.settings;

    if (!publicUrl.startsWith(`${publicBaseUrl}/`)) {
      return false;
    }

    let key: string;

    try {
      const basePath = new URL(publicBaseUrl).pathname.replace(/\/+$/, '');
      const pathname = new URL(publicUrl).pathname;

      if (!pathname.startsWith(`${basePath}/`)) {
        return false;
      }

      key = decodeURIComponent(pathname.slice(basePath.length + 1));
    } catch {
      return false;
    }

    const prefix = `media/${ownerId}/`;

    if (!key.startsWith(prefix) || key.length <= prefix.length) {
      return false;
    }

    try {
      const { error } = await client.storage.from(bucket).remove([key]);

      if (error) {
        throw new Error(error.message);
      }

      return true;
    } catch (error) {
      this.logger.warn(
        `Gagal menghapus objek Supabase Storage "${key}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      return false;
    }
  }
}
