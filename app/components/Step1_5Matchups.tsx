'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  ALBUMS_BY_ID,
  ALBUM_NAME_TO_ID,
  BSIDE_ORIGIN_ALBUM,
  Song,
  getAlbumTheme,
} from '../data/constants';
import { PREVIEW_MAP } from '../data/previewMap';
import { SortingIncompleteNotice } from './SharedUI';
import type { TriageValue } from '../context/WeezerContext';

const SWEEP_STORE_KEY = 'weezer-sweep-cursors';

/** Album theming rides the canonical palette — constants'
 *  ALBUM_COLORS, resolved per song by getAlbumTheme (a
 *  B-side wears its origin album's colors), exactly as the
 *  deck's face-off panels do: the two halves wear their
 *  songs' {bg, text} pairs, never assuming white text —
 *  light albums (White, Winter, Gold…) take dark text and
 *  dark-tinted washes instead of white ones. */
const themeFor = (song: Song): { bg: string; text: string } =>
  getAlbumTheme(song);

/** A theme color at an alpha — eyebrows, progress tracks
 *  and button washes ride the theme's own text color, so
 *  they read on light album fields exactly as the white
 *  washes read on dark ones. */
const themeAlpha = (hex: string, alpha: number): string => {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

/** The song's album cover from the canonical registry —
 *  a B-side wears its ORIGIN album's cover, exactly as it
 *  wears the origin album's colors. */
const coverFor = (song: Song): string | null => {
  const name = BSIDE_ORIGIN_ALBUM[song.id] ?? song.album;
  const id = ALBUM_NAME_TO_ID[name];
  return id ? (ALBUMS_BY_ID[id]?.cover ?? null) : null;
};

function readSweepCursor(title: string, n: number): number | null {
  try {
    const raw = localStorage.getItem(SWEEP_STORE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, number>;
    const c = map[title];
    return typeof c === 'number' && c >= 0 && c + 1 < n ? c : null;
  } catch {
    return null;
  }
}

function storeSweepCursor(title: string, c: number) {
  try {
    const raw = localStorage.getItem(SWEEP_STORE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[title] = c;
    localStorage.setItem(SWEEP_STORE_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable — resuming is best-effort */
  }
}

export default function Step1_5Matchups({
  songs,
  bucketTitle,
  onComplete,
  triageMap,
  onKeepSorting
}: {
  songs: Song[];
  bucketTitle: string;
  onComplete: (sortedSongs: Song[]) => void;
  /** When provided, the sorting-incomplete notice renders INSIDE
   *  the takeover (owner ruling, Nov 7, 2026 — it previously only
   *  bracketed the takeover on the stage list). The notice
   *  self-gates at a full scope and is non-dismissible, exactly as
   *  on the Refine stage lists and Final Review. In this overlay
   *  it renders in its compact form — a slim banner pinned at the
   *  top, not the large block (Dec 6, 2026). */
  triageMap?: Record<string, TriageValue>;
  onKeepSorting?: () => void;
}) {
  const [round, setRound] = useState(1);
  const [working, setWorking] = useState<Song[]>([]);
  const [cursor, setCursor] = useState(0);
  // The pick beat, ported from the deck's face-off: the picked
  // half's index while the winner-takes-the-screen expansion
  // plays (null the rest of the time). The ref is the input
  // guard for the whole beat; the timer chains the phases and
  // is cleared on unmount so no advance fires into the void.
  const [pick, setPick] = useState<0 | 1 | null>(null);
  const beatRef = useRef(false);
  const beatTimerRef = useRef<number | null>(null);
  // The curtain that ends the beat: the winning song on its
  // album color, full-screen, with spacers replicating the
  // header and exit zones' measured heights so the winner's
  // title sits exactly where the expanded panel settled it.
  const [curtain, setCurtain] = useState<{
    song: Song;
    lifting: boolean;
    top: number;
    bottom: number;
  } | null>(null);
  const topZoneRef = useRef<HTMLDivElement | null>(null);
  const exitZoneRef = useRef<HTMLDivElement | null>(null);
  // A pair revealed under the curtain skips its entrance —
  // the cover's motion was its transition (the deck's latch,
  // keyed by the pair it reveals).
  const [suppressedPairKey, setSuppressedPairKey] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(
    () => () => {
      if (beatTimerRef.current !== null) {
        window.clearTimeout(beatTimerRef.current);
      }
    },
    []
  );

  // Reduced motion: read it live; with it set, every pick is
  // an instant swap, exactly as the deck's face-off behaves.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduceMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) =>
      setReduceMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Dynamic round calculation: Min 10, Max 20, or half the bucket size
  const totalRounds = Math.min(Math.max(10, Math.ceil(songs.length / 2)), 20);

  // NEIGHBOR SWEEP (Nov 12, 2026) — replaces the random-pair Elo
  // engine. The old model drew random pairs, scored them in a
  // fresh Elo table, and overwrote the bucket order with the
  // session result: on a big bucket a 20-pick session touched
  // barely half the songs, and re-running it re-shuffled instead
  // of refining. Now the session works on the bucket's CURRENT
  // order: it presents neighboring songs (positions cursor and
  // cursor + 1), and picking the lower one swaps the pair —
  // every pick is a small, real improvement to the order, and
  // the next session starts from wherever the order now stands,
  // so sessions compound. The sweep REMEMBERS where it left
  // off in each bucket and resumes there next session (random
  // start only the very first time) — a fresh random start
  // could drop the player right back into the stretch they
  // just played, and since neighbors stay neighbors until
  // picks move them, that read as "the same matchups again."
  // The sweep wraps to the top when it runs off the end; it
  // never pairs the last song against the first.
  useEffect(() => {
    if (songs.length < 2) {
      onComplete(songs);
      return;
    }
    setWorking([...songs]);
    const stored = readSweepCursor(bucketTitle, songs.length);
    setCursor(stored ?? Math.floor(Math.random() * (songs.length - 1)));
    setRound(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songs]);

  const currentPair: [Song, Song] | null =
    working.length >= 2 && cursor + 1 < working.length
      ? [working[cursor], working[cursor + 1]]
      : null;

  const handlePick = (winnerIdx: 0 | 1) => {
    if (!currentPair || beatRef.current) return;

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kill-all-audio'));
    }
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(25); } catch (e) { /* ignore */ }
    }

    // Picking the upper song holds the pair as-is; picking the
    // lower one swaps them, so the winner climbs one spot.
    const next = [...working];
    if (winnerIdx === 1) {
      const tmp = next[cursor];
      next[cursor] = next[cursor + 1];
      next[cursor + 1] = tmp;
    }
    let nextCursor = cursor + 2;
    if (nextCursor + 1 >= next.length) nextCursor = 0;
    // Wherever this session ends — finished or bailed — the
    // next one resumes at the first pair not yet presented.
    storeSweepCursor(bucketTitle, nextCursor);
    const isFinal = round >= totalRounds;
    const advance = () => {
      if (isFinal) {
        onComplete(next);
      } else {
        setWorking(next);
        setCursor(nextCursor);
        setRound(prev => prev + 1);
      }
    };

    // Reduced motion: no beat at all — swap immediately.
    if (reduceMotion) {
      advance();
      return;
    }

    // The pick beat, in the deck's phases. The winner expands
    // to fill the face-off area while the loser shrinks away
    // (480ms ease-out) and holds settled (~150ms). Then the
    // advance runs UNDER COVER: a curtain showing the winning
    // song mounts in the same commit as the next pair, so the
    // swap itself is never seen — and the curtain then slides
    // up (400ms, accelerating) to reveal the next pair standing
    // beneath it. On the final pick there is no next pair to
    // reveal — the session completes straight out of the
    // expansion, and the stage screen takes over. The beat
    // guard stays up for the whole sequence.
    const winner = currentPair[winnerIdx];
    beatRef.current = true;
    setPick(winnerIdx);
    beatTimerRef.current = window.setTimeout(() => {
      if (isFinal) {
        onComplete(next);
        return;
      }
      setSuppressedPairKey(`${next[nextCursor].id}:${next[nextCursor + 1].id}`);
      setCurtain({
        song: winner,
        lifting: false,
        top: topZoneRef.current?.offsetHeight ?? 0,
        bottom: exitZoneRef.current?.offsetHeight ?? 0,
      });
      advance();
      setPick(null);
      // A breath for the cover commit — and the entrance
      // suppression — to land before the lift starts.
      beatTimerRef.current = window.setTimeout(() => {
        setCurtain((c) => (c ? { ...c, lifting: true } : c));
        beatTimerRef.current = window.setTimeout(() => {
          beatTimerRef.current = null;
          beatRef.current = false;
          setCurtain(null);
        }, 400);
      }, 50);
    }, 630);
  };

  // Exiting mid-session keeps every pick made so far — each
  // one is a swap already sitting in the working order, not a
  // score in some table. During the pick beat the exit is
  // swallowed with the rest of the input, so a pick in flight
  // is never lost out from under its own animation.
  const handleExit = () => {
    if (beatRef.current) return;
    onComplete(working.length >= 2 ? working : songs);
  };

  // The halves are role="button" divs (a real <button> can't
  // hold the preview button inside it) — give them the
  // keyboard behaviour the role promises.
  const handleCardKeyDown = (e: React.KeyboardEvent, idx: 0 | 1) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handlePick(idx);
    }
  };

  if (!currentPair) return null;

  const pairKey = `${currentPair[0].id}:${currentPair[1].id}`;
  const picksMade = round - 1;
  const progress = Math.round(
    ((picksMade + (pick !== null ? 1 : 0)) / totalRounds) * 100
  );

  return (
    <div
      className="fixed inset-0 z-40 flex h-[100dvh] flex-col overflow-hidden"
      style={{ backgroundColor: themeFor(currentPair[0]).bg }}
    >
      {/* Pair entrances: a fresh pair slides forward into
          place, like the deck's face-off cards — except a
          pair revealed under the curtain, whose cover was
          its transition. With reduced motion the class is
          never applied (and the media query is a second
          guard), so every swap is instant. */}
      <style>{`
        @keyframes sweep-card-in {
          from { transform: translateX(28px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .sweep-card-in { animation: sweep-card-in 220ms ease-out both; }
        @media (prefers-reduced-motion: reduce) {
          .sweep-card-in { animation: none !important; }
          .sweep-curtain { transition: none !important; }
        }
      `}</style>

      {/* TOP ZONE — the compact sorting-incomplete banner and
          the slim header, standing on the top song's album
          color the way the deck's face-off header does. Its
          measured height is what the curtain's top spacer
          replicates. */}
      <div
        ref={topZoneRef}
        className="shrink-0"
        style={{
          backgroundColor: themeFor(currentPair[0]).bg,
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        }}
      >
        {triageMap && onKeepSorting && (
          <div className="px-4 pb-2 sm:px-6">
            <SortingIncompleteNotice
              compact
              triageMap={triageMap}
              onKeepSorting={onKeepSorting}
            />
          </div>
        )}
        <div className="px-4 pb-3 sm:px-6">
          <span
            className="text-xs font-black uppercase tracking-[0.18em]"
            style={{
              color: themeAlpha(themeFor(currentPair[0]).text, 0.7),
            }}
          >
            Matchup {round} of {totalRounds}
          </span>
          <h2
            className="mt-1 text-xl font-black leading-tight sm:text-2xl"
            style={{ color: themeFor(currentPair[0]).text }}
          >
            Which {bucketTitle} is Better?
          </h2>
          <div
            className="mt-2 h-2.5 overflow-hidden rounded-full"
            style={{
              backgroundColor: themeAlpha(themeFor(currentPair[0]).text, 0.3),
            }}
          >
            <div
              className="h-full rounded-full bg-[#FFC72C] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* THE TWO HALVES — each wears its song's album color
          edge-to-edge; the title centers in its half and can
          never be crushed by the layout around it (the halves
          split whatever height the header and exit leave, and
          nothing else competes for it). */}
      <div
        key={pairKey}
        className={`relative flex min-h-0 flex-1 flex-col${
          reduceMotion || suppressedPairKey === pairKey
            ? ''
            : ' sweep-card-in'
        }`}
      >
        {currentPair.map((song, idx) => {
          const beaten = pick !== null && pick !== idx;
          const theme = themeFor(song);
          const cover = coverFor(song);
          return (
            <div
              key={song.id}
              onClick={() => handlePick(idx as 0 | 1)}
              onKeyDown={(e) => handleCardKeyDown(e, idx as 0 | 1)}
              role="button"
              tabIndex={0}
              aria-label={`${song.title} — ${song.album}`}
              className="flex min-h-0 cursor-pointer flex-col items-center justify-center overflow-hidden px-6 text-center outline-none focus-visible:shadow-[inset_0_0_0_3px_rgba(12,18,32,0.5),inset_0_0_0_6px_rgba(255,255,255,0.55)]"
              style={{
                backgroundColor: theme.bg,
                // Winner takes the screen: at rest the halves
                // split the area evenly; on a pick the loser's
                // flex collapses to zero — fading as it
                // shrinks — and the winner grows into the
                // whole area, its content settling mid-screen.
                flexGrow: beaten ? 0 : 1,
                flexShrink: 1,
                flexBasis: '0%',
                opacity: beaten ? 0 : 1,
                transition:
                  'flex-grow 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 480ms ease-out',
              }}
            >
              {/* The album cover, above the title: the cover
                  settles the album's identity in a way no
                  color can. Its height is a share of the
                  viewport (a half is well under half the
                  screen here — the header and exit zones take
                  their cut), capped — and it yields first:
                  the title's sizes never change for it. It
                  stays in place through the winner's
                  expansion, and the curtain replica carries
                  it too, so nothing jumps. */}
              {cover && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cover}
                    alt=""
                    draggable={false}
                    className="mb-4 w-auto shrink-0 rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.30)]"
                    style={{ height: 'min(12.5dvh, 136px)' }}
                  />
                </>
              )}
              <span
                className="text-xs font-black uppercase tracking-[0.18em]"
                style={{ color: themeAlpha(theme.text, 0.7) }}
              >
                {song.album} · {song.year}
              </span>
              <span
                className="mt-2 text-3xl font-black leading-tight sm:text-5xl"
                style={{ color: theme.text }}
              >
                {song.title}
              </span>
              {/* The preview rides inside the half; it fades
                  out the moment a pick starts so the winner's
                  beat is title-only, matching the curtain
                  that follows it. */}
              <div
                className="mt-5 shrink-0"
                style={{
                  opacity: pick !== null ? 0 : 1,
                  transition: 'opacity 480ms ease-out',
                  pointerEvents: pick !== null ? 'none' : 'auto',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <SweepPreviewButton key={song.id} song={song} />
              </div>
            </div>
          );
        })}
        {/* The seam: a hairline so same-album halves
            (identical colors) still read as two songs. Above
            the panels, below the VS badge. Both fade out the
            moment a pick starts, so neither slices through
            the winner's full-screen beat. */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-1/2 z-[5] h-[2px] -translate-y-1/2 transition-opacity duration-[480ms] ${
            pick !== null ? 'opacity-0' : ''
          }`}
          style={{
            // A dark hairline with a light edge: it reads
            // against a dark half and a light one alike,
            // whichever two albums meet.
            backgroundColor: 'rgba(12,18,32,0.28)',
            boxShadow:
              '0 0 0 1px rgba(255,255,255,0.30), 0 1px 6px rgba(12,18,32,0.30)',
          }}
        />
        <span
          className={`pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFC72C] text-sm font-black text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)] transition-opacity duration-[480ms] ${
            pick !== null ? 'opacity-0' : ''
          }`}
        >
          VS
        </span>
      </div>

      {/* EXIT — the only way out, labeled with what it does:
          before any pick it is a plain exit; after picks
          exist, every pick has already improved the working
          order, so exiting KEEPS them and the label says
          that. It lives in the overlay's own layout on the
          bottom song's color, above the safe area, where no
          browser chrome can cover it. */}
      <div
        ref={exitZoneRef}
        className="shrink-0"
        style={{
          backgroundColor: themeFor(currentPair[1]).bg,
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="flex justify-center px-4 pb-1 pt-2">
          <button
            type="button"
            onClick={handleExit}
            className={`min-h-[44px] cursor-pointer rounded-full border px-5 py-2.5 text-sm font-black backdrop-blur-sm transition-all active:scale-[0.97] ${
              pick !== null ? 'pointer-events-none opacity-60' : ''
            }`}
            style={{
              color: themeFor(currentPair[1]).text,
              borderColor: themeAlpha(themeFor(currentPair[1]).text, 0.4),
              backgroundColor: themeAlpha(themeFor(currentPair[1]).text, 0.2),
            }}
          >
            {picksMade <= 0
              ? 'Exit'
              : `Exit and keep ${picksMade} pick${picksMade === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>

      {/* The curtain: the winning song, full-screen. It
          mounts in the same commit as the advance it covers,
          laid out to match the expanded winner panel — the
          spacers replicate the header zone's and exit zone's
          measured heights, so the eyebrow and title sit at
          the very spot the winner's just settled, on the
          same album color. Then the whole sheet slides up
          and off, revealing the next pair standing beneath
          it. It swallows taps by standing in front of
          everything for the lift's duration. */}
      {curtain && (
        <div
          aria-hidden="true"
          className="sweep-curtain absolute inset-0 z-50 flex flex-col"
          style={{
            backgroundColor: themeFor(curtain.song).bg,
            transform: curtain.lifting
              ? 'translateY(-100%)'
              : 'translateY(0)',
            transition: curtain.lifting
              ? 'transform 400ms cubic-bezier(0.5, 0, 0.9, 0.4)'
              : 'none',
          }}
        >
          <div style={{ height: curtain.top }} />
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
            {/* The replica carries the cover too, in the
                same size and spot as the expanded winner
                panel's, plus a spacer where the panel's
                faded-out preview button still stands — so
                the title sits at the very spot the winner's
                settled, and nothing jumps when the curtain
                lifts. */}
            {coverFor(curtain.song) && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverFor(curtain.song) ?? undefined}
                  alt=""
                  draggable={false}
                  className="mb-4 w-auto shrink-0 rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.30)]"
                  style={{ height: 'min(12.5dvh, 136px)' }}
                />
              </>
            )}
            <span
              className="text-xs font-black uppercase tracking-[0.18em]"
              style={{
                color: themeAlpha(themeFor(curtain.song).text, 0.7),
              }}
            >
              {curtain.song.album} · {curtain.song.year}
            </span>
            <span
              className="mt-2 text-3xl font-black leading-tight sm:text-5xl"
              style={{ color: themeFor(curtain.song).text }}
            >
              {curtain.song.title}
            </span>
            <div aria-hidden="true" style={{ height: 76 }} />
          </div>
          <div style={{ height: curtain.bottom }} />
        </div>
      )}
    </div>
  );
}

