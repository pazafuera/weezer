'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  ALBUMS_BY_ID,
  ALBUM_NAME_TO_ID,
  BSIDE_ORIGIN_ALBUM,
  Song,
} from '../data/constants';
import { PREVIEW_MAP } from '../data/previewMap';
import { SortingIncompleteNotice } from './SharedUI';
import type { TriageValue } from '../context/WeezerContext';

const SWEEP_STORE_KEY = 'weezer-sweep-cursors';

/** The cover treatment, shared with the deck's face-offs
 *  (Dec 6, 2026): the canonical album colors were tried
 *  as card fields and only some of them work, and every
 *  cropped-cover pass after them was sent back too —
 *  Mark's clarification settled the model: the FULL
 *  album cover in view, unstretched and uncropped, with
 *  the extra space around it filled by the cover's own
 *  artwork hazed out, the way a video fills the gaps
 *  beside a too-narrow frame. So every song stands on a
 *  neutral dark gray base with two layers of its own
 *  cover: a heavily blurred copy bleeding edge-to-edge
 *  under a neutral gray scrim (the haze), and the cover
 *  itself whole and sharp on top of it (SharpCover). The
 *  album reads through its artwork, not through a
 *  color. */
const CARD_GRAY = '#33373E';
/** The blurred fill's presence — the deck's value, tuned
 *  down in steps at Mark's playtests (0.62 → 0.50 →
 *  0.44), carried over to the haze. */
const GHOST_OPACITY = 0.44;

/** The haze itself — the deck's values: a strong blur,
 *  scaled up a quarter so the blur's soft falloff never
 *  thins out to the gray base at the frame's edges. */
const GHOST_BLUR = 'blur(28px)';
const GHOST_SCALE = 'scale(1.25)';

/** The neutral scrim over the cover — the deck's exact
 *  gradient: gray-black, lightest toward the zone's
 *  upper middle, deepening at the edges and across the
 *  center band where the title sits. */
const GHOST_SCRIM =
  'linear-gradient(to bottom, rgba(22,24,29,0.52), rgba(22,24,29,0.30) 32%, rgba(22,24,29,0.38) 55%, rgba(22,24,29,0.52))';

/** The song's album cover from the canonical registry —
 *  a B-side wears its ORIGIN album's cover. */
const coverFor = (song: Song): string | null => {
  const name = BSIDE_ORIGIN_ALBUM[song.id] ?? song.album;
  const id = ALBUM_NAME_TO_ID[name];
  return id ? (ALBUMS_BY_ID[id]?.cover ?? null) : null;
};

/** The hazy fill: the cover blurred out to fill whatever
 *  zone its host gives it (absolute inset-0 of that
 *  zone), with the neutral scrim laid over it — the
 *  "extended artwork" around the sharp cover. The host
 *  is responsible for being positioned (relative),
 *  clipping (overflow-hidden), and for standing its
 *  content above the fill. */
function GhostCover({ cover }: { cover: string | null }) {
  if (!cover) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{
          opacity: GHOST_OPACITY,
          filter: GHOST_BLUR,
          transform: GHOST_SCALE,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: GHOST_SCRIM }}
      />
    </>
  );
}

/** The cover itself, whole and sharp: the full artwork,
 *  never cropped, never stretched (object-contain inside
 *  its box), fully opaque, wearing the deck's rounded
 *  corners and a soft shadow — a real element standing
 *  in the half over its own haze. The caller sizes it
 *  through className. */
function SharpCover({
  cover,
  className,
}: {
  cover: string | null;
  className?: string;
}) {
  if (!cover) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={cover}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`pointer-events-none rounded-2xl object-contain shadow-[0_14px_30px_rgba(12,18,32,0.35)] ${className ?? ''}`}
    />
  );
}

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

