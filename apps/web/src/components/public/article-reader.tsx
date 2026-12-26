'use client';

import { BookOpen, Coffee, Minus, Moon, Plus, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

type ReaderTheme = 'paper' | 'sepia' | 'night';

const THEME_OPTIONS: {
  value: ReaderTheme;
  label: string;
  icon: typeof Sun;
}[] = [
  { value: 'paper', label: 'Terang', icon: Sun },
  { value: 'sepia', label: 'Sepia', icon: Coffee },
  { value: 'night', label: 'Malam', icon: Moon },
];

const STORAGE_KEY = 'webdakwah-article-reader';
const FONT_MIN = 16;
const FONT_MAX = 26;
const FONT_DEFAULT = 19;

interface ArticleReaderProps {
  title: string;
  byline: string;
  bylineLabel: string;
  dateLabel: string;
  categoryNames: string[];
  readingMinutes: number | null;
  excerpt: string | null;
  bodyHtml: string;
  actions: ReactNode;
  children?: ReactNode;
}

export function ArticleReader({
  title,
  byline,
  bylineLabel,
  dateLabel,
  categoryNames,
  readingMinutes,
  excerpt,
  bodyHtml,
  actions,
  children,
}: ArticleReaderProps) {
  const [fontSize, setFontSize] = useState(FONT_DEFAULT);
  const [theme, setTheme] = useState<ReaderTheme>('paper');
  const [progress, setProgress] = useState(0);
  const articleRef = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);

      if (!raw) return;

      const parsed = JSON.parse(raw) as { fontSize?: unknown; theme?: unknown };

      if (
        typeof parsed.fontSize === 'number' &&
        parsed.fontSize >= FONT_MIN &&
        parsed.fontSize <= FONT_MAX
      ) {
        setFontSize(parsed.fontSize);
      }

      if (parsed.theme === 'paper' || parsed.theme === 'sepia' || parsed.theme === 'night') {
        setTheme(parsed.theme);
      }
    } catch {
      // Penyimpanan lokal tidak tersedia; pakai pengaturan bawaan.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ fontSize, theme }));
    } catch {
      // Abaikan bila penyimpanan lokal diblokir.
    }
  }, [fontSize, theme]);

  useEffect(() => {
    function update() {
      const element = articleRef.current;

      if (!element) return;

      const rect = element.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const scrolled = Math.min(Math.max(-rect.top, 0), Math.max(total, 1));

      setProgress(total > 0 ? Math.min(100, (scrolled / total) * 100) : 100);
    }

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);

    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-[60] h-1 bg-transparent print:hidden"
      >
        <div
          className="h-full bg-accent-500 transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-200 bg-white/90 p-2 shadow-soft backdrop-blur sm:sticky sm:top-[4.25rem] sm:z-30 print:hidden">
        <div className="flex items-center gap-1.5">
          <span className="hidden items-center gap-1.5 px-2 text-xs font-medium text-ink-600 sm:inline-flex">
            <BookOpen aria-hidden className="size-4" />
            Mode baca
          </span>

          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = theme === option.value;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setTheme(option.value)}
                aria-pressed={selected}
                className={`btn-press inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                  selected
                    ? 'bg-brand-900 text-white'
                    : 'border border-ink-200 bg-white text-ink-600 hover:border-brand-300 hover:text-brand-800'
                }`}
              >
                <Icon aria-hidden className="size-3.5" />
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFontSize((value) => Math.max(FONT_MIN, value - 1))}
            disabled={fontSize <= FONT_MIN}
            aria-label="Perkecil ukuran huruf"
            className="btn-press grid size-10 place-items-center rounded-full border border-ink-200 bg-white text-ink-700 transition hover:border-brand-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus aria-hidden className="size-4" />
          </button>
          <span className="min-w-11 text-center text-xs font-medium text-ink-600 tabular-nums">
            {fontSize}px
          </span>
          <button
            type="button"
            onClick={() => setFontSize((value) => Math.min(FONT_MAX, value + 1))}
            disabled={fontSize >= FONT_MAX}
            aria-label="Perbesar ukuran huruf"
            className="btn-press grid size-10 place-items-center rounded-full border border-ink-200 bg-white text-ink-700 transition hover:border-brand-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus aria-hidden className="size-4" />
          </button>
        </div>
      </div>

      <article
        ref={articleRef}
        className={`article-book article-book--${theme} overflow-hidden rounded-[2rem] border shadow-lift print:rounded-none print:border-0 print:shadow-none`}
      >
        <header className="border-b border-[color:var(--reader-border)] px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
          <p className="text-[11px] font-semibold tracking-[0.22em] uppercase opacity-60">
            Artikel
          </p>

          <h1 className="mt-3 font-serif text-3xl leading-[1.15] font-bold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]">
            {title}
          </h1>

          {excerpt ? (
            <p className="mt-4 max-w-2xl font-serif text-base leading-relaxed opacity-80 sm:text-lg">
              {excerpt}
            </p>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs opacity-75">
            <span>
              {bylineLabel}: <strong className="font-semibold">{byline}</strong>
            </span>
            <span aria-hidden>·</span>
            <span>{dateLabel}</span>
            {readingMinutes ? (
              <>
                <span aria-hidden>·</span>
                <span>± {readingMinutes} menit baca</span>
              </>
            ) : null}
            {categoryNames.length > 0 ? (
              <>
                <span aria-hidden>·</span>
                <span>{categoryNames.join(', ')}</span>
              </>
            ) : null}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
        </header>

        <div className="px-5 py-8 sm:px-10 sm:py-10 lg:px-14">
          <div
            className="article-prose mx-auto max-w-[42rem]"
            style={{ fontSize: `${fontSize}px` }}
            dangerouslySetInnerHTML={{ __html: bodyHtml }}
          />

          {children ? (
            <div className="mx-auto mt-10 max-w-[42rem] font-sans">{children}</div>
          ) : null}
        </div>
      </article>
    </>
  );
}
