import type { ContentType } from '@webdakwah/shared';
import { AlertTriangle, Compass, RefreshCw, Search, SearchX, X } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { PublicContentCard } from '@/components/public/content-card';
import { SiteFooter } from '@/components/public/site-footer';
import { SiteHeader } from '@/components/public/site-header';
import {
  PublicApiError,
  getPublicCategories,
  getPublicListByFilter,
  getPublicSearch,
  getPublicTags,
} from '@/lib/api/public';
import { CONTENT_SECTIONS, CONTENT_TYPE_ORDER } from '@/lib/content-routes';

export const metadata: Metadata = {
  title: 'Jelajah Konten',
  description: 'Jelajahi artikel, audio, video, dan rujukan yang sudah terbit di WebDakwah.',
  robots: { index: false, follow: true },
};

type TaxonomyItem = { name: string; slug: string };

function readValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

interface Filters {
  query: string;
  type: ContentType | null;
  category: string;
  tag: string;
}

function searchHref(filters: Partial<Filters>, page = 1): string {
  const params = new URLSearchParams();

  if (filters.query) params.set('q', filters.query);
  if (filters.type) params.set('type', filters.type);
  if (filters.category) params.set('category', filters.category);
  if (filters.tag) params.set('tag', filters.tag);
  if (page > 1) params.set('page', String(page));

  const suffix = params.toString();

  return suffix ? `/cari?${suffix}` : '/cari';
}

function hasActiveFilter(filters: Filters): boolean {
  return Boolean(filters.type || filters.category || filters.tag);
}

function Pagination({
  filters,
  page,
  totalPages,
}: {
  filters: Filters;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav
      aria-label="Navigasi hasil pencarian"
      className="mt-10 flex items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Link
          href={searchHref(filters, page - 1)}
          className="btn-press inline-flex min-h-11 items-center rounded-full border border-ink-200 bg-white px-4 text-sm font-medium text-ink-700 transition hover:border-brand-300 hover:text-brand-700"
        >
          ← Sebelumnya
        </Link>
      ) : (
        <span aria-hidden />
      )}

      <span className="text-xs text-ink-600">
        Halaman {page} dari {totalPages}
      </span>

      {page < totalPages ? (
        <Link
          href={searchHref(filters, page + 1)}
          className="btn-press inline-flex min-h-11 items-center rounded-full border border-ink-200 bg-white px-4 text-sm font-medium text-ink-700 transition hover:border-brand-300 hover:text-brand-700"
        >
          Berikutnya →
        </Link>
      ) : (
        <span aria-hidden />
      )}
    </nav>
  );
}

