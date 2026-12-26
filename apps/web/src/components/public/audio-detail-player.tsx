'use client';

import type { CSSProperties } from 'react';
import {
  Headphones,
  ListMusic,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';

import { formatDuration } from '@/lib/format';

import { AudioArtwork } from './audio-artwork';
import { useAudioPlayer, type AudioTrack } from './audio-provider';

interface AudioDetailPlayerProps {
  track: AudioTrack;
  /** Daftar audio lain untuk antrean dan daftar putar. */
  playlist?: AudioTrack[];
}

export function AudioDetailPlayer({ track, playlist = [] }: AudioDetailPlayerProps) {
  const {
    track: activeTrack,
    isPlaying,
    isBuffering,
    ended,
    currentTime,
    duration,
    volume,
    error,
    play,
    toggle,
    seek,
    setVolume,
  } = useAudioPlayer();

  const queue = [
    { ...track },
    ...playlist.filter((item) => item.slug !== track.slug && item.src),
  ];
  const activeInQueue = activeTrack
    ? queue.findIndex((item) => item.slug === activeTrack.slug)
    : -1;
  const currentTrack = activeInQueue >= 0 ? (activeTrack ?? track) : track;
  const active = activeTrack?.slug === currentTrack.slug;
  const playing = active && isPlaying;
  const finished = active && ended;
  const buffering = active && isBuffering;
  const shownTime = active ? currentTime : 0;
  const shownDuration = active ? duration : 0;
  const progress =
    active && shownDuration > 0 ? Math.min(100, Math.max(0, (shownTime / shownDuration) * 100)) : 0;
  const currentIndex = queue.findIndex((item) => item.slug === currentTrack.slug);
  const canSkip = queue.length > 1;
  const prevTrack =
    canSkip && currentIndex > 0
      ? queue[currentIndex - 1]
      : canSkip
        ? queue[queue.length - 1]
        : null;
  const nextTrack =
    canSkip && currentIndex >= 0 && currentIndex < queue.length - 1
      ? queue[currentIndex + 1]
      : canSkip
        ? queue[0]
        : null;

  function handleToggle() {
    if (!active) {
      play(currentTrack);
      return;
    }

    if (finished) {
      seek(0);
    }

    toggle();
  }

  const PlayIcon = buffering && playing ? Loader2 : finished ? RotateCcw : playing ? Pause : Play;

  return (
    <div className="mt-6">
      <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-brand-950 via-brand-900 to-ink-950 p-5 text-white shadow-panel sm:p-7">
        <div
          aria-hidden
          className="pattern-islamic pointer-events-none absolute inset-0 opacity-40"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-20 -right-16 size-72 rounded-full bg-accent-500/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-20 size-64 rounded-full bg-brand-500/20 blur-3xl"
        />

        <div className="relative grid gap-6 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-center lg:grid-cols-[240px_minmax(0,1fr)]">
          <AudioArtwork
            title={currentTrack.title}
            speaker={currentTrack.speaker}
            className="mx-auto aspect-square w-full max-w-[220px] border border-white/10 shadow-2xl sm:mx-0 sm:max-w-none"
          />

          <div className="flex min-w-0 flex-col gap-5">
            <div>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-accent-300 uppercase">
                <Headphones aria-hidden className="size-3.5" />
                Audio kajian
              </p>
              <p className="mt-2 line-clamp-2 text-xl leading-snug font-semibold text-white sm:text-2xl">
                {currentTrack.title}
              </p>
              <p className="mt-1 truncate text-sm text-white/70">{currentTrack.speaker}</p>
            </div>

            <div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => (prevTrack ? play(prevTrack) : undefined)}
                  disabled={!prevTrack}
                  aria-label="Audio sebelumnya"
                  className="btn-press hidden size-11 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-30 sm:grid"
                >
                  <SkipBack aria-hidden className="size-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={handleToggle}
                  aria-label={
                    playing ? 'Jeda audio' : finished ? 'Putar ulang audio' : 'Putar audio'
                  }
                  className="btn-press grid size-16 shrink-0 place-items-center rounded-full bg-accent-500 text-ink-950 shadow-lg transition hover:scale-105 hover:bg-accent-400"
                >
                  <PlayIcon
                    aria-hidden
                    className={`size-7 ${buffering && playing ? 'animate-spin' : ''} ${
                      !playing && !finished && !buffering ? 'translate-x-0.5' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => (nextTrack ? play(nextTrack) : undefined)}
                  disabled={!nextTrack}
                  aria-label="Audio berikutnya"
                  className="btn-press hidden size-11 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-30 sm:grid"
                >
                  <SkipForward aria-hidden className="size-5 fill-current" />
                </button>

                <div className="min-w-0 flex-1">
                  <input
                    type="range"
                    min={0}
                    max={shownDuration || 0}
                    step={1}
                    value={Math.min(shownTime, shownDuration || 0)}
                    onChange={(event) => seek(Number(event.target.value))}
                    disabled={!active || shownDuration <= 0}
                    aria-label="Posisi audio"
                    className="audio-range-dark"
                    style={{ '--audio-progress': `${progress}%` } as CSSProperties}
                  />
                  <div className="mt-2 flex justify-between text-[11px] tabular-nums text-white/65">
                    <span>{formatDuration(shownTime)}</span>
                    <span>{shownDuration > 0 ? formatDuration(shownDuration) : '--:--'}</span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex min-h-11 items-center gap-2 text-white/60">
                  <Volume2 aria-hidden className="size-4 shrink-0" />
                  <span className="sr-only">Volume audio</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(event) => setVolume(Number(event.target.value))}
                    className="audio-range-dark w-28"
                    style={{ '--audio-progress': `${Math.round(volume * 100)}%` } as CSSProperties}
                  />
                </label>

                {canSkip ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-white/55">
                    <ListMusic aria-hidden className="size-3.5" />
                    {queue.length} audio dalam daftar
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="relative mt-5 border-t border-white/10 pt-3">
          {active && error ? (
            <p role="alert" className="text-xs leading-relaxed text-accent-200">
              {error}
            </p>
          ) : buffering && !playing ? (
            <p role="status" className="flex items-center gap-2 text-xs text-white/70">
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              Menyiapkan audio…
            </p>
          ) : finished ? (
            <p role="status" className="text-xs text-white/70">
              Audio selesai. Tekan putar ulang atau pilih audio lain di daftar.
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-white/60">
              Audio tetap berjalan saat Anda membuka halaman lain. Tekan jeda kapan saja.
            </p>
          )}
        </div>
      </section>

      {queue.length > 1 ? (
        <section className="mt-5 rounded-3xl border border-ink-200 bg-white p-3 shadow-soft sm:p-4">
          <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <ListMusic aria-hidden className="size-4 text-brand-700" />
              Daftar putar audio
            </h2>
            <span className="text-[11px] text-ink-500">{queue.length} kajian</span>
          </div>

          <ul className="space-y-1">
            {queue.map((item, index) => {
              const isCurrent = activeTrack?.slug === item.slug;
              const isItemPlaying = isCurrent && isPlaying;

              return (
                <li key={item.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isCurrent) {
                        if (finished) seek(0);
                        toggle();
                      } else {
                        play(item);
                      }
                    }}
                    aria-label={`${isItemPlaying ? 'Jeda' : 'Putar'} ${item.title}`}
                    className={`group flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition ${
                      isCurrent ? 'bg-brand-50' : 'hover:bg-surface-soft'
                    }`}
                  >
                    <span
                      className={`grid size-10 shrink-0 place-items-center rounded-xl text-xs font-semibold tabular-nums ${
                        isCurrent
                          ? 'bg-brand-900 text-white'
                          : 'bg-ink-100 text-ink-600 group-hover:bg-white'
                      }`}
                    >
                      {isItemPlaying ? (
                        <span className="flex h-4 items-end gap-0.5" aria-hidden>
                          {[6, 12, 8, 14, 9].map((height, barIndex) => (
                            <span
                              key={barIndex}
                              className="w-0.5 animate-pulse rounded-full bg-accent-400"
                              style={{ height, animationDelay: `${barIndex * 120}ms` }}
                            />
                          ))}
                        </span>
                      ) : (
                        index + 1
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm font-medium ${
                          isCurrent ? 'text-brand-900' : 'text-ink-800'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-ink-500">
                        {item.speaker}
                      </span>
                    </span>

                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full transition ${
                        isCurrent
                          ? 'bg-accent-500 text-ink-950'
                          : 'text-ink-500 group-hover:bg-brand-100 group-hover:text-brand-800'
                      }`}
                    >
                      {isItemPlaying ? (
                        <Pause aria-hidden className="size-3.5 fill-current" />
                      ) : (
                        <Play aria-hidden className="size-3.5 translate-x-px fill-current" />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