/**
 * VIEWPORT STABILITY (Dec 6, 2026) — the takeover's height,
 * pinned in measured pixels. `100dvh` tracks mobile Safari's
 * dynamic viewport, which grows and shrinks as the browser
 * chrome shows and hides during swipe gestures — the sweep
 * resized mid-gesture, so the halves and the sharp covers
 * inside them breathed. The fix measures the visual viewport
 * once at mount and adopts a new height ONLY when the width
 * changes with it (rotation, a real window resize) — the
 * signature of a genuine geometry change. Height-only
 * resizes are chrome showing/hiding and are ignored.
 * Returns null until measured, so the caller can fall back
 * to its `100dvh` class for the first paint. (The deck's
 * copy of this hook lives in StepInstantSort.tsx.)
 */
function useStableViewportHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);
  const widthRef = useRef<number | null>(null);

  useEffect(() => {
    const measure = () => {
      const vv = window.visualViewport;
      return {
        w: vv ? vv.width : window.innerWidth,
        h: vv ? vv.height : window.innerHeight,
      };
    };
    const apply = () => {
      const m = measure();
      if (
        widthRef.current === null ||
        Math.abs(m.w - widthRef.current) > 1
      ) {
        widthRef.current = m.w;
        setHeight(m.h);
      }
    };
    apply();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', apply);
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    return () => {
      vv?.removeEventListener('resize', apply);
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
    };
  }, []);

  return height;
}

/**
 * SCROLL LOCK — while the takeover stands, the page behind
 * it must not scroll or rubber-band: html and body are held
 * at overflow hidden with overscroll suppressed, and both
 * are restored to whatever they were on unmount.
 */