export default async function CariPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    type?: string | string[];
    category?: string | string[];
    tag?: string | string[];
    page?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const query = readValue(params.q);
  const rawType = readValue(params.type);
  const type = CONTENT_TYPE_ORDER.find((item) => item === rawType) ?? null;
  const category = readValue(params.category);
  const tag = readValue(params.tag);
  const page = Math.max(1, Number.parseInt(readValue(params.page) || '1', 10) || 1);
  const filters: Filters = { query, type, category, tag };

  const tooShort = query.length > 0 && query.length < 2;
  const tooLong = query.length > 100;
  const canSearch = query.length >= 2 && !tooLong;

  let list: Awaited<ReturnType<typeof getPublicListByFilter>> | null = null;
  let error: string | null = null;
  let categories: TaxonomyItem[] = [];
  let tags: TaxonomyItem[] = [];

  const [categoriesResult, tagsResult] = await Promise.allSettled([
    getPublicCategories(),
    getPublicTags(),
  ]);

  if (categoriesResult.status === 'fulfilled') {
    categories = categoriesResult.value;
  }

  if (tagsResult.status === 'fulfilled') {
    tags = tagsResult.value;
  }

  if (canSearch) {
    try {
      list = await getPublicSearch(query, { type, category, tag }, page);
    } catch (caught) {
      error =
        caught instanceof PublicApiError
          ? caught.message
          : 'Konten belum bisa dimuat. Coba lagi beberapa saat.';
    }
  } else if (!tooShort && !tooLong) {
    try {
      list = await getPublicListByFilter(
        { type: type ?? undefined, category: category || undefined, tag: tag || undefined },
        page,
      );
    } catch (caught) {
      error =
        caught instanceof PublicApiError
          ? caught.message
          : 'Konten belum bisa dimuat. Coba lagi beberapa saat.';
    }
  }

  const topics = [
    ...categories.slice(0, 6).map((item) => ({ ...item, kind: 'category' as const })),
    ...tags.slice(0, 8).map((item) => ({ ...item, kind: 'tag' as const })),
  ];
  const activeTopicName =
    categories.find((item) => item.slug === category)?.name ??
    tags.find((item) => item.slug === tag)?.name ??
    null;

  return (
    <div className="min-h-dvh bg-white">
      <SiteHeader />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <nav aria-label="Remah roti" className="text-xs text-ink-600">
          <Link href="/" className="transition hover:text-brand-700">
            Beranda
          </Link>
          <span aria-hidden> / </span>
          <span className="text-ink-700">Jelajah</span>
        </nav>

        <section className="relative mt-4 overflow-hidden rounded-[2rem] border border-ink-200/70 bg-surface-soft p-6 sm:p-8">
          <div
            aria-hidden
            className="pattern-islamic-ink pointer-events-none absolute inset-0 opacity-70"
          />
          <div className="relative">
            <p className="text-[10px] font-semibold tracking-[0.2em] text-brand-600 uppercase">
              Jelajah konten
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">
              Temukan kajian yang Anda cari
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-600 sm:text-base">
              Saring berdasarkan format dan topik, atau cari lewat judul, ringkasan, dan isi konten.
              Semua yang tampil sudah ditinjau admin.
            </p>

            <form action="/cari" method="get" className="mt-5 flex flex-col gap-2 sm:flex-row">
              <label htmlFor="q" className="sr-only">
                Kata kunci
              </label>
              <div className="relative flex-1">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-400"
                />
                <input
                  id="q"
                  name="q"
                  type="search"
                  defaultValue={query}
                  maxLength={100}
                  placeholder="Misalnya: sabar, ilmu, kajian…"
                  className="min-h-12 w-full rounded-full border border-ink-200 bg-white py-2.5 pr-4 pl-11 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
                />
              </div>
              {type ? <input type="hidden" name="type" value={type} /> : null}
              {category ? <input type="hidden" name="category" value={category} /> : null}
              {tag ? <input type="hidden" name="tag" value={tag} /> : null}
              <button
                type="submit"
                className="btn-press inline-flex min-h-12 items-center justify-center rounded-full bg-brand-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-800"
              >
                Cari
              </button>
            </form>

            <nav
              aria-label="Filter jenis konten"
              className="hide-scrollbar -mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible"
            >
              <Link
                href={searchHref({ query, category, tag })}
                aria-current={type === null ? 'true' : undefined}
                className={
                  type === null
                    ? 'inline-flex min-h-11 shrink-0 items-center rounded-full bg-brand-900 px-3.5 text-sm font-medium text-white'
                    : 'inline-flex min-h-11 shrink-0 items-center rounded-full border border-ink-200 bg-white px-3.5 text-sm text-ink-600 transition hover:border-brand-300 hover:text-brand-700'
                }
              >
                Semua format
              </Link>
              {CONTENT_TYPE_ORDER.map((item) => (
                <Link
                  key={item}
                  href={searchHref({ query, type: item, category, tag })}
                  aria-current={type === item ? 'true' : undefined}
                  className={
                    type === item
                      ? 'inline-flex min-h-11 shrink-0 items-center rounded-full bg-brand-900 px-3.5 text-sm font-medium text-white'
                      : 'inline-flex min-h-11 shrink-0 items-center rounded-full border border-ink-200 bg-white px-3.5 text-sm text-ink-600 transition hover:border-brand-300 hover:text-brand-700'
                  }
                >
                  {CONTENT_SECTIONS[item].title}
                </Link>
              ))}
            </nav>

            {topics.length > 0 ? (
              <nav aria-label="Filter topik" className="mt-3">
                <p className="text-[10px] font-semibold tracking-[0.16em] text-ink-500 uppercase">
                  Topik
                </p>
                <div className="hide-scrollbar -mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
                  <Link
                    href={searchHref({ query, type })}
                    aria-current={!category && !tag ? 'true' : undefined}
                    className={
                      !category && !tag
                        ? 'inline-flex min-h-11 shrink-0 items-center rounded-full bg-brand-50 px-3.5 text-sm font-medium text-brand-900 ring-1 ring-brand-300'
                        : 'inline-flex min-h-11 shrink-0 items-center rounded-full border border-ink-200 bg-white px-3.5 text-sm text-ink-600 transition hover:border-brand-300 hover:text-brand-700'
                    }
                  >
                    Semua topik
                  </Link>
                  {topics.map((topic) => {
                    const active =
                      topic.kind === 'category' ? category === topic.slug : tag === topic.slug;
                    const nextHref =
                      topic.kind === 'category'
                        ? searchHref({
                            query,
                            type,
                            category: active ? '' : topic.slug,
                            tag,
                          })
                        : searchHref({
                            query,
                            type,
                            category,
                            tag: active ? '' : topic.slug,
                          });

                    return (
                      <Link
                        key={`${topic.kind}-${topic.slug}`}
                        href={nextHref}
                        aria-current={active ? 'true' : undefined}
                        className={
                          active
                            ? 'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3.5 text-sm font-medium text-brand-900 ring-1 ring-brand-300'
                            : 'inline-flex min-h-11 shrink-0 items-center rounded-full border border-ink-200 bg-white px-3.5 text-sm text-ink-600 transition hover:border-brand-300 hover:text-brand-700'
                        }
                      >
                        {topic.name}
                        {active ? <X aria-hidden className="size-3.5" /> : null}
                      </Link>
                    );
                  })}
                </div>
              </nav>
            ) : null}
          </div>
        </section>

        {tooShort ? (
          <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Kata kunci minimal dua karakter. Anda tetap bisa menjelajah lewat filter format dan
            topik di atas.
          </p>
        ) : tooLong ? (
          <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Kata kunci maksimal 100 karakter.
          </p>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="mt-8 flex flex-col items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="flex items-start gap-2.5 text-sm leading-relaxed text-red-800">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
            <Link
              href={searchHref(filters, page)}
              className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-red-300 bg-white px-4 text-xs font-semibold text-red-800 transition hover:border-red-400"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              Coba lagi
            </Link>
          </div>
        ) : list && list.items.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-ink-200 bg-white p-8 text-center sm:p-12">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-surface-soft text-ink-500">
              <SearchX aria-hidden className="size-5" />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink-800">
              {query
                ? `Tidak ada konten yang cocok dengan “${query}”.`
                : 'Belum ada kajian yang sesuai.'}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-ink-600">
              Coba kata kunci lain, atau longgarkan filter format dan topik.
            </p>
            <div className="mt-5 flex flex-col items-center justify-center gap-2 sm:flex-row">
              {hasActiveFilter(filters) || query ? (
                <Link
                  href="/cari"
                  className="btn-press inline-flex min-h-11 w-full items-center justify-center rounded-full bg-brand-900 px-5 text-sm font-semibold text-white transition hover:bg-brand-800 sm:w-auto"
                >
                  Hapus semua filter
                </Link>
              ) : null}
              <Link
                href="/"
                className="btn-press inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-ink-200 bg-white px-5 text-sm font-medium text-ink-700 transition hover:border-brand-300 hover:text-brand-800 sm:w-auto"
              >
                <Compass aria-hidden className="size-4" />
                Kembali ke beranda
              </Link>
            </div>
          </div>
        ) : list ? (
          <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-ink-600">
                {query
                  ? `${list.total} konten ditemukan untuk “${query}”`
                  : `${list.total} konten terbit`}
                {activeTopicName ? ` · Topik: ${activeTopicName}` : ''}
              </p>
              {hasActiveFilter(filters) ? (
                <Link
                  href={searchHref({ query })}
                  className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand-700 transition hover:text-brand-900"
                >
                  <X aria-hidden className="size-3.5" />
                  Hapus filter
                </Link>
              ) : null}
            </div>

            <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.items.map((item, index) => {
                const isLead =
                  !query && !hasActiveFilter(filters) && index === 0 && list.items.length > 1;

                return (
                  <li key={item.id} className={isLead ? 'sm:col-span-2' : undefined}>
                    <PublicContentCard item={item} featured={isLead} />
                  </li>
                );
              })}
            </ul>

            <Pagination filters={filters} page={list.page} totalPages={list.totalPages} />
          </>
        ) : !tooShort && !tooLong ? (
          <div className="mt-8 rounded-3xl border border-dashed border-ink-200 bg-white p-8 text-center sm:p-12">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
              <Search aria-hidden className="size-5" />
            </span>
            <p className="mt-4 text-sm font-semibold text-ink-800">Mulai dengan kata kunci.</p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-ink-600">
              Hasil hanya menampilkan konten yang sudah diterbitkan. Coba “sabar”, “ilmu”, atau nama
              pengisi kajian.
            </p>
          </div>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