/**
 * The deck's circular preview button (StepInstantSort's
 * DeckPreviewButton), carried over as-is: the verified
 * PREVIEW_MAP URL, the app-wide kill-all-audio convention so
 * only one preview ever plays at a time, and playback that
 * ends with the pair — the button is keyed by song and
 * unmounts on any pair change, and its cleanup pauses
 * whatever is playing. A song with no mapped preview renders
 * nothing (the map covers the full catalog).
 */
function SweepPreviewButton({ song }: { song: Song }) {
  const url = PREVIEW_MAP[song.id]?.previewUrl ?? null;
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // The global kill switch: another preview starting
  // anywhere in the app stops this one.
  useEffect(() => {
    const handleKillAudio = () => {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener('kill-all-audio', handleKillAudio);
    return () =>
      window.removeEventListener('kill-all-audio', handleKillAudio);
  }, []);

  // Unmount cleanup — the pair-change stop.
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  if (!url) return null;

  // The resting finish rides the song's theme: a wash and
  // border of the theme's text color at low alpha — the
  // white treatment on dark albums, a dark one on light
  // albums, so the button reads on both.
  const theme = themeFor(song);

  const togglePlay = async () => {
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    window.dispatchEvent(new Event('kill-all-audio'));
    try {
      setIsLoading(true);
      if (!audioRef.current) {
        audioRef.current = new Audio(url);
        audioRef.current.onended = () => setIsPlaying(false);
      }
      await audioRef.current.play();
      setIsPlaying(true);
    } catch {
      /* preview failed to load — stay silent */
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={togglePlay}
      title="Play 30s Preview"
      aria-label={
        isPlaying
          ? `Pause preview of ${song.title}`
          : `Play preview of ${song.title}`
      }
      className={`flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full border backdrop-blur-sm transition-all duration-200 active:scale-[0.95] ${
        isPlaying
          ? 'border-transparent bg-[#FFC72C] text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)]'
          : ''
      }`}
      style={
        isPlaying
          ? undefined
          : {
              color: theme.text,
              borderColor: themeAlpha(theme.text, 0.4),
              backgroundColor: themeAlpha(theme.text, 0.2),
            }
      }
    >
      {isLoading ? (
        <span className="block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : isPlaying ? (
        <span className="text-sm font-black leading-none tracking-tighter">
          ||
        </span>
      ) : (
        <span className="ml-0.5 text-lg font-black leading-none">
          ▶
        </span>
      )}
    </button>
  );
}
