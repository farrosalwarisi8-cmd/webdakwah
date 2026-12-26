import { ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PublicApiError, getPublicContent } from '@/lib/api/public';
import { renderBodyHtml } from '@/lib/body-html';
import { CONTENT_SECTIONS, contentPath, sectionPath } from '@/lib/content-routes';
import { formatDate } from '@/lib/format';
import { estimateReadingMinutes } from '@/lib/reading-time';
import { canonicalContentUrl } from '@/lib/share';

import { ArticleReader } from './article-reader';
import { BookmarkButton } from './bookmark-button';
import { PrintButton } from './print-button';
import { ShareBar } from './share-bar';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

export async function ArticleDetailPage({ slug }: { slug: string }) {
  const section = CONTENT_SECTIONS.ARTICLE;

  let content = null;
  let error: string | null = null;

  try {
    content = await getPublicContent(slug);
  } catch (caught) {
    if (caught instanceof PublicApiError && caught.status === 404) {
      notFound();
    }

    error =
      caught instanceof PublicApiError
        ? caught.message
        : 'Konten belum bisa dimuat. Coba lagi beberapa saat.';
  }

  if (content && content.type !== 'ARTICLE') {
    notFound();
  }

  const byline = content?.author.fullName ?? 'Tim WebDakwah';
  const readingMinutes = content ? estimateReadingMinutes(content.body) : null;
  const printUrl = content
    ? canonicalContentUrl(content.type, content.slug, process.env.NEXT_PUBLIC_SITE_URL)
    : null;

  return (
    <div className="min-h-dvh bg-surface-soft print:bg-white">
      <div className="print:hidden">
        <SiteHeader />
      </div>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10 print:max-w-none print:p-0">
        <nav
          aria-label="Remah roti"
          className="mb-4 flex flex-wrap items-center gap-2 py-1 text-xs text-ink-600 print:hidden"
        >
          <Link href="/" className="transition hover:text-brand-700">
            Beranda
          </Link>
          <span aria-hidden>/</span>
          <Link href={sectionPath('ARTICLE')} className="transition hover:text-brand-700">
            {section.title}
          </Link>
          <span aria-hidden>/</span>
          <span className="min-w-0 truncate text-ink-700">{content?.title ?? 'Baca artikel'}</span>
        </nav>

        {error || !content ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-relaxed text-red-800"
          >
            <p>{error ?? 'Konten tidak ditemukan.'}</p>
            <p className="mt-1.5 text-xs text-red-700">
              Bila masalah berlanjut, kembali ke daftar {section.title} atau coba muat ulang halaman
              ini.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Link
                href={contentPath('ARTICLE', slug)}
                className="btn-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-red-800 ring-1 ring-red-200 transition hover:ring-red-300"
              >
                <RefreshCw aria-hidden className="size-3.5" />
                Coba lagi
              </Link>
              <Link
                href={sectionPath('ARTICLE')}
                className="btn-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold text-red-800 ring-1 ring-red-200 transition hover:bg-white"
              >
                Lihat semua {section.title}
              </Link>
            </div>
          </div>
        ) : (
          <ArticleReader
            title={content.title}
            byline={byline}
            bylineLabel="Penulis"
            dateLabel={content.publishedAt ? formatDate(content.publishedAt) : 'Baru terbit'}
            categoryNames={content.categories.map((category) => category.name)}
            readingMinutes={readingMinutes}
            excerpt={content.excerpt}
            bodyHtml={renderBodyHtml(content.body ?? '')}
            actions={
              <>
                <PrintButton />
                <BookmarkButton item={content} />
                <ShareBar type={content.type} slug={content.slug} title={content.title} />
              </>
            }
          >
            {content.categories.length > 0 ? (
              <div className="border-t border-[color:var(--reader-border)] pt-5">
                <p className="text-xs font-semibold tracking-wide text-[color:var(--reader-ink)] uppercase opacity-65">
                  Kategori
                </p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {content.categories.map((category) => (
                    <li key={category.slug}>
                      <Link
                        href={`/kategori/${encodeURIComponent(category.slug)}`}
                        className="inline-flex min-h-10 items-center rounded-full border border-ink-200 bg-white px-3.5 text-xs font-medium text-ink-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {content.links && content.links.length > 0 ? (
              <section className="mt-6 rounded-2xl border border-ink-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-ink-900">Referensi</h2>
                <ul className="mt-3 space-y-2.5">
                  {content.links.map((link) => (
                    <li key={`${link.order}-${link.url}`} className="flex gap-2">
                      <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-accent-500" />
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex min-h-8 items-center gap-1 text-sm text-brand-700 transition hover:text-brand-900 hover:underline"
                      >
                        {link.title}
                        <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                        <span className="sr-only">(membuka website lain)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <p className="mt-6 flex items-start gap-2 border-t border-[color:var(--reader-border)] pt-5 text-[11px] leading-relaxed text-[color:var(--reader-ink)] opacity-70">
              <ShieldCheck aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent-600" />
              Artikel ini melewati peninjauan admin sebelum diterbitkan.
            </p>
          </ArticleReader>
        )}

        {content?.type === 'ARTICLE' && printUrl ? (
          <p className="mt-8 hidden border-t border-ink-200 pt-3 text-xs text-ink-600 print:block">
            Sumber: {printUrl} · WebDakwah
          </p>
        ) : null}
      </main>

      <div className="print:hidden">
        <SiteFooter />
      </div>
    </div>
  );
}
