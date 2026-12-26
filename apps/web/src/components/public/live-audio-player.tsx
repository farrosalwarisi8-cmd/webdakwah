'use client';

import { Headphones, Loader2, Pause, Play, Radio, Volume2 } from 'lucide-react';
import type { CSSProperties } from 'react';

import { LIVE_ERROR_MESSAGE, LIVE_TRACK_SLUG } from '@/lib/live-audio';

import { useAudioPlayer } from './audio-provider';

/**
 * Pemutar siaran memakai audio provider global yang sudah ada, sehingga
 * mini-player tetap bekerja saat pengunjung berpindah halaman. Tidak ada
 * autoplay: audio baru dimuat dan diputar setelah tombol ditekan.
 */
export function LiveAudioPlayer({
  src,
  title,
  description,
}: {
  src: string;
  title: string;
  description?: string | null;
}) {
  const { track, isPlaying, isBuffering, volume, play, toggle, setVolume, error } =
    useAudioPlayer();
  const active = track?.slug === LIVE_TRACK_SLUG && track?.src === src;
  const playing = active && isPlaying;
  const buffering = active && isBuffering;

  function handleToggle() {
    if (active) {
      toggle();
      return;
    }

    play({ slug: LIVE_TRACK_SLUG, title, speaker: 'Siaran langsung', src, isLive: true });
  }

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-brand-950 via-brand-900 to-ink-950 p-5 text-white shadow-panel sm:p-7">
      <div aria-hidden className="pattern-islamic pointer-events-none absolute inset-0 opacity-40" />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-20 -right-12 size-64 rounded-full bg-accent-500/20 blur-3xl"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full bg-rose-500/20 px-3 py-1 text-[11px] font-bold tracking-wide text-rose-100 ring-1 ring-rose-300/30">
          <span className="relative flex size-2">
            {playing ? (
              <span
                aria-hidden
                className="absolute inline-flex size-2 animate-ping rounded-full bg-rose-400 opacity-75"
              />
            ) : null}
            <span
              aria-hidden
              className="relative inline-flex size-2 rounded-full bg-rose-400"
            />
          </span>
          LANGSUNG
        </span>
        <span className="text-xs text-white/55">Tanpa jeda ulang, tanpa durasi</span>
      </div>

      <div className="relative mt-6 flex flex-col gap-6 sm:flex-row sm:items-center">
        <div className="relative mx-auto grid size-36 shrink-0 place-items-center overflow-hidden rounded-[1.75rem] border border-white/10 bg-white/5 shadow-2xl sm:mx-0 sm:size-40">
          <div aria-hidden className="pattern-islamic absolute inset-0 opacity-70" />
          <div
            aria-hidden
            className="absolute -right-8 -bottom-8 size-28 rounded-full bg-accent-500/25 blur-2xl"
          />
          <Radio aria-hidden className="relative size-10 text-accent-300" />
          <div className="absolute inset-x-4 bottom-4 flex h-8 items-end justify-center gap-1" aria-hidden>
            {[8, 16, 10, 22, 14, 24, 11, 18, 9, 15].map((height, index) => (
              <span
                key={index}
                className={`w-1 rounded-full bg-accent-400/80 transition-all ${
                  playing ? 'animate-pulse' : 'opacity-40'
                }`}
                style={{
                  height: playing ? height : Math.max(6, height * 0.4),
                  animationDelay: `${index * 110}ms`,
                }}
              />
            ))}
          </div>
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="flex items-center justify-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-accent-300 uppercase sm:justify-start">
            <Headphones aria-hidden className="size-3.5" />
            Radio dakwah mitra
          </p>
          <h3 className="mt-2 text-xl leading-snug font-semibold text-white sm:text-2xl">{title}</h3>
          {description ? (
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-white/65">
              {description}
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-4 sm:justify-start">
            <button
              type="button"
              onClick={handleToggle}
              aria-label={playing ? 'Jeda siaran' : 'Putar siaran'}
              className="btn-press inline-flex min-h-13 items-center gap-2 rounded-full bg-accent-500 px-6 text-sm font-semibold text-ink-950 shadow-lg transition hover:bg-accent-400"
            >
              {buffering && playing ? (
                <Loader2 aria-hidden className="size-5 animate-spin" />
              ) : playing ? (
                <Pause aria-hidden className="size-5 fill-current" />
              ) : (
                <Play aria-hidden className="size-5 translate-x-px fill-current" />
              )}
              {playing ? 'Jeda siaran' : 'Putar siaran'}
            </button>

            <label className="flex min-h-12 flex-1 items-center gap-2.5 text-white/60 sm:max-w-52">
              <Volume2 aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">Volume siaran</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(event) => setVolume(Number(event.currentTarget.value))}
                className="audio-range-dark"
                style={{ '--audio-progress': `${Math.round(volume * 100)}%` } as CSSProperties}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="relative mt-5 border-t border-white/10 pt-3">
        {active && error ? (
          <p role="status" className="text-xs leading-relaxed text-accent-200">
            {LIVE_ERROR_MESSAGE}
          </p>
        ) : buffering ? (
          <p role="status" className="flex items-center gap-2 text-xs text-white/70">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            Menyambungkan ke siaran…
          </p>
        ) : (
          <p className="text-xs leading-relaxed text-white/55">
            Siaran tetap berjalan saat Anda membuka halaman lain. Tekan jeda kapan saja.
          </p>
        )}
      </div>
    </section>
  );
}