function useScrollLock() {
  useEffect(() => {
    const body = document.body;
    const root = document.documentElement;
    const prev = {
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      rootOverflow: root.style.overflow,
      rootOverscroll: root.style.overscrollBehavior,
    };
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    root.style.overflow = 'hidden';
    root.style.overscrollBehavior = 'none';
    return () => {
      body.style.overflow = prev.bodyOverflow;
      body.style.overscrollBehavior = prev.bodyOverscroll;
      root.style.overflow = prev.rootOverflow;
      root.style.overscrollBehavior = prev.rootOverscroll;
    };
  }, []);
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

  // The takeover stands at a measured, pinned height and
  // the page behind it is scroll-locked for its whole life
  // (see the two hooks above) — a swipe can never resize
  // the sweep or scroll what's under it.
  const stableHeight = useStableViewportHeight();
  useScrollLock();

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
      className="fixed inset-x-0 top-0 z-40 flex h-[100dvh] flex-col overflow-hidden overscroll-none"
      style={{
        backgroundColor: CARD_GRAY,
        ...(stableHeight !== null ? { height: stableHeight } : {}),
      }}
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
        /* Face-off cover sizing — the deck's rule, mirrored:
           a half's square box is as tall as the half leaves
           it (half height less the 2rem in the calc), capped
           at 46vw; the curtain replica's box runs the same
           rule against its own container, whose py-4 already
           holds the 2rem, so the two land at the same size.
           On wide screens (sm up) both caps become a flat
           240px and each half centers its cover+title group
           (see the halves below) — at desktop widths the
           phone composition left the group hugging the left
           edge (Mark's Mac playtest, Dec 8, 2026). Below sm
           the rules are exactly the values the halves
           carried inline. */
        .sweep-faceoff-cover { height: min(calc(100% - 2rem), 46vw); }
        .sweep-curtain-cover { height: min(100%, 46vw); }
        @media (min-width: 640px) {
          .sweep-faceoff-cover { height: min(calc(100% - 2rem), 240px); }
          .sweep-curtain-cover { height: min(100%, 240px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .sweep-card-in { animation: none !important; }
          .sweep-curtain { transition: none !important; }
        }
      `}</style>

      {/* TOP ZONE — the compact sorting-incomplete banner and
          the slim header, standing on the sweep's gray base
          the way the deck's face-off header does. Its
          measured height is what the curtain's top spacer
          replicates. */}
      <div
        ref={topZoneRef}
        className="relative shrink-0"
        style={{
          backgroundColor: CARD_GRAY,
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        }}
      >
        <div className="relative">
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
            <span className="text-xs font-black uppercase tracking-[0.18em] text-white/70">
              Matchup {round} of {totalRounds}
            </span>
            <h2 className="mt-1 text-xl font-black leading-tight text-white sm:text-2xl">
              Which {bucketTitle} is Better?
            </h2>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full bg-[#FFC72C] transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* THE TWO HALVES — each wears its song's cover
          treatment (the half IS the cover's zone: its
          artwork hazed edge-to-edge). Inside, the half is
          a horizontal composition (Dec 8, 2026, owner's
          redesign — the centered title / cover / button
          stack this replaced first clipped, then only fit
          by shrinking everything): the sharp cover stands
          at the LEFT, square, sized by the half's height
          and capped at 46vw, with the preview button
          overlaid on its bottom-right corner; the title
          takes the column to its right, vertically
          centered, and may wrap there — it is never
          truncated and nothing stacks, so there is no
          vertical budget left to blow. On wide screens
          (sm up) the cover is capped at 240px and the
          cover+title group centers in the half instead —
          at desktop widths the phone composition left the
          group hugging the left edge (Mark's Mac playtest,
          Dec 8, 2026). */}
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
          return (
            <div
              key={song.id}
              onClick={() => handlePick(idx as 0 | 1)}
              onKeyDown={(e) => handleCardKeyDown(e, idx as 0 | 1)}
              role="button"
              tabIndex={0}
              aria-label={`${song.title} — ${song.album}`}
              className="relative flex min-h-0 cursor-pointer flex-row items-center gap-4 overflow-hidden px-4 text-left outline-none focus-visible:shadow-[inset_0_0_0_3px_rgba(255,255,255,0.9)] sm:justify-center"
              style={{
                backgroundColor: CARD_GRAY,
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
              {/* The half IS the cover's zone: its own
                  artwork hazes the half edge-to-edge. The
                  composition is horizontal — the sharp
                  cover at the left, the title in the column
                  beside it — because the cover names the
                  album, so no text line has to. The cover
                  box is square, as tall as the half leaves
                  it (its height is the half's height less
                  2rem, capped at 46vw so the title column
                  always keeps its floor); the artwork
                  inside is whole and unstretched. The half
                  carries NO vertical padding — the 2rem
                  lives in the cover's height calc — because
                  the pick collapse (flex-grow to 0) floors
                  at the half's own vertical padding: with
                  py-4 the deck's loser stalled at exactly
                  32pt and faded out over the white deck
                  root as a white band (Dec 8, 2026); here
                  the sweep's gray root only hid the same
                  stall as a flat strip. */}
              <GhostCover cover={coverFor(song)} />
              <div
                className="sweep-faceoff-cover relative shrink-0"
                style={{ aspectRatio: '1 / 1' }}
              >
                <SharpCover
                  cover={coverFor(song)}
                  className="h-full w-full"
                />
                {/* The preview rides ON the cover — one per
                    song, so the fan can listen before
                    picking — overlaid at the cover's
                    bottom-right corner instead of stacked
                    under it. It fades out the moment a pick
                    starts so the winner's beat is
                    cover-and-title only, matching the
                    curtain that follows it. Its wrapper
                    stops the tap's propagation, so pressing
                    play can never register as a pick. */}
                <div
                  className="absolute bottom-2 right-2"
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
              <span className="relative min-w-0 flex-1 text-3xl font-black leading-tight text-white sm:flex-none sm:max-w-md sm:text-4xl">
                {song.title}
              </span>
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
          className={`pointer-events-none absolute inset-x-0 top-1/2 z-[5] h-[2px] -translate-y-1/2 bg-white/30 transition-opacity duration-[480ms] ${
            pick !== null ? 'opacity-0' : ''
          }`}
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
          gray base, above the safe area, where no browser
          chrome can cover it. */}
      <div
        ref={exitZoneRef}
        className="relative shrink-0"
        style={{
          backgroundColor: CARD_GRAY,
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="relative flex justify-center px-4 pb-1 pt-2">
          <button
            type="button"
            onClick={handleExit}
            className={`min-h-[44px] cursor-pointer rounded-full border px-5 py-2.5 text-sm font-black backdrop-blur-sm transition-all active:scale-[0.97] ${
              pick !== null ? 'pointer-events-none opacity-60' : ''
            }`}
            style={{
              color: '#FFFFFF',
              borderColor: 'rgba(255,255,255,0.4)',
              backgroundColor: 'rgba(255,255,255,0.2)',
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
          measured heights, so the title sits at
          the very spot the winner's just settled, on the
          same cover treatment. Then the whole sheet
          slides up and off, revealing the next pair
          standing beneath it. It swallows taps by standing
          in front of everything for the lift's duration. */}
      {curtain && (
        <div
          aria-hidden="true"
          className="sweep-curtain absolute inset-0 z-50 flex flex-col"
          style={{
            backgroundColor: CARD_GRAY,
            transform: curtain.lifting
              ? 'translateY(-100%)'
              : 'translateY(0)',
            transition: curtain.lifting
              ? 'transform 400ms cubic-bezier(0.5, 0, 0.9, 0.4)'
              : 'none',
          }}
        >
          <div className="relative" style={{ height: curtain.top }} />
          {/* The replica's treatment fills the same zone
              the expanded winner panel's fills — the whole
              area between the two spacers — and its
              composition is the winner's, built the same
              way: the sharp cover at the left in the same
              square box (same height rule, so it lands at
              the same size), the title in the column beside
              it. The preview button is not replicated — the
              live winner's has faded out by the time the
              curtain stands, and being overlaid on the
              cover it leaves no geometry behind. So the
              cover and title sit at the very spots the
              winner's settled, and nothing jumps when the
              curtain lifts. */}
          <div className="relative flex min-h-0 flex-1 flex-row items-center gap-4 overflow-hidden px-4 py-4 text-left sm:justify-center">
            <GhostCover cover={coverFor(curtain.song)} />
            <div
              className="sweep-curtain-cover relative shrink-0"
              style={{ aspectRatio: '1 / 1' }}
            >
              <SharpCover
                cover={coverFor(curtain.song)}
                className="h-full w-full"
              />
            </div>
            <span className="relative min-w-0 flex-1 text-3xl font-black leading-tight text-white sm:flex-none sm:max-w-md sm:text-4xl">
              {curtain.song.title}
            </span>
          </div>
          <div className="relative" style={{ height: curtain.bottom }} />
        </div>
      )}
    </div>
  );
}

/**
 * The deck's circular preview button (StepInstantSort's
 * DeckPreviewButton) in the sweep's finish: the same
 * verified PREVIEW_MAP URL, the app-wide kill-all-audio
 * convention so only one preview ever plays at a time,
 * and playback that ends with the pair — the button is
 * keyed by song and unmounts on any pair change, and its
 * cleanup pauses whatever is playing. Its resting finish
 * is the deck's white circle rung up (stronger fill, full
 * ring, a lift shadow) so it reads clearly on the hazy
 * fill. One renders inside EACH half — both songs can be
 * heard before the pick — and the half's wrapper stops
 * the tap's propagation, so pressing play never registers
 * as a pick. A song with no mapped preview renders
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
      className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border backdrop-blur-sm transition-all duration-200 active:scale-[0.95] ${
        isPlaying
          ? 'border-transparent bg-[#FFC72C] text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)]'
          : 'shadow-[0_6px_16px_rgba(12,18,32,0.30)]'
      }`}
      style={
        isPlaying
          ? undefined
          : {
              // The deck's white finish, rung up a notch —
              // a stronger fill and a full ring — so the
              // button reads clearly against the hazy
              // fill behind it and is never missed.
              color: '#FFFFFF',
              borderColor: 'rgba(255,255,255,0.55)',
              backgroundColor: 'rgba(255,255,255,0.25)',
            }
      }
    >
      {isLoading ? (
        <span className="block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : isPlaying ? (
        <span className="text-xs font-black leading-none tracking-tighter">
          ||
        </span>
      ) : (
        <span className="ml-0.5 text-sm font-black leading-none">
          ▶
        </span>
      )}
    </button>
  );
}
