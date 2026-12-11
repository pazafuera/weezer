'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  useWeezer,
  isRealBucket,
  countCategorizedSongs,
} from '../context/WeezerContext';
import type { TriageValue } from '../context/WeezerContext';
import {
  FULL_SONG_POOL,
  SINGLE_SONG_IDS,
} from '../data/constants';
import { CARD_GRAY, GhostCover, RankChip, coverFor, coverForAlbum } from './SharedUI';
import type { BucketType, Song } from '../data/constants';
import { reconcileMasterList } from '../../utils/rankingUtils';
import { PREVIEW_MAP } from '../data/previewMap';
import {
  loadSortPath,
  saveSortPath,
  CASUAL_SONG_IDS,
} from '../lib/sortPath';
import type { SortPath } from '../lib/sortPath';
import { SortPathPicker } from './Step1Triage';
import { trackAnalytics } from '../lib/analytics';
import {
  deriveInsightFacts,
  getEligibleInsights,
  isTopSongsSnapshot,
} from '../lib/instantInsights';
import type { Insight, InsightFacts } from '../lib/instantInsights';
import {
  PAYOFF_SHARE_FILENAME,
  PayoffShareCardVisual,
} from './shareables/PayoffShareCard';
import { exportNodeAsPng } from './shareables/exportImage';

/**
 * Instant Sort — the full-screen sorting deck. Since the
 * Dec 9, 2026 unification it is the ONE sorting experience
 * for every fan: fresh sorters land in it from the homepage
 * CTA (the 'instant' step), and every route that used to
 * send a fan to the legacy triage — orientation's Start
 * Sorting, the dashboard, the ?step=triage deep link —
 * lands here too (the 'triage' step renders this same deck,
 * with the path-picker gate riding along for fresh
 * arrivals). The deck derives its queue and its rhythm
 * from whatever sorting state already exists (see
 * deriveDeckPlan): a fresh fan gets the Blue + Pinkerton
 * opening exactly as before; a returning fan resumes
 * mid-sort, in the phase and stint their absolute dealt
 * count has earned. The deck IS the sort — verdicts
 * write through setSongBucket exactly as a triage answer does,
 * and face-off wins reorder the master list through the same
 * commitEdit funnel (syncRankingsToDatabase).
 *
 * The step renders as a fixed full-viewport overlay (z-40:
 * over the shell's header and footer, under its z-50 drawer
 * and claim prompts) whose surfaces fill the screen edge to
 * edge — one gray field with the song's album cover standing
 * in the content zone on song and face-off cards, white on
 * the payoff —
 * with safe-area insets only where content
 * meets the notch or home indicator; a quiet ✕ in the deck
 * header exits to the dashboard.
 *
 * Scope opens at the Blue Album + Pinkerton (20 songs, dealt
 * alternating albums in track order). Face-offs interrupt
 * after every 5 verdicts; two closing face-offs settle the
 * top when the 20 are dealt, then the payoff offers the full
 * catalog ("Sort more songs"), the trivia game, and — once
 * the fan has ranked anything at all — a shareable poster of
 * the tranche (the shareables family's Blue vs Pinkerton
 * card, exported through its usual path). The payoff's
 * full list is where the order gets sharp: every row drags
 * (a pointer-based reorder — the dragged row lifts into a
 * floating card that follows the finger while the siblings
 * slide to open the gap, and the drop commits once through
 * the same syncRankingsToDatabase funnel the face-off wins
 * use). Copy is labels,
 * titles, and results only — nothing narrates the mechanics.
 *
 * The one voice in the deck is the live insight ticker
 * (app/lib/instantInsights.ts): one observation at a time as a
 * line of light text under the progress bar on song cards —
 * movement, milestones, taste discoveries, and the state of
 * the crown. It speaks at playing rhythm, not on a timer: a
 * commentary rides the card after every fifth verdict, and
 * sooner when a pick uncovers something interesting, and
 * each one lives for exactly that card. It replaced the
 * top-so-far card; face-offs and the payoff stay clean.
 *
 * The widened deck takes breaks the first 20 never needed.
 * Milestone cards — an album finished, a count checkpoint
 * (every 20 from 40 to 200) — interrupt as full-screen
 * beats with the freshest insight riding along, because at
 * 218 scope the ticker alone is too easy to miss. Cards
 * never land back to back: an album that finishes within
 * 10 verdicts of the last card is held, then served once
 * the gap has passed — one album per card, however many
 * are waiting. And every
 * second widened face-off stops settling neighbors and
 * calibrates the newest verdict instead: the song just
 * rated against an established song near the seat it
 * landed in, so new tranches keep sharpening the order
 * the earlier ones built.
 *
 * Setlist games share the milestones' pacing: when a
 * bucket grows past its size threshold (Bangers 8,
 * Slaps 12, Mids 16, then every that-many more), five of
 * its highest seats are dealt as a concert problem —
 * cut one to the bucket's bottom, or give one the encore
 * and the bucket's top, the framings alternating down
 * the sort. The picks are real refinement, committed
 * through the same reorder path as the drag lists; the
 * game is a break that leaves the ranking sharper than
 * it found it.
 *
 * Card changes are entrances, not cuts: a new song or
 * face-off slides forward into place, milestones rise
 * gently, and the payoff rises a touch slower — arriving
 * somewhere rather than being swapped in. Each animated
 * element is keyed by its card's identity, so an entrance
 * plays exactly once per card and never replays on a
 * re-render of the same one; the progress header and the
 * ticker slot never move. Reduced motion turns every
 * entrance off, back to instant swaps.
 *
 * A verdict is an exit before it is an entrance: the
 * tapped card leaves the way the song deserves — a
 * Banger rises with a gold flash, Trash drops away,
 * Skip flicks off fast — and only then does the next
 * card slide in. The write commits on the tap itself,
 * exactly as a face-off pick does; the exit just holds
 * the stage a beat before the advance.
 */

const BLUE_ALBUM = 'The Blue Album';
const PINKERTON = 'Pinkerton';

/** The universal song-card treatment (Dec 6, 2026): the
 *  canonical album colors were tried as card fields and
 *  only some of them work — Pinkerton's indigo yes,
 *  Maladroit's mustard and the Green Album's lime no. A
 *  blue field with the cover ghosted over it full-bleed
 *  was tried next, and Mark's playtests sent that back
 *  too: the bleed blew the square artwork up to an
 *  extreme crop, and every framing/opacity pass after it
 *  was still a cropped cover. Mark's clarification
 *  settled the model: the FULL album cover in view,
 *  unstretched and uncropped — and the extra space
 *  around it filled with the cover's own artwork hazed
 *  out, the way a video fills the gaps beside a too-
 *  narrow frame. So every song now stands on a neutral
 *  dark gray base with two layers of its own cover: a
 *  heavily blurred copy bleeding edge-to-edge under a
 *  neutral gray scrim (the haze), and the cover itself
 *  whole and sharp on top of it (SharpCover), a real
 *  element in the content area. The album reads through
 *  its artwork, not through a color.
 *  ALBUM_COLORS still drives other surfaces of the app
 *  (and the payoff's balance bar, which is labeled data)
 *  — just not card fields here. The treatment itself
 *  (CARD_GRAY, GhostCover, coverFor) lives in SharedUI
 *  since Dec 8, 2026, shared with the ranking pages;
 *  the deck imports it from there. */
/** The cover itself, whole and sharp: the full artwork,
 *  never cropped, never stretched (object-contain inside
 *  its box), fully opaque, wearing the deck's rounded
 *  corners and a soft shadow — a real element standing
 *  in the content area over its own haze. The caller
 *  sizes it through className; it shrinks before the
 *  title ever does. */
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

const blueSongs = FULL_SONG_POOL.filter((s) => s.album === BLUE_ALBUM);
const pinkertonSongs = FULL_SONG_POOL.filter(
  (s) => s.album === PINKERTON
);

/** The opening deck: Blue 1, Pinkerton 1, Blue 2, Pinkerton 2… */
const DUO_DECK: Song[] = [];
for (let i = 0; i < Math.max(blueSongs.length, pinkertonSongs.length); i++) {
  if (blueSongs[i]) DUO_DECK.push(blueSongs[i]);
  if (pinkertonSongs[i]) DUO_DECK.push(pinkertonSongs[i]);
}
const DUO_IDS = new Set(DUO_DECK.map((s) => s.id));

/** The full catalog in the triage sections order (Blue →
 *  Pinkerton → the Singles → remaining albums in catalog
 *  order) — the same order Step1Triage's deck walks. */
const FULL_ORDER: Song[] = (() => {
  const frontIds = new Set<string>(
    [...blueSongs, ...pinkertonSongs].map((s) => s.id)
  );
  const singles = FULL_SONG_POOL.filter(
    (s) => !frontIds.has(s.id) && SINGLE_SONG_IDS.has(s.id)
  );
  const shown = new Set<string>([
    ...Array.from(frontIds),
    ...singles.map((s) => s.id),
  ]);
  const albumsGrouped = Array.from(
    new Set(FULL_SONG_POOL.map((s) => s.album))
  );
  const rest = albumsGrouped
    .filter((a) => a !== BLUE_ALBUM && a !== PINKERTON)
    .flatMap((album) =>
      FULL_SONG_POOL.filter((s) => s.album === album && !shown.has(s.id))
    );
  return [...blueSongs, ...pinkertonSongs, ...singles, ...rest];
})();

/** The deck header's counter and progress values. The
 *  opening phase reports the plain counts. The widened
 *  phase counts only the current stint — the run of songs
 *  to the next checkpoint — instead of the whole catalog:
 *  checkpoints land every 20 verdicts past the opening 20,
 *  so the overall ordinal folds into its stint purely
 *  arithmetically, with no stored state (a returning user
 *  resumes mid-stint and the counts are already right).
 *  The bar follows the ordinal in the widened phase, so
 *  the last card of a stint stands at a full bar just
 *  before its verdict serves the checkpoint card. */
const headerCounts = (
  ordinal: number,
  dealt: number,
  total: number,
  widened: boolean
): { label: string; progress: number } => {
  if (!widened) {
    return {
      label: `Song ${ordinal} of ${total}`,
      progress: total > 0 ? Math.round((dealt / total) * 100) : 0,
    };
  }
  const opening = DUO_DECK.length;
  const stintStart = Math.max(
    0,
    opening + 20 * Math.floor((ordinal - 1 - opening) / 20)
  );
  const stintEnd = Math.min(stintStart + 20, total);
  const stintSize = stintEnd - stintStart;
  const stintPosition = ordinal - stintStart;
  return {
    label: `Song ${stintPosition} of ${stintSize}`,
    progress:
      stintSize > 0 ? Math.round((stintPosition / stintSize) * 100) : 0,
  };
};

const VERDICTS: {
  bucket: TriageValue;
  label: string;
  emoji: string;
  descriptor: string;
}[] = [
  { bucket: 'banger', label: 'Banger', emoji: '🤘', descriptor: 'all-timer' },
  { bucket: 'slaps', label: 'Slaps', emoji: '👌', descriptor: 'turn it up' },
  { bucket: 'mid', label: 'Mid', emoji: '🫤', descriptor: "it's fine" },
  { bucket: 'skip', label: 'Skip', emoji: '⏭️', descriptor: 'pass' },
  { bucket: 'trash', label: 'Trash', emoji: '🗑️', descriptor: 'never again' },
  {
    bucket: 'unknown',
    label: "Don't Know It",
    emoji: '🤷',
    descriptor: 'never heard it',
  },
];

/** How long the verdict's flip exit holds the stage —
 *  the flip's full run in runVerdictExit below. The
 *  overlay (and the input guard) live exactly this long,
 *  and the final verdict's finish defers by it too. */
const FLIP_EXIT_MS = 340;

/** How long a verdict's exit holds the stage. */
function verdictExitMs(): number {
  return FLIP_EXIT_MS;
}

/** Tailwind's sm breakpoint, read live at verdict time:
 *  at this width and up the deck stands on a desktop-width
 *  stage, where the flip is too much (Mark's Mac playtest,
 *  Dec 8, 2026) — the verdict advance there takes the
 *  deck's calm entrance instead. Read per verdict, so a
 *  window resized mid-sort gets the treatment its current
 *  width calls for. */
function isWideViewport(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(min-width: 640px)').matches
  );
}

/**
 * The verdict exit, driven by the Web Animations API:
 * the tapped card's snapshot flips edge-on — rotateY to
 * 90° with a slight shrink — easing in and fading over
 * the last stretch, while the screen it reveals flips in
 * beneath it (the instant-flip-in class, keyed by the
 * flipEntranceKey latch). No box-shadow is ever animated
 * (paint-expensive on phones). The exiting unit is handed
 * to the GPU (will-change + a translateZ(0) base) for the
 * exit's duration. It runs on the verdict overlay's body
 * (the tapped card's snapshot), started by the overlay's
 * mount effect alongside the unmount timer, so the two
 * never drift apart.
 */
function runVerdictExit(el: HTMLElement): void {
  el.style.willChange = 'transform';
  el.style.transform = 'translateZ(0)';
  el.animate(
    [
      { transform: 'perspective(900px) rotateY(0deg) scale(1)' },
      { transform: 'perspective(900px) rotateY(90deg) scale(0.94)' },
    ],
    { duration: FLIP_EXIT_MS, easing: 'ease-in', fill: 'forwards' }
  );
  el.animate(
    [
      { opacity: '1' },
      { opacity: '1', offset: 0.6 },
      { opacity: '0' },
    ],
    { duration: FLIP_EXIT_MS, easing: 'linear', fill: 'forwards' }
  );
}

type Card =
  | { kind: 'song'; song: Song }
  | { kind: 'faceoff'; a: Song; b: Song; closing: boolean }
  | { kind: 'milestone'; milestone: MilestoneData }
  | { kind: 'setlist'; game: SetlistGameData }
  | { kind: 'payoff' };

/** A widened-phase milestone beat: an album completed or a
 *  count checkpoint crossed. A card carrying `albums`
 *  stands on the card's gray field (the first album's
 *  cover in a band under the headline); a checkpoint-only
 *  card stands on the deck's pale-blue home field instead. */
interface MilestoneData {
  id: string;
  headline: string;
  /** The checkpoint-only card's sub-line. On an album
   *  card the tallies are computed live by the card (they
   *  must follow re-bucketing edits), so this is empty. */
  sub: string;
  /** The one album this card celebrates — empty on a
   *  checkpoint-only card. One album per card (Mark's
   *  ruling, 2026-12-08): when several albums are due
   *  together, the rest queue in heldAlbumsRef for cards
   *  of their own. The card renders the album's section:
   *  fun facts, the live tally line, and the album's
   *  songs with editable buckets. */
  albums: string[];
  /** The count checkpoint this card marks (40/60/…/200),
   *  or null on an album card — the two never combine: a
   *  checkpoint crossed on an album card's verdict is
   *  consumed silently instead. Checkpoint cards show the
   *  fan's ranking as a paginated drag list. */
  checkpoint: number | null;
  /** The freshest eligible insight at trigger time, shown
   *  above the buttons — the can't-miss surface for it. */
  insightText: string | null;
}

/** Total-sorted counts that earn a checkpoint card —
 *  every 20 verdicts through the widened phase, with the
 *  payoff at 20 anchoring the rhythm. (218 is the deck's
 *  finish, not a checkpoint.) */
const CHECKPOINTS = [40, 60, 80, 100, 120, 140, 160, 180, 200];

/** The anti-clump rule: no two milestone cards land within
 *  this many verdicts of each other. An album that finishes
 *  inside the window is held — served once the gap has
 *  passed, one album per card. Checkpoints themselves are
 *  never held. */
const MIN_MILESTONE_GAP = 10;

/** The buckets a setlist game can deal from — the three a
 *  fan actually argues about. Skip and Trash never deal. */
type SetlistBucket = 'banger' | 'slaps' | 'mid';

/** A setlist game, dealt and ready to serve: five songs
 *  from one bucket, highest-seated first, and the framing
 *  this serving carries — the framings strictly alternate
 *  across the whole sort (odd games cut, even games give
 *  the encore). */
interface SetlistGameData {
  id: string;
  bucket: SetlistBucket;
  framing: 'cut' | 'encore';
  songs: Song[];
}

/** When a bucket earns a setlist game: the first game at
 *  `first` songs in the bucket, then another every `step`
 *  more. Counts are the live tallies over the whole
 *  catalog — the opening 20's verdicts included — so a fan
 *  who widens already past a threshold is owed the game
 *  early in the widened phase. */
const SETLIST_RULES: {
  bucket: SetlistBucket;
  first: number;
  step: number;
}[] = [
  { bucket: 'banger', first: 8, step: 8 },
  { bucket: 'slaps', first: 12, step: 12 },
  { bucket: 'mid', first: 16, step: 16 },
];

/** An album completion, captured at the verdict that
 *  finished it: just the album's name. The card computes
 *  its tallies live from the triage map — a held album's
 *  numbers stay true while it waits, and the card's own
 *  re-bucketing edits move them in place. */
interface AlbumFinish {
  album: string;
}

/** The album-complete sub-line's bucket tallies, in bucket
 *  order — only buckets the fan actually used appear. */
const ALBUM_COUNT_LINES: {
  bucket: TriageValue;
  one: string;
  many: string;
}[] = [
  { bucket: 'banger', one: 'Banger', many: 'Bangers' },
  { bucket: 'slaps', one: 'Slaps', many: 'Slaps' },
  { bucket: 'mid', one: 'Mid', many: 'Mids' },
  { bucket: 'skip', one: 'Skip', many: 'Skips' },
  { bucket: 'trash', one: 'Trash', many: 'Trash' },
  { bucket: 'unknown', one: "Don't Know It", many: "Don't Know It" },
];

/** An album's bucket-tally line over a triage map, in the
 *  same format the milestone sub-line has always used —
 *  computed live by the album card so its own re-bucketing
 *  edits move the numbers in place. */
const albumTallyLine = (
  album: string,
  map: Record<string, TriageValue>
): string => {
  const albumSongs = FULL_SONG_POOL.filter((s) => s.album === album);
  const parts: string[] = [];
  for (const line of ALBUM_COUNT_LINES) {
    const count = albumSongs.filter(
      (s) => map[s.id] === line.bucket
    ).length;
    if (count > 0) {
      parts.push(`${count} ${count === 1 ? line.one : line.many}`);
    }
  }
  return parts.join(' · ');
};

/** The album's songs in the fan's current order: ranked
 *  songs in ranking order first, then the Don't Know It
 *  songs (never in the ranking) in catalog order. */
const albumSongsInOrder = (
  album: string,
  ranked: Song[],
  map: Record<string, TriageValue>
): Song[] => {
  const rankedPart = ranked.filter((s) => s.album === album);
  const seen = new Set(rankedPart.map((s) => s.id));
  const rest = FULL_SONG_POOL.filter(
    (s) => s.album === album && !seen.has(s.id) && map[s.id] !== undefined
  );
  return [...rankedPart, ...rest];
};

/** Album standings over a ranking: each started album's
 *  rank (1-based) by the average position of its ranked
 *  songs — the album whose songs sit highest on average
 *  stands first. Albums with no ranked songs don't stand. */
const albumStandings = (ranked: Song[]): Map<string, number> => {
  const sums = new Map<string, { sum: number; n: number }>();
  ranked.forEach((song, i) => {
    const entry = sums.get(song.album) ?? { sum: 0, n: 0 };
    entry.sum += i + 1;
    entry.n += 1;
    sums.set(song.album, entry);
  });
  const ordered = Array.from(sums.entries())
    .map(([album, e]) => ({ album, avg: e.sum / e.n }))
    .sort((a, b) => a.avg - b.avg);
  const out = new Map<string, number>();
  ordered.forEach((e, i) => out.set(e.album, i + 1));
  return out;
};

/** Where the community puts an album: the median standing
 *  of the album across the cached community rankings,
 *  computed with the same average-position method as the
 *  fan's own standing. Null when the community data isn't
 *  loaded or too few fans have ranked the album — the
 *  album card then simply skips the line. */
const communityAlbumRank = (
  album: string,
  lists: Song[][],
  maps: Record<string, TriageValue>[],
  loaded: boolean
): number | null => {
  if (!loaded || lists.length === 0) return null;
  const ranks: number[] = [];
  lists.forEach((list, i) => {
    const map = maps[i];
    if (!map) return;
    const ranked = list.filter((s) => isRealBucket(map[s.id]));
    const standing = albumStandings(ranked).get(album);
    if (standing !== undefined) ranks.push(standing);
  });
  if (ranks.length < 8) return null;
  ranks.sort((a, b) => a - b);
  return ranks[Math.floor(ranks.length / 2)];
};

/** The album card's fun facts — at most two lines, and
 *  only lines the data supports: the album's standing in
 *  the fan's own sort, the community's standing when the
 *  cached community data can speak to it, and the fan's
 *  top song from the album. */
const albumFacts = (
  album: string,
  ranked: Song[],
  lists: Song[][],
  maps: Record<string, TriageValue>[],
  loaded: boolean
): string[] => {
  const lines: string[] = [];
  const standing = albumStandings(ranked).get(album);
  if (standing !== undefined) {
    lines.push(`Your #${standing} album so far.`);
  }
  const community = communityAlbumRank(album, lists, maps, loaded);
  if (community !== null) {
    lines.push(`Most fans rank it #${community}.`);
  }
  const top = ranked.find((s) => s.album === album);
  if (top) {
    lines.push(`Top song: ${top.title}.`);
  }
  return lines.slice(0, 2);
};

/** The album card's bucket chips — one flat tint per
 *  bucket, in the refine surfaces' pastel idiom. */
const BUCKET_CHIP_CLASS: Record<TriageValue, string> = {
  banger: 'bg-amber-100 text-amber-800',
  slaps: 'bg-emerald-100 text-emerald-800',
  mid: 'bg-slate-200 text-slate-600',
  skip: 'bg-orange-100 text-orange-700',
  trash: 'bg-rose-100 text-rose-700',
  unknown: 'bg-slate-100 text-slate-500',
};

const pairKey = (a: string, b: string): string =>
  a < b ? `${a}|${b}` : `${b}|${a}`;

/**
 * VIEWPORT STABILITY (Dec 6, 2026) — the overlay's height,
 * pinned in measured pixels. `100dvh` tracks mobile Safari's
 * dynamic viewport, which grows and shrinks as the browser
 * chrome shows and hides during swipe gestures — the deck
 * resized mid-gesture, so the verdict sheet drifted and the
 * flex-sized sharp cover breathed. The fix measures the
 * visual viewport once at mount and adopts a new height
 * ONLY when the width changes with it (rotation, a real
 * window resize) — the signature of a genuine geometry
 * change. Height-only resizes are chrome showing/hiding and
 * are ignored, so nothing in the overlay ever moves because
 * the browser's bars did. Returns null until measured, so
 * the caller can fall back to its `100dvh` class for the
 * first paint.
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
 * SCROLL LOCK — while the overlay stands, the page behind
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

/** Every album in the catalog, in catalog order — the
 *  order Step1Triage groups its sections in, reused for
 *  the albums-path deal order and the path picker. */
const ALBUM_GROUPS: string[] = Array.from(
  new Set(FULL_SONG_POOL.map((s) => s.album))
);

/** The deck's plan: what it deals, in what order, and
 *  which rhythm it keeps. Derived fresh from the fan's
 *  existing state (triage map + stored sort path) at
 *  mount — this derivation IS the unification (Dec 9,
 *  2026): one deck, and whatever sorting already exists
 *  simply becomes the deck's starting position.
 *
 *  - `phase` — 'opening' is the first-20 experience (the
 *    duo tranche, closing face-offs, the payoff); 'wide'
 *    is the widened rhythm (milestones, checkpoints,
 *    setlist games, calibration face-offs). The boundary
 *    is the ABSOLUTE categorized count: under 20 opens,
 *    20 and over resumes wide — so a fan at 47 lands in
 *    the 41–60 stint with the next checkpoint at 60,
 *    exactly as if they had dealt those songs here.
 *  - `dealList` — the ordered queue: the duo interleave
 *    for the default opening, FULL_ORDER once widened,
 *    or the stored path's scope in the legacy sections
 *    order (the same order Step1Triage's sections walk).
 *  - `scopeIds` — the set rankedInScope filters by; null
 *    is the whole catalog.
 *  - `scopedPath` — the deal list is a stored path's
 *    scope (albums / casual). Its completion finishes
 *    through the seam instead of widening, and its
 *    payoff's "Sort more songs" keeps dealing the scope.
 *  - `isDuoScope` — the deal list is the Blue + Pinkerton
 *    tranche itself, the payoff's home scope. */
interface DeckPlan {
  phase: 'opening' | 'wide';
  dealList: Song[];
  scopeIds: Set<string> | null;
  scopedPath: boolean;
  isDuoScope: boolean;
}

const idsOf = (songs: Song[]): Set<string> =>
  new Set(songs.map((s) => s.id));

const sameIdSet = (a: Set<string>, b: Set<string>): boolean =>
  a.size === b.size && Array.from(a).every((id) => b.has(id));

/** A stored path's deal order, in the legacy sections
 *  order — Step1Triage's own construction, not a parallel
 *  one: casual is the recognition-first front of the
 *  catalog (Blue → Pinkerton → the Singles, which is
 *  FULL_ORDER filtered to the casual set, since FULL_ORDER
 *  already fronts exactly those blocks); an albums path
 *  is one block per chosen album in catalog order, every
 *  song of the album in pool order, singles included. */
function scopedDealList(path: SortPath): Song[] {
  if (path.kind === 'casual') {
    return FULL_ORDER.filter((s) => CASUAL_SONG_IDS.has(s.id));
  }
  if (path.kind !== 'albums') return [];
  const chosen = path.albums;
  return ALBUM_GROUPS.filter((a) => chosen.includes(a)).flatMap(
    (album) => FULL_SONG_POOL.filter((s) => s.album === album)
  );
}

/** Derive the deck's plan from the fan's state as the
 *  legacy flow would see it. A fan with nothing
 *  categorized and no stored path gets today's fresh
 *  behavior untouched: the duo opening, the payoff at
 *  the duo's completion, then the widen. */
function deriveDeckPlan(
  map: Record<string, TriageValue>,
  path: SortPath | null,
  jumpAlbum: string | null
): DeckPlan {
  const absDealt = countCategorizedSongs(map);
  let plan: DeckPlan;
  if (path && (path.kind === 'albums' || path.kind === 'casual')) {
    const dealList = scopedDealList(path);
    const scopeIds = idsOf(dealList);
    plan = {
      phase: absDealt >= DUO_DECK.length ? 'wide' : 'opening',
      dealList,
      scopeIds,
      scopedPath: true,
      isDuoScope: sameIdSet(scopeIds, DUO_IDS),
    };
  } else if (
    path?.kind === 'all' &&
    DUO_DECK.every((s) => map[s.id] !== undefined)
  ) {
    plan = {
      phase: 'wide',
      dealList: FULL_ORDER,
      scopeIds: null,
      scopedPath: false,
      isDuoScope: false,
    };
  } else if (
    DUO_DECK.every((s) => map[s.id] !== undefined) &&
    absDealt > DUO_DECK.length
  ) {
    // Sorted past the tranche with no stored path — a
    // legacy sort from before paths existed, resumed:
    // the payoff's moment has passed, so the deck resumes
    // directly in the widened mode over the whole
    // catalog, keyed off the absolute count like every
    // other resumption.
    plan = {
      phase: 'wide',
      dealList: FULL_ORDER,
      scopeIds: null,
      scopedPath: false,
      isDuoScope: false,
    };
  } else {
    // The default flow: the duo opening — also its rest
    // state when the duo stands complete with no 'all'
    // path stored (the deal list is exhausted and the
    // payoff is the card, exactly as the deck has always
    // opened for that fan).
    plan = {
      phase: 'opening',
      dealList: DUO_DECK,
      scopeIds: DUO_IDS,
      scopedPath: false,
      isDuoScope: true,
    };
  }
  // The dashboard's album jump (the 'weezer-triage-jump-
  // album' stash StepGarage2 sets before navigating
  // here): start the queue at the jumped album's first
  // undealt song, the rest of the order wrapping behind
  // it. The duo interleave is exempt — its albums are
  // woven together by design, and the jump's album is
  // dealt inside it in turn.
  if (jumpAlbum && plan.dealList !== DUO_DECK) {
    const at = plan.dealList.findIndex(
      (s) => s.album === jumpAlbum && map[s.id] === undefined
    );
    if (at > 0) {
      plan = {
        ...plan,
        dealList: [
          ...plan.dealList.slice(at),
          ...plan.dealList.slice(0, at),
        ],
      };
    }
  }
  return plan;
}

/** The card a plan opens on: the first undealt song in
 *  the deal list. An exhausted list opens on the payoff
 *  card as a standing placeholder — for the duo scope
 *  that IS the rest state; for any other scope the mount
 *  effect finishes through the seam immediately, so the
 *  placeholder never becomes a dead end. */
function deriveInitialCard(
  plan: DeckPlan,
  map: Record<string, TriageValue>
): Card {
  const next = plan.dealList.find((s) => map[s.id] === undefined);
  if (next) return { kind: 'song', song: next };
  return { kind: 'payoff' };
}

/** A plan's identity for change detection — the database
 *  path adoption compares derivations, not objects. */
const planSignature = (plan: DeckPlan): string =>
  `${plan.phase}|${plan.scopedPath ? 'scoped' : 'default'}|${plan.dealList
    .map((s) => s.id)
    .join(',')}`;

/** The ?path= landing intents, mapped to the paths they
 *  name — the same map Step1Triage applied, so the
 *  campaign URL (?path=bluepinkerton&step=triage) keeps
 *  its meaning now that the deck stands where triage
 *  stood. An intent applies only to a fresh sorter (no
 *  stored path, nothing categorized) arriving through
 *  the picker gate; anything else leaves it unread here
 *  (the mount effect still consumes the stash). */
const PATH_BY_INTENT: Record<string, SortPath> = {
  bluepinkerton: { kind: 'albums', albums: [BLUE_ALBUM, PINKERTON] },
  all: { kind: 'all' },
  casual: { kind: 'casual' },
};

function readIntentPath(
  gate: boolean,
  map: Record<string, TriageValue>
): SortPath | null {
  if (!gate) return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem('weezer-path-intent');
  } catch {
    raw = null;
  }
  if (!raw) return null;
  const mapped = PATH_BY_INTENT[raw];
  if (!mapped) return null;
  if (loadSortPath() !== null) return null;
  if (countCategorizedSongs(map) !== 0) return null;
  return mapped;
}

/** The dashboard's album-jump stash, read (not consumed —
 *  the mount effect consumes every stash) for the plan
 *  derivation. */
function readJumpAlbum(): string | null {
  try {
    return window.sessionStorage.getItem('weezer-triage-jump-album');
  } catch {
    return null;
  }
}

export default function StepInstantSort({
  onFinishAll,
  pickerGate = false,
}: {
  /** The page's existing triage-finish path (the rank-depth
   *  question, then Refine) — reused untouched at 218. */
  onFinishAll: () => void;
  /** True when the deck stands at the 'triage' step —
   *  the routes that used to reach legacy triage. The
   *  gate is the only divergence the unification allows
   *  the two steps: a fresh sorter arriving here chooses
   *  a scope first (the SortPathPicker, where the legacy
   *  flow kept it), and a ?path= intent applies here.
   *  The 'instant' front door keeps its no-picker entry,
   *  byte for byte. */
  pickerGate?: boolean;
}) {
  const {
    triageMap,
    masterList,
    setSongBucket,
    syncRankingsToDatabase,
    navigateTo,
    userProfile,
    communityMasterLists,
    communityTriageMaps,
    communityLoaded,
  } = useWeezer();

  // The overlay stands at a measured, pinned height and the
  // page behind it is scroll-locked for the deck's whole
  // life (see the two hooks above) — a swipe on a card can
  // never resize the deck or scroll what's under it.
  const stableHeight = useStableViewportHeight();
  useScrollLock();

  // ── The deck plan (see deriveDeckPlan) ─────────────────
  // Read once, lazily, on the first render: the arrival
  // intent the deep link stashed (picker-gate arrivals
  // only) and the dashboard's album jump. Both are
  // consumed by the mount effect; the reads here only
  // steer the derivation, exactly as the old initializers
  // read the stored path.
  const intentPathRef = useRef<SortPath | null | undefined>(undefined);
  if (intentPathRef.current === undefined) {
    intentPathRef.current = readIntentPath(pickerGate, triageMap);
  }
  const jumpAlbumRef = useRef<string | null | undefined>(undefined);
  if (jumpAlbumRef.current === undefined) {
    jumpAlbumRef.current = pickerGate ? readJumpAlbum() : null;
  }
  const [plan, setPlan] = useState<DeckPlan>(() =>
    deriveDeckPlan(
      triageMap,
      intentPathRef.current ?? loadSortPath(),
      jumpAlbumRef.current ?? null
    )
  );
  // The picker gate: a fresh sorter at the 'triage' step
  // (no stored path, nothing categorized, no intent
  // making the call) chooses a scope before the deck
  // deals — the legacy picker's gate, standing where it
  // always stood. The front door never shows it.
  const [pickerOpen, setPickerOpen] = useState<boolean>(
    () =>
      pickerGate &&
      intentPathRef.current === null &&
      loadSortPath() === null &&
      countCategorizedSongs(triageMap) === 0
  );
  /** The gate's state at mount — the mount effect must
   *  not write the deck's default path over a choice the
   *  fan is about to make. */
  const pickerPendingRef = useRef(pickerOpen);
  /** True when the mount found a non-duo deal list fully
   *  categorized: the deck finishes through the seam on
   *  mount instead of standing on an empty queue. */
  const mountFinishRef = useRef(false);
  const [card, setCard] = useState<Card>(() => {
    mountFinishRef.current =
      plan.dealList.every((s) => triageMap[s.id] !== undefined) &&
      !plan.isDuoScope;
    return deriveInitialCard(plan, triageMap);
  });
  /** A verdict has been dealt this mount — past this
   *  point the deck's queue is the fan's live work, and
   *  a late-landing account path no longer re-derives
   *  it (see the adoption effect below). */
  const verdictDealtRef = useRef(false);
  // Live mirrors for the adoption effect, which runs on
  // an event and must read the current values, not the
  // mount's.
  const planRef = useRef(plan);
  planRef.current = plan;
  const triageMapRef = useRef(triageMap);
  triageMapRef.current = triageMap;

  const settledPairsRef = useRef<Set<string>>(new Set());
  const verdictsSinceFaceoffRef = useRef(0);
  const closingServedRef = useRef(0);
  const lockRef = useRef(false);

  // ── Widened-phase rhythm ────────────────────────────────
  /** Face-offs served since the deck widened — the count
   *  the odd/even alternation reads (odd settles neighbors,
   *  even calibrates the newest verdict). */
  const widenedFaceoffsRef = useRef(0);
  /** A milestone that triggered on the verdict that queued
   *  a face-off: it waits the pair out and takes its card
   *  the moment the face-off resolves. */
  const pendingMilestoneRef = useRef<MilestoneData | null>(null);
  /** Milestone ids already earned this session — a trigger
   *  is a one-way flip, and this is the belt to its braces. */
  const shownMilestoneIdsRef = useRef<Set<string>>(new Set());
  /** Album completions waiting for a card of their own:
   *  earned inside the minimum gap after the last card
   *  shown, or queued behind another album that served
   *  first (one album per card — this queue is in
   *  completion order). They wait here — never dropped —
   *  until the gap passes and a verdict serves the first
   *  of them, or the finish chains them out one card at
   *  a time off "Keep going". */
  const heldAlbumsRef = useRef<AlbumFinish[]>([]);
  /** Total dealt when the last milestone card was served —
   *  the clock the anti-clump gap is measured against.
   *  Null until the widened phase shows its first card. */
  const lastMilestoneDealtRef = useRef<number | null>(null);

  // ── Setlist games ───────────────────────────────────────
  // A second widened-phase interrupt, sharing the
  // milestone pacing system: a bucket crossing its size
  // threshold queues ONE game for that bucket; the game
  // serves at a verdict boundary once the shared gap
  // (10 verdicts since the last interrupt of any kind —
  // milestone, setlist game, or the payoff) has passed,
  // at most one per 20-verdict stint, and never ahead of
  // a milestone due at the same boundary. Serving one
  // resets the shared clock exactly like a milestone
  // does (lastMilestoneDealtRef above is that clock).
  /** Buckets with a game queued, in the order they
   *  crossed. A queued game is never dropped — it waits
   *  for the next eligible boundary. */
  const setlistQueueRef = useRef<SetlistBucket[]>([]);
  /** Each bucket's next uncrossed threshold. Null until
   *  the first widened verdict initializes it to the
   *  series' first value — so a threshold crossed before
   *  the widen (during the opening 20, or in an earlier
   *  session) still owes its game. */
  const setlistNextThresholdRef = useRef<
    Record<SetlistBucket, number | null>
  >({ banger: null, slaps: null, mid: null });
  /** Songs already dealt in a setlist game this sort,
   *  per bucket — the deal prefers fresh songs and only
   *  repeats once a bucket runs short of them. */
  const setlistDealtRef = useRef<
    Record<SetlistBucket, Set<string>>
  >({ banger: new Set(), slaps: new Set(), mid: new Set() });
  /** Games served this sort — its parity is the framing
   *  alternation (odd games cut, even games encore), and
   *  it names each game for keying. */
  const setlistServedRef = useRef(0);
  /** Total dealt when the last setlist game served —
   *  the setlist side of the shared interrupt clock. */
  const lastSetlistDealtRef = useRef<number | null>(null);
  /** The stint the last setlist game served in — at most
   *  one game per 20-verdict stint. */
  const lastSetlistStintRef = useRef<number | null>(null);
  /** Total dealt when the payoff interrupted — the
   *  opening's interrupt counts on the shared clock, so
   *  the widened phase's first games wait out the same
   *  gap a milestone would. Set as the deck widens. */
  const payoffInterruptDealtRef = useRef<number | null>(null);
  /** The setlist game already acted on (picked or
   *  skipped) — a double-tap can never commit twice. */
  const setlistActedRef = useRef<string | null>(null);

  // ── Live insight ticker ─────────────────────────────────
  // The deck's only in-flight commentary (it replaced the
  // top-so-far card). It speaks sparingly, at playing rhythm:
  // a commentary is staged for the NEXT song card after every
  // fifth verdict, and sooner when a pick surfaces a fresh
  // movement, milestone, or discovery — and it lives for
  // exactly that one card. Shown ids live in a ref — an
  // insight never repeats within the session — and the
  // previous check's top list and facts ride in refs so the
  // engine can spot movement and milestone flips.
  const [ticker, setTicker] = useState<Insight | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  // The face-off pick beat: the winner's id while the
  // winner-takes-the-screen expansion plays (null the rest
  // of the time). The ref is the input guard for the whole
  // beat; the timer is cleared on unmount so no advance
  // fires into the void.
  const [faceoffPick, setFaceoffPick] = useState<string | null>(null);
  const faceoffBeatRef = useRef(false);
  const faceoffTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (faceoffTimerRef.current !== null) {
        window.clearTimeout(faceoffTimerRef.current);
      }
    },
    []
  );
  // The verdict fly-off: the tapped card, preserved as an
  // opaque full-deck overlay while the deck advances
  // underneath it — the layered model the face-off curtain
  // proved out. The snapshot carries everything the overlay
  // needs to stand in the card's exact place (song, header
  // counts, the ticker line showing at tap time), because
  // the live card is already gone, replaced in the same
  // tick by whatever the verdict advanced to. The bucket
  // write commits on tap and the advance fires with it;
  // only the overlay's exit runs on the clock. The ref
  // guards input for the exit's duration, and the timer —
  // started by the mount effect below, on the same clock
  // as the exit — is cleared on unmount so no state fires
  // into the void.
  const [verdictOverlay, setVerdictOverlay] = useState<{
    song: Song;
    bucket: TriageValue;
    position: number;
    total: number;
    dealtCount: number;
    widened: boolean;
    ticker: Insight | null;
  } | null>(null);
  const verdictExitRef = useRef(false);
  const verdictTimerRef = useRef<number | null>(null);
  // The overlay's body element — runVerdictExit animates
  // it directly (WAAPI).
  const songBodyRef = useRef<HTMLDivElement | null>(null);
  useEffect(
    () => () => {
      if (verdictTimerRef.current !== null) {
        window.clearTimeout(verdictTimerRef.current);
      }
    },
    []
  );
  // The overlay's exit: run the fly-off on the snapshot's
  // body and hold the overlay (and the input guard) for
  // exactly the exit's duration, then unmount it — the
  // next screen has been standing underneath the whole
  // time, so the reveal is just the overlay leaving.
  useEffect(() => {
    if (!verdictOverlay) return;
    if (songBodyRef.current) {
      runVerdictExit(songBodyRef.current);
    }
    verdictTimerRef.current = window.setTimeout(() => {
      verdictTimerRef.current = null;
      verdictExitRef.current = false;
      setVerdictOverlay(null);
    }, verdictExitMs());
  }, [verdictOverlay]);
  // The curtain that ends the pick beat: once the winner
  // has filled the face-off area and held, the advance runs
  // under a full-screen overlay of the winning song, and
  // the overlay slides up to reveal the next screen already
  // in place beneath it. `lifting` flips a beat after the
  // cover mounts so the slide is a transition, not a jump.
  const [curtain, setCurtain] = useState<{
    song: Song;
    lifting: boolean;
  } | null>(null);
  /** Set in the same instant as a covered advance — one
   *  hidden under the face-off curtain or a verdict exit
   *  overlay; the latch effect below turns it into the
   *  revealed card's key, and that card — alone — skips
   *  its entrance animation: the cover's motion was its
   *  transition. */
  const coveredAdvanceRef = useRef(false);
  const [suppressedEntranceKey, setSuppressedEntranceKey] =
    useState<string | null>(null);
  // Flip's entrance side. Set alongside coveredAdvanceRef
  // by every verdict; the latch below turns it into the
  // revealed card's key, and that card — alone — plays the
  // flip-in entrance instead of standing suppressed.
  const flipAdvanceRef = useRef(false);
  const [flipEntranceKey, setFlipEntranceKey] = useState<
    string | null
  >(null);
  /** The current card's identity, in the same key form the
   *  animated elements use — the latch watches it change. */
  const currentCardKey =
    card.kind === 'song'
      ? `song:${card.song.id}`
      : card.kind === 'faceoff'
        ? `faceoff:${pairKey(card.a.id, card.b.id)}`
        : card.kind === 'milestone'
          ? `milestone:${card.milestone.id}`
          : card.kind === 'setlist'
            ? `setlist:${card.game.id}`
            : 'payoff';
  const lastCardKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastCardKeyRef.current !== currentCardKey) {
      lastCardKeyRef.current = currentCardKey;
      if (coveredAdvanceRef.current) {
        coveredAdvanceRef.current = false;
        // A verdict's reveal flips in instead of standing
        // suppressed.
        if (flipAdvanceRef.current) {
          flipAdvanceRef.current = false;
          setFlipEntranceKey(currentCardKey);
        } else {
          setSuppressedEntranceKey(currentCardKey);
        }
      }
    }
  });
  const shownInsightIdsRef = useRef<Set<string>>(new Set());
  const prevTopRef = useRef<Song[] | null>(null);
  const prevFactsRef = useRef<InsightFacts | null>(null);
  /** An insight chosen for the next song card, waiting for
   *  that card to be served (a face-off in between doesn't
   *  consume it). */
  const pendingInsightRef = useRef<Insight | null>(null);
  /** In-scope verdicts dealt as of the last insight check —
   *  the baseline for the every-fifth-verdict rhythm beat. */
  const prevDealtRef = useRef<number | null>(null);

  // The default scope is the Blue + Pinkerton path — the
  // same stored choice the campaign landing produces, so
  // the path mirrors and scoped-completion analytics all
  // see the state they already know. The arrival stashes
  // are consumed here so none can ambush a later visit:
  // the path intent (applied by the derivation on gate
  // arrivals — persisted here, since a derivation writes
  // nothing), the keep-sorting widening (the deck deals
  // what remains by construction, so the stash's whole
  // content is already true), and the album jump (applied
  // by the derivation's rotation).
  useEffect(() => {
    try {
      window.sessionStorage.removeItem('weezer-path-intent');
    } catch {
      /* storage unavailable — nothing to consume */
    }
    try {
      window.sessionStorage.removeItem('weezer-keep-sorting');
    } catch {
      /* storage unavailable — nothing to consume */
    }
    try {
      window.sessionStorage.removeItem('weezer-triage-jump-album');
    } catch {
      /* storage unavailable — nothing to consume */
    }
    const intentPath = intentPathRef.current;
    if (intentPath) {
      saveSortPath(intentPath);
    } else if (loadSortPath() === null && !pickerPendingRef.current) {
      // No stored path and no picker pending: the deck's
      // default opening writes its path, as it always has.
      // With the picker pending the choice is the fan's to
      // make first (choosePath writes it) — and a fan who
      // leaves the picker unchosen has stored nothing,
      // exactly as leaving the legacy picker did.
      saveSortPath({
        kind: 'albums',
        albums: [BLUE_ALBUM, PINKERTON],
      });
    }
    // Seed the face-off cadence from the songs already dealt,
    // so leaving and returning resumes the rhythm.
    const dealt = plan.dealList.filter(
      (s) => triageMap[s.id] !== undefined
    ).length;
    verdictsSinceFaceoffRef.current = dealt % 5;
    // A wide resumption's pacing seeds from the absolute
    // counts: the payoff counts as an interrupt on the
    // shared clock, and a returning fan crossed theirs in
    // an earlier session — the resume point stands in for
    // it, so the widened phase's first games and cards
    // wait out the same gap a fresh widen would. (The
    // milestone and setlist threshold books need no seed:
    // both are transition-based — an album or checkpoint
    // completed before this mount never transitions
    // again, and the thresholds initialize off the live
    // tallies on the first widened verdict, advancing
    // past ground already covered.)
    if (plan.phase === 'wide') {
      payoffInterruptDealtRef.current = countCategorizedSongs(triageMap);
    }
    // A non-duo scope found fully categorized finishes
    // through the seam on mount — no empty deck, no dead
    // end. Deferred a tick so the finish handler reads
    // settled state, as every other deck finish defers.
    if (mountFinishRef.current) {
      const t = window.setTimeout(() => finishAll(), 0);
      return () => window.clearTimeout(t);
    }
    // Mount-only: the boot has settled before this step renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The account's sort path can land after this step
  // mounts (the context's database probe resolves async):
  // adopt it the way the legacy flow did — re-derive the
  // plan from the stored path — but only while no verdict
  // has been dealt this mount. Past the first verdict the
  // queue on screen is the fan's live work; a path that
  // lands late waits for the next visit instead of
  // re-dealing a sort in progress.
  useEffect(() => {
    const onDbPath = () => {
      if (verdictDealtRef.current) return;
      const map = triageMapRef.current;
      const nextPlan = deriveDeckPlan(map, loadSortPath(), null);
      if (planSignature(nextPlan) === planSignature(planRef.current)) {
        return;
      }
      setPlan(nextPlan);
      setPickerOpen(false);
      setCard(deriveInitialCard(nextPlan, map));
      verdictsSinceFaceoffRef.current =
        nextPlan.dealList.filter(
          (s) => map[s.id] !== undefined
        ).length % 5;
      if (
        nextPlan.dealList.every((s) => map[s.id] !== undefined) &&
        !nextPlan.isDuoScope
      ) {
        window.setTimeout(() => finishAll(), 0);
      }
    };
    window.addEventListener('weezer:sort-path-db', onDbPath);
    return () =>
      window.removeEventListener('weezer:sort-path-db', onDbPath);
    // Mount-only: the refs carry the live values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Deck funnel measurement ─────────────────────────────
  // First-party events (app/lib/analytics.ts), fire-and-
  // forget — the deck's start → payoff → widen → finish
  // counted as people (distinct visitor_id in SQL), not
  // just rows. The once-per-session events ride the
  // tracker's own guard, which lives in the analytics
  // singleton and so survives this component's remounts —
  // the guest-adoption boot among them: a remount can
  // never re-fire one.
  /** The card the deck opened on: a song card means a
   *  first card was actually dealt. */
  const initialCardKindRef = useRef(card.kind);
  useEffect(() => {
    if (initialCardKindRef.current === 'song') {
      trackAnalytics('deck_started', { oncePerSession: true });
    }
    // Mount-only: the opening deal happens once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The payoff, whenever it takes the stage — the closing
  // face-offs' end, a serve with nothing left, or the card
  // the deck opened on.
  useEffect(() => {
    if (card.kind === 'payoff') {
      trackAnalytics('payoff_reached', { oncePerSession: true });
    }
  }, [card.kind]);

  // Milestone cards: one event per display, the kind
  // carried by the event name — the analytics row has no
  // properties channel. Album and checkpoint cards never
  // combine, so an id carries exactly one kind (a
  // checkpoint consumed by an album card's verdict fires
  // nothing). The ref set is the per-occurrence guard: milestone
  // ids are one-way by design (shownMilestoneIdsRef), and
  // this keeps a re-render or remount from counting one
  // twice.
  const firedMilestoneEventsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (card.kind !== 'milestone') return;
    const { id } = card.milestone;
    if (firedMilestoneEventsRef.current.has(id)) return;
    firedMilestoneEventsRef.current.add(id);
    if (id.includes('album:')) {
      trackAnalytics('milestone_album_complete');
    }
    if (id.includes('checkpoint:')) {
      trackAnalytics('milestone_checkpoint');
    }
  }, [card]);

  const scopeSongs = plan.dealList;
  const scopeIds = plan.scopeIds;
  const inScope = (song: Song): boolean =>
    scopeIds === null || scopeIds.has(song.id);
  const dealtCount = scopeSongs.filter(
    (s) => triageMap[s.id] !== undefined
  ).length;

  /** The in-scope ranking as it stands: master-list order,
   *  real buckets only — the order the payoff reads and the
   *  top-so-far strip slices. The map is a parameter because
   *  tap handlers choose the next card off the post-tap state
   *  they just computed, before the context re-renders. */
  const rankedInScope = (
    list: Song[],
    map: Record<string, TriageValue>
  ): Song[] =>
    list.filter((s) => inScope(s) && isRealBucket(map[s.id]));

  // Re-check the engine whenever the sorting state moves and
  // decide whether the NEXT song card carries a commentary.
  // Two triggers: a fresh insight (ranking movement, a
  // milestone flipping true, a discovery) stages immediately,
  // out of rhythm; and every fifth verdict stages the best
  // eligible insight as the rhythm beat. A fresh insight wins
  // when both land on the same pick, and a staged insight is
  // never displaced by a rhythm filler. Staging only — the
  // card effect below puts it on screen when the next song
  // card is served. The previous top list, facts, and dealt
  // count update on every check, so a movement is only ever
  // "new" once.
  useEffect(() => {
    const ordered = rankedInScope(masterList, triageMap);
    const facts = deriveInsightFacts(scopeSongs, triageMap);
    const eligible = getEligibleInsights({
      scopedSongs: scopeSongs,
      triageMap,
      orderedTop: ordered,
      prevOrderedTop: prevTopRef.current,
      facts,
      prevFacts: prevFactsRef.current,
      shownIds: shownInsightIdsRef.current,
      phase: plan.phase === 'wide' ? 'all' : 'duo',
    });
    prevTopRef.current = ordered;
    prevFactsRef.current = facts;
    const dealt = scopeSongs.filter(
      (s) => triageMap[s.id] !== undefined
    ).length;
    const prevDealt = prevDealtRef.current;
    prevDealtRef.current = dealt;
    const fresh = eligible.find((i) => i.fresh);
    if (fresh) {
      pendingInsightRef.current = fresh;
    } else if (
      prevDealt !== null &&
      Math.floor(dealt / 5) > Math.floor(prevDealt / 5) &&
      !pendingInsightRef.current &&
      eligible.length > 0
    ) {
      pendingInsightRef.current = eligible[0];
    }
    // rankedInScope reads scope state captured at render; the
    // check is keyed on the sorting state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triageMap, masterList, plan]);

  // One card, one commentary: when a song card is served, the
  // staged insight (if any) takes the ticker slot and is
  // marked shown; with nothing staged the slot clears, so a
  // commentary never lingers past its card. Face-offs and the
  // payoff don't touch the slot — a staged insight waits out
  // a face-off and lands on the next song card.
  useEffect(() => {
    if (card.kind !== 'song') return;
    const pending = pendingInsightRef.current;
    pendingInsightRef.current = null;
    if (pending) {
      shownInsightIdsRef.current.add(pending.id);
      setTicker(pending);
    } else {
      setTicker(null);
    }
  }, [card]);

  // Reduced motion: read it live; the ticker line renders
  // statically (no slide-in, no scroll) when it's set.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduceMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) =>
      setReduceMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  /** Pick the next face-off pair from the bucketed in-scope
   *  songs, in current master order: an unsettled adjacent
   *  same-bucket pair first (the order inside a bucket is the
   *  unsettled part), then any unsettled adjacent pair, then
   *  the top two. Null when fewer than two songs are ranked. */
  const pickPair = (
    list: Song[],
    map: Record<string, TriageValue>
  ): { a: Song; b: Song } | null => {
    const ranked = rankedInScope(list, map);
    if (ranked.length < 2) return null;
    const settled = settledPairsRef.current;
    for (let i = 0; i + 1 < ranked.length; i++) {
      const a = ranked[i];
      const b = ranked[i + 1];
      if (
        map[a.id] === map[b.id] &&
        !settled.has(pairKey(a.id, b.id))
      ) {
        return { a, b };
      }
    }
    for (let i = 0; i + 1 < ranked.length; i++) {
      const a = ranked[i];
      const b = ranked[i + 1];
      if (!settled.has(pairKey(a.id, b.id))) return { a, b };
    }
    return { a: ranked[0], b: ranked[1] };
  };

  /** A calibration pair for the widened phase: the song
   *  just verdicted against an established song near the
   *  seat it landed in — within five places either way on
   *  the current order, an earlier-tranche song (the
   *  opening twenty) preferred, then the nearest seat.
   *  Already-settled pairings are skipped (they teach
   *  nothing twice). Null when the verdict has no seat to
   *  calibrate (Don't Know It) or no candidate qualifies —
   *  the caller falls back to the neighbor pair. The pair
   *  comes back in rank order, higher seat first, like
   *  every other face-off. */
  const pickCalibrationPair = (
    list: Song[],
    map: Record<string, TriageValue>,
    recent: Song
  ): { a: Song; b: Song } | null => {
    if (!isRealBucket(map[recent.id])) return null;
    const ranked = rankedInScope(list, map);
    const seat = ranked.findIndex((s) => s.id === recent.id);
    if (seat === -1) return null;
    const settled = settledPairsRef.current;
    const candidates: {
      song: Song;
      idx: number;
      dist: number;
      established: boolean;
    }[] = [];
    const lo = Math.max(0, seat - 5);
    const hi = Math.min(ranked.length - 1, seat + 5);
    for (let i = lo; i <= hi; i++) {
      if (i === seat) continue;
      const other = ranked[i];
      if (settled.has(pairKey(recent.id, other.id))) continue;
      candidates.push({
        song: other,
        idx: i,
        dist: Math.abs(i - seat),
        established: DUO_IDS.has(other.id),
      });
    }
    if (candidates.length === 0) return null;
    candidates.sort(
      (x, y) =>
        Number(y.established) - Number(x.established) ||
        x.dist - y.dist ||
        x.idx - y.idx
    );
    const pick = candidates[0];
    return pick.idx < seat
      ? { a: pick.song, b: recent }
      : { a: recent, b: pick.song };
  };

  /** Compose the milestone card for ONE album and mark
   *  it served: its id joins the shown set, the shared
   *  pacing clock resets to `dealtCount`, and the card
   *  adopts the freshest eligible insight (marked shown,
   *  so the ticker won't repeat it). Factored out of
   *  planMilestone so the finish can serve queued albums
   *  the same way — one card at a time, chained off
   *  "Keep going", with no verdict left to plan off. The
   *  tallies are NOT captured here: the card computes
   *  them live from the triage map, so a queued album's
   *  numbers stay true while it waits. */
  const composeAlbumMilestone = (
    album: string,
    map: Record<string, TriageValue>,
    master: Song[],
    dealtCount: number
  ): MilestoneData => {
    const id = `album:${album}`;
    shownMilestoneIdsRef.current.add(id);
    lastMilestoneDealtRef.current = dealtCount;
    const facts = deriveInsightFacts(scopeSongs, map);
    const eligible = getEligibleInsights({
      scopedSongs: scopeSongs,
      triageMap: map,
      orderedTop: rankedInScope(master, map),
      prevOrderedTop: prevTopRef.current,
      facts,
      prevFacts: prevFactsRef.current,
      shownIds: shownInsightIdsRef.current,
      phase: plan.phase === 'wide' ? 'all' : 'duo',
    });
    // An album card carries no drag list, so every
    // eligible insight is adoptable here.
    const pick = eligible.find((i) => i.fresh) ?? eligible[0] ?? null;
    if (pick) shownInsightIdsRef.current.add(pick.id);
    return {
      id,
      headline: `That's every ${album} song.`,
      // The tallies are the card's to compute live (its
      // re-bucketing edits move them); the sub stays
      // empty — an album card never carries a checkpoint
      // note or the checkpoint's drag list.
      sub: '',
      albums: [album],
      checkpoint: null,
      insightText: pick?.text ?? null,
    };
  };

  /** Plan this verdict's milestone card, if any. Two
   *  widened-phase triggers, both one-way flips measured
   *  between the pre- and post-verdict maps: the verdicted
   *  song's album became fully rated, or the total sorted
   *  count crossed a checkpoint. Pacing: checkpoints are
   *  the ladder's anchors and serve the moment they cross;
   *  an album card serves only once MIN_MILESTONE_GAP
   *  verdicts have passed since the last card shown —
   *  inside the window the album is HELD, and a later
   *  verdict serves it once the gap has passed. An album
   *  card never pairs with a checkpoint: when both land
   *  on one verdict the album serves alone and the
   *  checkpoint is consumed silently (never shown, never
   *  re-served — the next checkpoint is simply the next
   *  multiple of 20). One album per card: when several
   *  albums are due at one serve point, the one that
   *  completed first takes the card and the rest stay
   *  queued in heldAlbumsRef for cards of their own. The
   *  card adopts the freshest eligible insight at serve
   *  time (marked shown, so the ticker won't repeat it) —
   *  milestones are where an insight can't be missed. */
  const planMilestone = (
    song: Song,
    prevMap: Record<string, TriageValue>,
    nextMap: Record<string, TriageValue>,
    nextMaster: Song[],
    /** This verdict exhausted the deck's deal list — a
     *  scoped sort's finish, which lifts the anti-clump
     *  gap exactly as the catalog's final verdict does:
     *  there is no later verdict to serve a held album. */
    scopeFinal: boolean
  ): MilestoneData | null => {
    // ── Detection: what did this verdict finish? ─────────
    const albumSongs = FULL_SONG_POOL.filter(
      (s) => s.album === song.album
    );
    let finished: AlbumFinish | null = null;
    if (
      albumSongs.length > 0 &&
      !albumSongs.every((s) => prevMap[s.id] !== undefined) &&
      albumSongs.every((s) => nextMap[s.id] !== undefined) &&
      !shownMilestoneIdsRef.current.has(`album:${song.album}`)
    ) {
      finished = { album: song.album };
    }
    const prevDealt = FULL_ORDER.filter(
      (s) => prevMap[s.id] !== undefined
    ).length;
    const nextDealt = FULL_ORDER.filter(
      (s) => nextMap[s.id] !== undefined
    ).length;
    const crossed =
      CHECKPOINTS.find((n) => prevDealt < n && nextDealt >= n) ??
      null;
    const checkpoint =
      crossed !== null &&
      !shownMilestoneIdsRef.current.has(`checkpoint:${crossed}`)
        ? crossed
        : null;

    // ── Pacing: serve now, hold, or fold? ────────────────
    const lastShown = lastMilestoneDealtRef.current;
    const gapPassed =
      lastShown === null ||
      nextDealt - lastShown >= MIN_MILESTONE_GAP;
    // On the deck's final verdict there is no later verdict
    // to serve a held album, so the gap no longer gates
    // serving: the first queued album takes a card now,
    // gap or no gap, and the rest chain off that card's
    // "Keep going" (handleMilestoneContinue) rather than
    // being lost. A scoped sort's last verdict is final
    // the same way (scopeFinal).
    const finalVerdict = nextDealt >= FULL_ORDER.length || scopeFinal;

    let albums: AlbumFinish[] = [];
    let serveCheckpoint: number | null = null;
    // A checkpoint crossed on a verdict where an album
    // card serves is consumed silently: marked shown
    // below so it never re-serves, but it never appears
    // on the card — no note, no drag list, no checkpoint
    // event. (Mark's ruling: two milestones at once → the
    // album completion wins.)
    let consumedCheckpoint: number | null = null;
    // Which album can take a card on this verdict? One —
    // the one that completed first. The held queue is
    // already in completion order, so an album waiting
    // there outranks a fresh finish on this verdict,
    // which queues behind it. Albums serve once the gap
    // has passed, or on the final verdict, where the
    // queue chains out instead of flushing onto one card.
    const albumServable =
      (finished !== null || heldAlbumsRef.current.length > 0) &&
      (gapPassed || finalVerdict);
    if (albumServable) {
      const queue = [...heldAlbumsRef.current];
      if (finished) queue.push(finished);
      albums = [queue[0]];
      heldAlbumsRef.current = queue.slice(1);
      if (checkpoint !== null) consumedCheckpoint = checkpoint;
    } else if (finished !== null && checkpoint === null) {
      // Too soon after the last card, and no checkpoint
      // crossing to anchor this verdict: hold this album.
      // It is not marked shown and not dropped — a later
      // verdict serves it once the gap has passed.
      heldAlbumsRef.current = [...heldAlbumsRef.current, finished];
      return null;
    } else if (checkpoint !== null) {
      // The checkpoint serves alone, the moment it
      // crosses. An album finishing inside the gap window
      // on this same verdict is held for a later verdict
      // rather than paired with it.
      if (finished !== null) {
        heldAlbumsRef.current = [
          ...heldAlbumsRef.current,
          finished,
        ];
      }
      serveCheckpoint = checkpoint;
    } else {
      return null;
    }

    // ── Compose the card ─────────────────────────────────
    const shown = shownMilestoneIdsRef.current;
    if (consumedCheckpoint !== null) {
      // Consumed, not shown: recorded so the crossing is
      // never planned again, but the card carries no
      // trace of it.
      shown.add(`checkpoint:${consumedCheckpoint}`);
    }
    if (albums.length > 0) {
      // Exactly one album — the rest of the queue stays
      // held for cards of their own.
      return composeAlbumMilestone(
        albums[0].album,
        nextMap,
        nextMaster,
        nextDealt
      );
    }
    if (serveCheckpoint === null) return null;
    const id = `checkpoint:${serveCheckpoint}`;
    const headline = `${serveCheckpoint} songs sorted.`;
    const top = rankedInScope(nextMaster, nextMap)[0];
    let sub = `${FULL_ORDER.length - serveCheckpoint} to go.`;
    if (top) sub += ` Current #1: ${top.title}.`;
    shown.add(id);
    lastMilestoneDealtRef.current = nextDealt;

    const facts = deriveInsightFacts(scopeSongs, nextMap);
    const eligible = getEligibleInsights({
      scopedSongs: scopeSongs,
      triageMap: nextMap,
      orderedTop: rankedInScope(nextMaster, nextMap),
      prevOrderedTop: prevTopRef.current,
      facts,
      prevFacts: prevFactsRef.current,
      shownIds: shownInsightIdsRef.current,
      phase: plan.phase === 'wide' ? 'all' : 'duo',
    });
    // A checkpoint card carries the top-10 drag list,
    // which already SHOWS the fan's top songs — so the
    // snapshot insights that list them again (top three /
    // top 10) are not adoptable here; take the next
    // eligible insight, or none. The ticker is untouched
    // either way.
    const listBearing =
      rankedInScope(nextMaster, nextMap).length > 1;
    const adoptable = listBearing
      ? eligible.filter((i) => !isTopSongsSnapshot(i))
      : eligible;
    const pick = adoptable.find((i) => i.fresh) ?? adoptable[0] ?? null;
    if (pick) shownInsightIdsRef.current.add(pick.id);

    return {
      id,
      headline,
      sub,
      albums: [],
      checkpoint: serveCheckpoint,
      insightText: pick?.text ?? null,
    };
  };

  /** Setlist triggers, read off a widened verdict's
   *  post-verdict map: a bucket whose live tally has
   *  reached its next threshold queues ONE game (a bucket
   *  already queued doesn't queue twice), and the
   *  threshold advances past the current tally — so a
   *  jump (a milestone card's re-bucketing can move
   *  several songs at once) owes one game, not a backlog.
   *  Tallies run over the whole catalog, the opening 20's
   *  verdicts included. */
  const noteSetlistTriggers = (
    nextMap: Record<string, TriageValue>
  ) => {
    for (const rule of SETLIST_RULES) {
      const count = FULL_ORDER.filter(
        (s) => nextMap[s.id] === rule.bucket
      ).length;
      let next =
        setlistNextThresholdRef.current[rule.bucket] ??
        rule.first;
      if (count >= next) {
        if (!setlistQueueRef.current.includes(rule.bucket)) {
          setlistQueueRef.current = [
            ...setlistQueueRef.current,
            rule.bucket,
          ];
        }
        next =
          rule.first +
          rule.step *
            (Math.floor((count - rule.first) / rule.step) + 1);
      }
      setlistNextThresholdRef.current[rule.bucket] = next;
    }
  };

  /** Take the head of the setlist queue, if this boundary
   *  may serve it. Pacing is the milestone system's: at
   *  least MIN_MILESTONE_GAP verdicts since the last
   *  interrupt of any kind (a milestone card, a setlist
   *  game, or the payoff), and at most one game per
   *  20-verdict stint. On the deck's final verdict both
   *  limits lift — a queued game gets its serve rather
   *  than being lost with the finish. Serving resets the
   *  shared gap clock exactly like a milestone does.
   *  Returns null (the game stays queued) when the
   *  boundary may not serve, or when the bucket can't
   *  field four songs. */
  const takeSetlistGame = (
    nextDealt: number,
    nextMaster: Song[],
    nextMap: Record<string, TriageValue>,
    finalVerdict: boolean
  ): SetlistGameData | null => {
    const bucket = setlistQueueRef.current[0];
    if (bucket === undefined) return null;
    if (!finalVerdict) {
      const lastInterrupt = Math.max(
        lastMilestoneDealtRef.current ?? -Infinity,
        lastSetlistDealtRef.current ?? -Infinity,
        payoffInterruptDealtRef.current ?? -Infinity
      );
      if (nextDealt - lastInterrupt < MIN_MILESTONE_GAP) {
        return null;
      }
      const stint = Math.floor(
        (nextDealt - 1 - DUO_DECK.length) / 20
      );
      if (
        lastSetlistStintRef.current !== null &&
        stint <= lastSetlistStintRef.current
      ) {
        return null;
      }
    }
    // Deal: the bucket's five highest seats, fresh songs
    // (never dealt in a game this sort) first, already-
    // dealt ones filling only what fresh can't.
    const seated = nextMaster.filter(
      (s) => nextMap[s.id] === bucket
    );
    if (seated.length < 4) return null;
    const dealtIds = setlistDealtRef.current[bucket];
    const fresh = seated.filter((s) => !dealtIds.has(s.id));
    const repeats = seated.filter((s) => dealtIds.has(s.id));
    const songs = [...fresh, ...repeats].slice(0, 5);
    // Serve: consume the queue entry, mark the deal, set
    // the framing by the alternation, and reset the
    // shared clocks.
    setlistQueueRef.current = setlistQueueRef.current.slice(1);
    for (const s of songs) dealtIds.add(s.id);
    setlistServedRef.current += 1;
    const served = setlistServedRef.current;
    lastSetlistDealtRef.current = nextDealt;
    lastMilestoneDealtRef.current = nextDealt;
    lastSetlistStintRef.current = Math.floor(
      (nextDealt - 1 - DUO_DECK.length) / 20
    );
    return {
      id: `${bucket}:${served}`,
      bucket,
      framing: served % 2 === 1 ? 'cut' : 'encore',
      songs,
    };
  };

  const lock = (): boolean => {
    if (lockRef.current) return true;
    lockRef.current = true;
    window.setTimeout(() => {
      lockRef.current = false;
    }, 300);
    return false;
  };

  /** The deck's finish path, instrumented: every route
   *  out of the deck into the page's triage-finish handler
   *  passes through here, so deck_completed marks a fan
   *  who reached 218 through the deck. (sort_completed,
   *  fired inside the context's edit funnel on the final
   *  bucket write, stays the global completion count.) */
  const finishAll = () => {
    trackAnalytics('deck_completed', { oncePerSession: true });
    onFinishAll();
  };

  const serveNextSong = (
    map: Record<string, TriageValue>,
    songs: Song[]
  ) => {
    const next = songs.find((s) => map[s.id] === undefined);
    if (next) {
      setCard({ kind: 'song', song: next });
      return;
    }
    // Nothing left undealt in the deal list. The duo
    // scope's exhaustion is the payoff; any other list's
    // exhaustion is the finish (the widened catalog, or a
    // scoped path whose songs are all dealt).
    if (plan.phase === 'opening' && plan.isDuoScope) {
      setCard({ kind: 'payoff' });
    } else {
      // Deferred a tick so the page's finish handler reads
      // the state this last verdict committed.
      window.setTimeout(() => finishAll(), 0);
    }
  };

  const serveClosingOrPayoff = (
    list: Song[],
    map: Record<string, TriageValue>
  ) => {
    if (closingServedRef.current >= 2) {
      setCard({ kind: 'payoff' });
      return;
    }
    const pair = pickPair(list, map);
    if (!pair) {
      setCard({ kind: 'payoff' });
      return;
    }
    setCard({ kind: 'faceoff', a: pair.a, b: pair.b, closing: true });
  };

  const handleVerdict = (song: Song, bucket: TriageValue) => {
    // A fly-off is already playing: swallow the tap whole
    // so a rapid second tap can never double-verdict.
    if (verdictExitRef.current) return;
    if (lock()) return;
    // The stage's width at this verdict — it decides the
    // exit treatment below (flip on phone, calm advance on
    // wide screens) and the final verdict's finish timing.
    const wide = isWideViewport();
    setSongBucket(song.id, bucket);
    // The state this verdict produces, computed locally —
    // setSongBucket reconciles the same inputs the same way,
    // so the next card is chosen off the post-verdict truth.
    const nextMap = { ...triageMap, [song.id]: bucket };
    const nextMaster = reconcileMasterList(masterList, nextMap);
    const dealt = scopeSongs.filter(
      (s) => nextMap[s.id] !== undefined
    ).length;
    // The absolute counts, for the pacing systems that
    // run on them (milestones, checkpoints, setlist
    // thresholds and stints): every song the fan has ever
    // categorized counts as dealt, however it got there.
    const nextAbs = FULL_ORDER.filter(
      (s) => nextMap[s.id] !== undefined
    ).length;
    const prevAbs = nextAbs - 1;
    // The queue is live work from the first verdict on —
    // a late-landing account path no longer re-derives it.
    verdictDealtRef.current = true;

    // Widened-phase milestones are read off this verdict
    // before the next card is chosen: the card pre-empts
    // the next song, but never a face-off — when a pair is
    // due it queues behind it instead.
    const milestone =
      plan.phase === 'wide'
        ? planMilestone(
            song,
            triageMap,
            nextMap,
            nextMaster,
            dealt >= scopeSongs.length
          )
        : null;

    // Setlist triggers read off the same post-verdict
    // map: a bucket that crossed its threshold with this
    // verdict queues its game. Serving is decided in the
    // advance below, behind the face-off and milestone
    // decisions — a game due at the same boundary as a
    // milestone waits for the next eligible one.
    if (plan.phase === 'wide') noteSetlistTriggers(nextMap);

    // The commit above lands exactly as it always has.
    // What follows — the advance to the next card — is
    // captured now, with the same decisions in the same
    // order. Its timing no longer waits on anything: it
    // fires in this same tick, under the fly-off overlay.
    const advance = () => {
      if (plan.phase === 'opening' && dealt >= scopeSongs.length) {
        if (plan.isDuoScope) {
          // The tranche is dealt: closing face-offs settle
          // its top, then the payoff — the opening's end,
          // exactly as it has always been.
          closingServedRef.current = 0;
          serveClosingOrPayoff(nextMaster, nextMap);
        } else {
          // A scoped path completed inside the opening
          // phase (its songs ran out before 20 total): the
          // scope's finish is the finish seam, the same
          // deferred hand-off the widened finish takes.
          window.setTimeout(() => finishAll(), 0);
        }
        return;
      }
      if (
        plan.phase === 'opening' &&
        plan.scopedPath &&
        prevAbs < DUO_DECK.length &&
        nextAbs >= DUO_DECK.length
      ) {
        // A scoped sorter crossing 20 total with songs
        // still in scope: the payoff interrupts the scope
        // the way it interrupts the opening — closing
        // face-offs, then the payoff — and the deck
        // continues in the widened rhythm inside the
        // same scope (the plan flips; the queue doesn't).
        setPlan({ ...plan, phase: 'wide' });
        closingServedRef.current = 0;
        serveClosingOrPayoff(nextMaster, nextMap);
        return;
      }
      if (plan.phase === 'wide' && dealt >= scopeSongs.length) {
        // The final verdict is a queued setlist game's
        // last chance to serve: behind a milestone, ahead
        // of the finish — its dismissal finishes instead.
        const finalGame = milestone
          ? null
          : takeSetlistGame(nextAbs, nextMaster, nextMap, true);
        if (milestone) {
          setCard({ kind: 'milestone', milestone });
        } else if (finalGame) {
          setCard({ kind: 'setlist', game: finalGame });
        } else {
          // Deferred so the page's finish handler reads the
          // state this last verdict committed — a tick, or,
          // when a fly-off overlay is playing, until it lands,
          // so leaving the deck doesn't cut the final exit
          // short. (Nothing new renders under the overlay for
          // this path; it covers the deck until the finish.)
          // On a wide stage no overlay plays, so the finish
          // takes the tick too.
          window.setTimeout(
            () => finishAll(),
            reduceMotion || wide ? 0 : verdictExitMs()
          );
        }
        return;
      }
      verdictsSinceFaceoffRef.current += 1;
      if (verdictsSinceFaceoffRef.current >= 5) {
        let pair: { a: Song; b: Song } | null = null;
        if (plan.phase === 'wide') {
          // Alternate the widened face-offs: odd ones settle
          // neighbors as always; even ones calibrate the song
          // just verdicted against an established song near
          // its seat (neighbor pair when no candidate
          // qualifies). Only a served face-off advances the
          // count.
          const nextFaceoff = widenedFaceoffsRef.current + 1;
          if (nextFaceoff % 2 === 0) {
            pair = pickCalibrationPair(nextMaster, nextMap, song);
          }
          if (!pair) pair = pickPair(nextMaster, nextMap);
          if (pair) widenedFaceoffsRef.current = nextFaceoff;
        } else {
          pair = pickPair(nextMaster, nextMap);
        }
        if (pair) {
          verdictsSinceFaceoffRef.current = 0;
          if (milestone) pendingMilestoneRef.current = milestone;
          setCard({
            kind: 'faceoff',
            a: pair.a,
            b: pair.b,
            closing: false,
          });
          return;
        }
      }
      if (milestone) {
        setCard({ kind: 'milestone', milestone });
        return;
      }
      // A queued setlist game whose pacing has come due
      // takes this boundary; otherwise the deck deals on.
      const game = takeSetlistGame(
        nextAbs,
        nextMaster,
        nextMap,
        false
      );
      if (game) {
        setCard({ kind: 'setlist', game });
        return;
      }
      serveNextSong(nextMap, scopeSongs);
    };
    // Reduced motion: no exit at all — advance immediately,
    // exactly as before.
    if (reduceMotion) {
      advance();
      return;
    }
    // Wide stage (sm and up): no flip either — on a desktop
    // screen it reads as too much (Mark's Mac playtest,
    // Dec 8, 2026). The advance fires plainly: no exit
    // overlay, no flip latch, so the next card arrives with
    // the deck's ordinary entrance — the same slide-and-
    // fade every non-verdict arrival uses. Below sm this
    // branch never runs and the flip is untouched.
    if (wide) {
      advance();
      return;
    }
    // The fly-off, layered like the face-off curtain: the
    // tapped card is preserved as an opaque overlay in its
    // exact on-screen place, and the advance fires NOW, so
    // the next screen renders underneath it while the
    // overlay plays the exit on top (its mount effect runs
    // the WAAPI tracks). Nothing is ever half-shown — no
    // doubled cards mid-fade, and no empty beat before a
    // closing face-off or the payoff, which are already
    // standing under the overlay when it leaves. The
    // snapshot's header values are this render's — the
    // counts the card on screen is showing right now. The
    // guard stays up for the whole exit.
    verdictExitRef.current = true;
    coveredAdvanceRef.current = true;
    // The reveal flips in under the exit — the latch keyed
    // off this flag gives the next screen the flip-in
    // entrance instead of a suppressed one.
    flipAdvanceRef.current = true;
    setVerdictOverlay({
      song,
      bucket,
      position: Math.min(dealtCount + 1, scopeSongs.length),
      total: scopeSongs.length,
      dealtCount,
      widened: plan.phase === 'wide',
      ticker,
    });
    advance();
  };

  const handleFaceoffWin = (winner: Song, loser: Song) => {
    // A beat is already playing: swallow the tap whole so
    // a rapid second tap can never double-commit.
    if (faceoffBeatRef.current) return;
    if (lock()) return;
    settledPairsRef.current.add(pairKey(winner.id, loser.id));
    // Seat the winner directly above the loser; the commit
    // funnel carries the reordered list like any other edit.
    const without = masterList.filter((s) => s.id !== winner.id);
    const loserIdx = without.findIndex((s) => s.id === loser.id);
    const reordered =
      loserIdx === -1
        ? masterList
        : [
            ...without.slice(0, loserIdx),
            winner,
            ...without.slice(loserIdx),
          ];
    if (loserIdx !== -1) {
      void syncRankingsToDatabase(triageMap, reordered);
    }
    // The commit above lands exactly as it always has. What
    // follows — the advance to the next card — is captured
    // now, with the same decisions in the same order, and
    // only its timing moves: the pick beat plays first.
    let advance: () => void;
    if (card.kind === 'faceoff' && card.closing) {
      advance = () => {
        closingServedRef.current += 1;
        serveClosingOrPayoff(reordered, triageMap);
      };
    } else if (pendingMilestoneRef.current) {
      // A milestone that triggered on the verdict that
      // queued this face-off takes its card now the pair
      // is settled.
      const milestone = pendingMilestoneRef.current;
      pendingMilestoneRef.current = null;
      advance = () => setCard({ kind: 'milestone', milestone });
    } else {
      advance = () => serveNextSong(triageMap, scopeSongs);
    }
    // Reduced motion: no beat at all — advance immediately,
    // exactly as before.
    if (reduceMotion) {
      advance();
      return;
    }
    // The pick beat, in phases. The winner expands to fill
    // the whole face-off area while the loser shrinks away
    // (480ms ease-out) and holds settled (~150ms). Then the
    // captured advance runs UNDER COVER: a curtain showing
    // the winning song mounts in the same commit as the
    // next card, so the swap itself is never seen — and the
    // curtain then slides up (400ms, accelerating) to
    // reveal the next screen standing beneath it. The beat
    // guard stays up for the whole sequence, and the timer
    // ref chains the phases so the unmount cleanup always
    // holds the one live timer.
    faceoffBeatRef.current = true;
    setFaceoffPick(winner.id);
    faceoffTimerRef.current = window.setTimeout(() => {
      // A curtain reveal is never a flip reveal — keep the
      // flip latch from leaking across beats.
      flipAdvanceRef.current = false;
      coveredAdvanceRef.current = true;
      setCurtain({ song: winner, lifting: false });
      advance();
      // A breath for the cover commit — and the entrance-
      // suppression latch — to land before the lift starts.
      faceoffTimerRef.current = window.setTimeout(() => {
        setCurtain((c) => (c ? { ...c, lifting: true } : c));
        faceoffTimerRef.current = window.setTimeout(() => {
          faceoffTimerRef.current = null;
          faceoffBeatRef.current = false;
          setFaceoffPick(null);
          setCurtain(null);
        }, 400);
      }, 50);
    }, 630);
  };

  /** A drag reorder on the payoff's full list, committed:
   *  the new in-scope order is spliced back into the master
   *  list at exactly the slots the in-scope songs occupy
   *  (everything else keeps its place), and the result rides
   *  the same commit funnel as a face-off win. */
  const handlePayoffReorder = (nextOrder: Song[]) => {
    const ids = new Set(nextOrder.map((s) => s.id));
    let cursor = 0;
    const nextMaster = masterList.map((s) =>
      ids.has(s.id) ? nextOrder[cursor++] : s
    );
    if (cursor !== nextOrder.length) return;
    void syncRankingsToDatabase(triageMap, nextMaster);
  };

  const handleKeepGoing = () => {
    // The payoff was the opening's interrupt: the shared
    // pacing clock starts from the count it interrupted
    // at, so the widened phase's first setlist games wait
    // out the same gap a milestone would.
    payoffInterruptDealtRef.current = FULL_ORDER.filter(
      (s) => triageMap[s.id] !== undefined
    ).length;
    verdictsSinceFaceoffRef.current = 0;
    if (plan.scopedPath) {
      // A scoped sorter's "Sort more songs" keeps the
      // promise the picker made: the same scope, dealt on
      // in the widened rhythm — the path does not widen.
      // (No deck_widened event: that beat names the
      // duo-to-catalog widening, and this isn't it.)
      setPlan({ ...plan, phase: 'wide' });
      const next = plan.dealList.find(
        (s) => triageMap[s.id] === undefined
      );
      if (next) {
        setCard({ kind: 'song', song: next });
      } else {
        window.setTimeout(() => finishAll(), 0);
      }
      return;
    }
    // The funnel's widening beat: the payoff's "Sort more
    // songs" tap, once per session.
    trackAnalytics('deck_widened', { oncePerSession: true });
    // The Thread's keep-sorting widening, verbatim: the path
    // opens to the full catalog and the deck deals what is
    // left, in the triage sections order.
    saveSortPath({ kind: 'all' });
    setPlan({
      phase: 'wide',
      dealList: FULL_ORDER,
      scopeIds: null,
      scopedPath: false,
      isDuoScope: false,
    });
    const next = FULL_ORDER.find((s) => triageMap[s.id] === undefined);
    if (next) {
      setCard({ kind: 'song', song: next });
    } else {
      window.setTimeout(() => finishAll(), 0);
    }
  };

  /** The picker gate's choice: the path is stored (and
   *  mirrored, like any path choice), the plan re-derives
   *  in that scope, and the deck deals. The legacy flow's
   *  choosePath, with the deck standing where the legacy
   *  sections stood. */
  const choosePath = (next: SortPath) => {
    saveSortPath(next);
    const nextPlan = deriveDeckPlan(triageMap, next, null);
    setPlan(nextPlan);
    setPickerOpen(false);
    setCard(deriveInitialCard(nextPlan, triageMap));
    verdictsSinceFaceoffRef.current =
      nextPlan.dealList.filter(
        (s) => triageMap[s.id] !== undefined
      ).length % 5;
  };

  /** "Keep going" on a milestone card: deal whatever the
   *  widened deck has left. When nothing is left, albums
   *  may still be queued behind the card just dismissed
   *  (one album per card, and the final verdict can owe
   *  several): serve the next one in completion order
   *  instead of finishing — the finish waits for the
   *  last of them. Mid-sort this never chains: while
   *  songs remain, a queued album waits for its own
   *  eligible verdict boundary like any held album.
   *  ("Take a break" is the plain exit; every verdict is
   *  already persisted by its own write, so there is
   *  nothing extra to save.) */
  const handleMilestoneContinue = () => {
    const next = plan.dealList.find(
      (s) => triageMap[s.id] === undefined
    );
    if (next) {
      setCard({ kind: 'song', song: next });
      return;
    }
    const queued = heldAlbumsRef.current[0];
    if (queued) {
      heldAlbumsRef.current = heldAlbumsRef.current.slice(1);
      setCard({
        kind: 'milestone',
        milestone: composeAlbumMilestone(
          queued.album,
          triageMap,
          masterList,
          FULL_ORDER.filter((s) => triageMap[s.id] !== undefined)
            .length
        ),
      });
      return;
    }
    window.setTimeout(() => finishAll(), 0);
  };

  /** Leaving a setlist game — by a pick or by Skip —
   *  deals whatever the widened deck has left, exactly
   *  like a milestone card's "Keep going"; a game served
   *  on the final verdict finishes instead. */
  const leaveSetlistGame = () => {
    const next = plan.dealList.find(
      (s) => triageMap[s.id] === undefined
    );
    if (next) {
      setCard({ kind: 'song', song: next });
    } else {
      window.setTimeout(() => finishAll(), 0);
    }
  };

  /** A setlist pick: the tapped song takes its new seat —
   *  the bottom of its bucket on a cut, the top on an
   *  encore — and everyone else in the bucket keeps their
   *  relative order. The move is a within-bucket splice
   *  of the master list, committed through the payoff
   *  reorder path (the same splice-back + sync the drag
   *  lists use), so the bucket block stays intact and the
   *  seat persists like any other order the fan set. */
  const handleSetlistPick = (game: SetlistGameData, song: Song) => {
    if (setlistActedRef.current === game.id) return;
    setlistActedRef.current = game.id;
    const seated = masterList.filter(
      (s) => triageMap[s.id] === game.bucket
    );
    const picked = seated.find((s) => s.id === song.id);
    if (picked) {
      const rest = seated.filter((s) => s.id !== song.id);
      handlePayoffReorder(
        game.framing === 'cut'
          ? [...rest, picked]
          : [picked, ...rest]
      );
    }
    leaveSetlistGame();
  };

  /** Skip on a setlist game: nothing moves, and the
   *  trigger stays consumed — the threshold advanced and
   *  the queue entry was spent when the game served. */
  const handleSetlistSkip = (game: SetlistGameData) => {
    if (setlistActedRef.current === game.id) return;
    setlistActedRef.current = game.id;
    leaveSetlistGame();
  };

  const total = scopeSongs.length;
  const position =
    card.kind === 'song' ? Math.min(dealtCount + 1, total) : dealtCount;

  // Mid-deck exit: every verdict is already committed, so
  // leaving is just navigation. It lands on Orientation, not
  // the dashboard (Mark, Dec 10, 2026): the dashboard has
  // little value for a new user mid-sort, while Orientation
  // is the page that explains the project and offers the
  // way back in.
  const handleExit = () => navigateTo('orientation');

  // The payoff's share card data — always the opening
  // tranche (Blue + Pinkerton), whatever scope the deck is
  // in when the payoff shows: the tranche's ordered list
  // (real buckets only, master order — the same derivation
  // rankedInScope makes, pinned to the duo ids).
  const duoShareOrder = masterList.filter(
    (s) => DUO_IDS.has(s.id) && isRealBucket(triageMap[s.id])
  );

  // The deck header — counter and progress — sits on the
  // card's gray base: white text, its track a white
  // wash. The safe-area top padding lives on the
  // wrappers in each card branch. On song cards the insight
  // ticker sits directly under the progress bar, in a
  // fixed-height slot so the layout never shifts as
  // insights come and go. Face-off cards get the header
  // standing in flow above the two panels on the top song's
  // treatment, so the panels split the remaining height into
  // two equal halves and each title centers in its own half.
  const renderHeader = () => {
    const { label: headerLabel, progress: headerProgress } = headerCounts(
      position,
      dealtCount,
      total,
      plan.phase === 'wide'
    );
    const headerClose = handleExit;
    return (
      <div className="px-4 pb-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <span className="shrink-0 text-base font-black text-white">
            {headerLabel}
          </span>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={headerClose}
              aria-label="Close"
              className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/70 text-sm font-black text-slate-500 transition-all hover:text-[#0C1220] active:scale-[0.95]"
            >
              ✕
            </button>
          </div>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/30">
          <div
            className="h-full rounded-full bg-[#FFC72C] transition-all duration-300"
            style={{ width: `${headerProgress}%` }}
          />
        </div>
      </div>
    );
  };

  // A card revealed under a cover — the curtain lift or a
  // verdict exit overlay — skips its entrance animation:
  // the cover's motion was its transition. Every other
  // arrival keeps its entrance exactly as before.
  const entranceSuppressed = suppressedEntranceKey === currentCardKey;
  // A verdict's reveal flips in instead of standing
  // suppressed.
  const flipIn = !reduceMotion && flipEntranceKey === currentCardKey;

  // The verdict overlay's header shows the snapshot's own
  // counts, run through the same stint transform as the
  // live header.
  const overlayCounts = verdictOverlay
    ? headerCounts(
        verdictOverlay.position,
        verdictOverlay.dealtCount,
        verdictOverlay.total,
        verdictOverlay.widened
      )
    : null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-40 flex h-[100dvh] flex-col overscroll-none bg-white"
      style={stableHeight !== null ? { height: stableHeight } : undefined}
    >
      {/* Card entrances: a new card slides forward into place
          instead of hard-cutting, so the deck reads as one
          journey. Pure presentation — each animated element
          is keyed by its card's identity, so the animation
          fires exactly once per new card and never replays
          on re-renders of the same card (ticker updates,
          preview state). The progress header and ticker
          slot sit outside the animated elements and never
          move. A verdict's fly-off is not CSS at all — the
          Web Animations API (runVerdictExit) plays it on
          the tapped card's snapshot overlay while the next
          card renders beneath, entrance suppressed, so the
          two never share the screen. With reduced motion
          the classes are never applied (and the media query
          below is a second guard), so every swap is
          instant, as before. */}
      <style>{`
        @keyframes instant-card-in {
          from { transform: translateX(28px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .instant-card-in { animation: instant-card-in 220ms ease-out both; }
        @keyframes instant-rise-in {
          from { transform: translateY(14px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .instant-rise-in { animation: instant-rise-in 260ms ease-out both; }
        .instant-arrive-in { animation: instant-rise-in 300ms ease-out both; }
        /* The verdict reveal's entrance — the revealed
           screen flips in from edge-on. The delay holds it
           edge-on (invisible) under the exit overlay until
           the flip exit lands (FLIP_EXIT_MS, 340ms), then
           it turns the last stretch into place. */
        @keyframes instant-flip-in {
          from { transform: perspective(900px) rotateY(-90deg); opacity: 0.35; }
          to { transform: perspective(900px) rotateY(0deg); opacity: 1; }
        }
        .instant-flip-in { animation: instant-flip-in 260ms ease-out both; animation-delay: 300ms; }
        /* Face-off cover sizing. A half's square box is as
           tall as the half leaves it (half height less the
           2rem that lives in this calc), capped at 46vw so
           the title column keeps its floor. The curtain
           replica's box runs the same rule against its own
           container, whose py-4 already holds the 2rem, so
           the two land at the same size and nothing jumps
           when the curtain lifts. On wide screens (sm up)
           both caps become a flat 240px: at desktop widths
           46vw is enormous and the height term alone would
           give a ~380px cover hugging the left edge (Mark's
           Mac playtest, Dec 8, 2026). Below sm the rules are
           exactly the values the halves carried inline. */
        .instant-faceoff-cover { height: min(calc(100% - 2rem), 46vw); }
        .instant-curtain-cover { height: min(100%, 46vw); }
        @media (min-width: 640px) {
          .instant-faceoff-cover { height: min(calc(100% - 2rem), 240px); }
          .instant-curtain-cover { height: min(100%, 240px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .instant-card-in, .instant-rise-in, .instant-arrive-in, .instant-flip-in { animation: none !important; }
          .instant-curtain { transition: none !important; }
        }
      `}</style>
        {pickerOpen && (
          // The picker gate ('triage' step arrivals only):
          // the scope choice stands where the legacy flow
          // kept it — before the deck deals. The overlay
          // covers the shell's chrome, so the screen
          // carries its own exit; the field is the app's
          // pale-blue home field the picker has always
          // stood on. Choosing deals the deck in that
          // scope (choosePath); nothing else about the
          // deck changes.
          <div
            className="flex min-h-0 flex-1 flex-col overflow-y-auto"
            style={{ backgroundColor: '#E9F4FC' }}
          >
            <div
              className="mx-auto w-full max-w-2xl px-4 pb-10"
              style={{
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
            >
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleExit}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/70 text-sm font-black text-slate-500 transition-all hover:text-[#0C1220] active:scale-[0.95]"
                >
                  ✕
                </button>
              </div>
              <SortPathPicker
                albumsGrouped={ALBUM_GROUPS}
                initial={null}
                onChoose={choosePath}
              />
            </div>
          </div>
        )}
        {!pickerOpen && card.kind === 'song' && (
          <div
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
            style={{ backgroundColor: CARD_GRAY }}
          >
            {/* The hazy fill spans the FULL card — from
                the very top, behind the deck header, down
                to the verdict sheet (opaque white, standing
                over it). No gray band: the header elements
                sit on the fill + scrim, whose top edge is
                its darkest, so the counter, progress bar
                and ticker stay readable. The fill is the
                card's static backdrop layer — it changes
                with the song and never rides the body's
                entrance slide; the title, the sharp cover
                and the sheet move over it. */}
            <GhostCover cover={coverFor(card.song)} />
            <div
              className="relative shrink-0"
              style={{
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
            >
              {renderHeader()}
              <div className="px-4 sm:px-6">
                <div className={reduceMotion ? 'min-h-7' : 'h-7'}>
                  {ticker && (
                    <TickerLine
                      key={ticker.id}
                      insight={ticker}
                      reduceMotion={reduceMotion}
                    />
                  )}
                </div>
              </div>
            </div>
            {/* The card body — title block and verdict sheet
                together — is the entrance-animated element,
                keyed by song so each new song slides in once.
                It never plays an exit itself: on a verdict the
                deck advances in the same tick and the tapped
                card's snapshot overlay (rendered at the deck's
                end) flies off over the top, this card already
                standing beneath it. The header and ticker slot
                above stay put. */}
            <div
              key={`song:${card.song.id}`}
              className={`relative flex min-h-0 flex-1 flex-col${
                reduceMotion
                  ? ''
                  : flipIn
                    ? ' instant-flip-in'
                    : entranceSuppressed
                      ? ''
                      : ' instant-card-in'
              }`}
            >
            {/* The content zone — the band between the
                header and the verdict sheet. The title
                stack stands first and never shrinks; the
                sharp cover centers in whatever height the
                zone leaves it, sized by that remaining
                height (capped at 250px) — on a short
                screen the cover gives, the title doesn't.
                With no cover to show, the stack centers
                in the zone as it did before. */}
            <div
              className={`relative flex min-h-0 flex-1 flex-col items-center overflow-hidden px-6 py-6 text-center${
                coverFor(card.song) ? '' : ' justify-center'
              }`}
            >
              <div className="relative flex shrink-0 flex-col items-center">
                <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-6xl">
                  {card.song.title}
                </h2>
                <div className="mt-6">
                  <DeckPreviewButton
                    key={card.song.id}
                    song={card.song}
                  />
                </div>
              </div>
              {coverFor(card.song) && (
                <div className="relative flex min-h-0 w-full flex-1 items-center justify-center pt-6">
                  <SharpCover
                    cover={coverFor(card.song)}
                    className="h-full max-h-[250px] w-auto max-w-full"
                  />
                </div>
              )}
            </div>
            <div className="shrink-0 rounded-t-2xl bg-white shadow-[0_-8px_28px_rgba(12,18,32,0.12)]">
              <div
                className="grid grid-cols-3 gap-2.5 px-4 pt-4 sm:px-6"
                style={{
                  paddingBottom:
                    'max(1rem, env(safe-area-inset-bottom))',
                }}
              >
                {VERDICTS.map((v) => (
                  <button
                    key={v.bucket}
                    type="button"
                    onClick={() => handleVerdict(card.song, v.bucket)}
                    className="cursor-pointer rounded-2xl bg-[#F1F5F9] px-2 py-3 text-sm font-black text-[#0C1220] transition-all hover:bg-[#E2E8F0] active:scale-[0.98]"
                  >
                    <span className="block">
                      <span className="mr-1.5" aria-hidden="true">
                        {v.emoji}
                      </span>
                      {v.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-slate-500">
                      {v.descriptor}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            </div>
          </div>
        )}

        {!pickerOpen && card.kind === 'faceoff' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div
              className="relative shrink-0"
              style={{
                backgroundColor: CARD_GRAY,
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
            >
              <div className="relative">{renderHeader()}</div>
            </div>
            <div
              key={`faceoff:${pairKey(card.a.id, card.b.id)}`}
              className={`relative flex min-h-0 flex-1 flex-col${
                reduceMotion
                  ? ''
                  : flipIn
                    ? ' instant-flip-in'
                    : entranceSuppressed
                      ? ''
                      : ' instant-card-in'
              }`}
              // The halves' own gray base stands behind
              // them for the whole beat: when the loser
              // fades out mid-collapse, whatever it leaves
              // uncovered reads as this gray — never the
              // deck root's white showing through (the
              // white band Mark caught on Dec 8, 2026).
              style={{ backgroundColor: CARD_GRAY }}
            >
              {[card.a, card.b].map((song) => {
                const beaten = faceoffPick !== null && faceoffPick !== song.id;
                const foe = song.id === card.a.id ? card.b : card.a;
                return (
                  <div
                    key={song.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${song.title} — ${song.album}`}
                    onClick={() => handleFaceoffWin(song, foe)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleFaceoffWin(song, foe);
                      }
                    }}
                    className="relative flex min-h-0 cursor-pointer flex-row items-center gap-4 overflow-hidden px-4 text-left outline-none focus-visible:shadow-[inset_0_0_0_3px_rgba(255,255,255,0.9)] sm:justify-center"
                    style={{
                      backgroundColor: CARD_GRAY,
                      // Winner takes the screen: at rest the
                      // halves split the area evenly; on a pick
                      // the loser's flex collapses to zero —
                      // fading as it shrinks — and the winner
                      // grows into the whole area, its cover
                      // growing with the freed height until
                      // the 46vw cap takes over.
                      flexGrow: beaten ? 0 : 1,
                      flexShrink: 1,
                      flexBasis: '0%',
                      opacity: beaten ? 0 : 1,
                      transition:
                        'flex-grow 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 480ms ease-out',
                    }}
                  >
                    {/* The half IS the cover's zone: its own
                        artwork hazes the half edge-to-edge.
                        The composition is horizontal (Dec 8,
                        2026, owner's redesign — the centered
                        title / cover / button stack this
                        replaced first clipped, then only fit
                        by shrinking everything): the sharp
                        cover at the LEFT in a square box sized
                        by the half's height and capped at
                        46vw so the title column keeps its
                        floor, the preview button overlaid on
                        the cover's bottom-right corner, and
                        the title in the column to the right,
                        vertically centered, wrapping there if
                        it needs to — never truncated, and
                        nothing stacks, so there is no vertical
                        budget left to blow. The cover names
                        the album, so no text line has to.
                        On wide screens (sm up) the same parts
                        compose as a centered group instead:
                        the cover capped at 240px (the
                        instant-faceoff-cover class), the title
                        sized to its content up to a max width,
                        and the pair centered in the half — at
                        desktop widths the phone composition
                        left the group hugging the left edge
                        with most of the half empty (Mark's
                        Mac playtest, Dec 8, 2026). The winner
                        expansion inherits the centering, so
                        the settled winner stays composed too.
                        The half carries NO vertical padding:
                        the pick collapse (flex-grow to 0)
                        floors at the half's own vertical
                        padding — with py-4 the loser stalled
                        at exactly 32pt tall, faded to
                        transparent over the deck root's
                        white, and read as a white band for
                        the rest of the beat (Mark's
                        recording, Dec 8, 2026). The 2rem of
                        vertical breathing room lives in the
                        cover's height calc instead, which
                        reproduces the old content height
                        exactly. */}
                    <GhostCover cover={coverFor(song)} />
                    <div
                      className="instant-faceoff-cover relative shrink-0"
                      style={{ aspectRatio: '1 / 1' }}
                    >
                      <SharpCover
                        cover={coverFor(song)}
                        className="h-full w-full"
                      />
                      {/* The preview rides ON the cover —
                          one button per song, so the fan can
                          listen before picking. It fades out
                          the moment a pick starts so the
                          winner's beat is cover-and-title
                          only, matching the curtain that
                          follows it. Its wrapper stops the
                          tap's propagation, so pressing play
                          can never register as a pick. (The
                          half is a role="button" div — a real
                          <button> can't hold the preview
                          button inside it.) */}
                      <div
                        className="absolute bottom-2 right-2"
                        style={{
                          opacity: faceoffPick !== null ? 0 : 1,
                          transition: 'opacity 480ms ease-out',
                          pointerEvents:
                            faceoffPick !== null ? 'none' : 'auto',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DeckPreviewButton
                          key={song.id}
                          song={song}
                          medium
                        />
                      </div>
                    </div>
                    <span className="relative min-w-0 flex-1 text-3xl font-black leading-tight text-white sm:flex-none sm:max-w-md sm:text-4xl">
                      {song.title}
                    </span>
                  </div>
                );
              })}
              {/* The seam: a hairline so same-album halves
                  (identical colors) still read as two songs.
                  Above the panels, below the VS badge. Both
                  fade out the moment a pick starts, so
                  neither slices through the winner's
                  full-screen beat. */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-1/2 z-[5] h-[2px] -translate-y-1/2 bg-white/30 transition-opacity duration-[480ms] ${
                  faceoffPick !== null ? 'opacity-0' : ''
                }`}
              />
              <span
                className={`pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFC72C] text-sm font-black text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)] transition-opacity duration-[480ms] ${
                  faceoffPick !== null ? 'opacity-0' : ''
                }`}
              >
                VS
              </span>
            </div>
          </div>
        )}

        {!pickerOpen && card.kind === 'milestone' && (
          <div
            key={`milestone:${card.milestone.id}`}
            className={`flex min-h-0 flex-1 flex-col${
              reduceMotion
                ? ''
                : flipIn
                  ? ' instant-flip-in'
                  : entranceSuppressed
                    ? ''
                    : ' instant-rise-in'
            }`}
          >
            <MilestoneCard
              milestone={card.milestone}
              rankedSongs={rankedInScope(masterList, triageMap)}
              triageMap={triageMap}
              onRebucket={(song, bucket) =>
                setSongBucket(song.id, bucket)
              }
              onReorder={handlePayoffReorder}
              onKeepGoing={handleMilestoneContinue}
              onShack={() => navigateTo('lore')}
              communityLists={communityMasterLists}
              communityMaps={communityTriageMaps}
              communityLoaded={communityLoaded}
            />
          </div>
        )}

        {!pickerOpen && card.kind === 'setlist' && (
          <div
            key={`setlist:${card.game.id}`}
            className={`flex min-h-0 flex-1 flex-col${
              reduceMotion
                ? ''
                : flipIn
                  ? ' instant-flip-in'
                  : entranceSuppressed
                    ? ''
                    : ' instant-rise-in'
            }`}
          >
            <SetlistCard
              game={card.game}
              onPick={(song) => handleSetlistPick(card.game, song)}
              onSkip={() => handleSetlistSkip(card.game)}
            />
          </div>
        )}

        {!pickerOpen && card.kind === 'payoff' && (
          <div
            key="payoff"
            className={`flex min-h-0 flex-1 flex-col${
              reduceMotion
                ? ''
                : flipIn
                  ? ' instant-flip-in'
                  : entranceSuppressed
                    ? ''
                    : ' instant-arrive-in'
            }`}
          >
            <Payoff
              order={rankedInScope(masterList, triageMap)}
              onKeepGoing={handleKeepGoing}
              onReorder={handlePayoffReorder}
              onShack={() => navigateTo('lore')}
              shareSongs={duoShareOrder}
              username={userProfile?.username ?? undefined}
            />
          </div>
        )}

        {/* The curtain: the winning song, full-screen. It
            mounts in the same commit as the advance it
            covers, laid out to match the expanded winner
            panel exactly — the spacer above the title block
            replicates the face-off header's metrics (same
            safe-area padding, same row and progress heights)
            so the title sits at the very spot the
            winner's just settled, on the same cover
            treatment; the header's own UI simply falls under
            the flat field. Then the whole sheet slides up and off,
            revealing the next screen standing beneath it.
            It swallows taps by standing in front of
            everything for the lift's duration. */}
        {curtain && (
          <div
            aria-hidden="true"
            className="instant-curtain absolute inset-0 z-50 flex flex-col"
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
            <div
              className="relative"
              style={{
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
            >
              <div className="px-4 pb-3 sm:px-6">
                <div className="h-8" />
                <div className="mt-2 h-2.5" />
              </div>
            </div>
            {/* The replica's treatment fills the same zone
                the expanded winner panel's fills — the
                whole area under the header spacer — and
                its composition is the winner's, built the
                same way: the sharp cover at the left in the
                same square box (same height rule, so it
                lands at the same size), the title in the
                column beside it. The preview button is not
                replicated — the live winner's has faded out
                by the time the curtain stands, and being
                overlaid on the cover it leaves no geometry
                behind. So nothing jumps when the curtain
                lifts. */}
            <div className="relative flex min-h-0 flex-1 flex-row items-center gap-4 overflow-hidden px-4 py-4 text-left sm:justify-center">
              <GhostCover cover={coverFor(curtain.song)} />
              <div
                className="instant-curtain-cover relative shrink-0"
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
          </div>
        )}

        {/* The verdict overlay: the tapped card, preserved
            whole — header, ticker, title block, verdict
            sheet — as an opaque full-deck snapshot standing
            in exactly the place the live card stood, on the
            same cover treatment. The deck advanced in the same tick
            as the tap, so the next screen is already rendered
            beneath it; the overlay's body plays the verdict's
            fly-off (runVerdictExit, driven by the mount
            effect) while the overlay root stays opaque, and
            when the exit lands the overlay simply unmounts —
            the next screen was there all along. It swallows
            taps by standing in front of everything, like the
            curtain. The header counts and ticker are the
            tap-time snapshot: the live header underneath has
            already moved on to the next card. The preview
            button stands in its resting state — the live one
            unmounted with its card, stopping any preview. */}
        {verdictOverlay && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-50 flex flex-col overflow-hidden"
            style={{ backgroundColor: CARD_GRAY }}
          >
            {/* The replica's hazy fill spans the full
                card, exactly as the live card's does —
                from the very top, behind the snapshot
                header, down to the sheet. It stands at
                the root, static like the header: the
                fly-off moves the body (title, sharp cover
                and sheet) over it, the same layering as
                the live card's entrance slide. */}
            <GhostCover cover={coverFor(verdictOverlay.song)} />
            <div
              className="relative shrink-0"
              style={{
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
            >
              <div className="px-4 pb-3 sm:px-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-base font-black text-white">
                    {overlayCounts?.label}
                  </span>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-sm font-black text-slate-500">
                    ✕
                  </div>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/30">
                  <div
                    className="h-full rounded-full bg-[#FFC72C]"
                    style={{
                      width: `${overlayCounts?.progress ?? 0}%`,
                    }}
                  />
                </div>
              </div>
              <div className="px-4 sm:px-6">
                <div className="h-7">
                  {verdictOverlay.ticker && (
                    <div className="flex h-full items-center justify-center">
                      <div className="flex max-w-full items-center overflow-hidden rounded-full bg-white/20 px-3.5 py-1">
                        <span className="inline-block whitespace-nowrap text-sm font-medium text-white">
                          {verdictOverlay.ticker.text}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div
              ref={songBodyRef}
              className="relative flex min-h-0 flex-1 flex-col"
            >
              {/* The replica's content zone mirrors the
                  live card's exactly — the title stack,
                  then the sharp cover centered in the
                  height the zone leaves it; the fill stands
                  at the root (above), spanning behind the
                  header and this zone alike, so the
                  snapshot matches the card it preserves. */}
              <div
                className={`relative flex min-h-0 flex-1 flex-col items-center overflow-hidden px-6 py-6 text-center${
                  coverFor(verdictOverlay.song)
                    ? ''
                    : ' justify-center'
                }`}
              >
                <div className="relative flex shrink-0 flex-col items-center">
                  <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-6xl">
                    {verdictOverlay.song.title}
                  </h2>
                  <div className="mt-6">
                    <div
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border backdrop-blur-sm"
                      style={{
                        color: '#FFFFFF',
                        borderColor: 'rgba(255,255,255,0.4)',
                        backgroundColor: 'rgba(255,255,255,0.2)',
                      }}
                    >
                      <span className="ml-0.5 text-lg font-black leading-none">
                        ▶
                      </span>
                    </div>
                  </div>
                </div>
                {coverFor(verdictOverlay.song) && (
                  <div className="relative flex min-h-0 w-full flex-1 items-center justify-center pt-6">
                    <SharpCover
                      cover={coverFor(verdictOverlay.song)}
                      className="h-full max-h-[250px] w-auto max-w-full"
                    />
                  </div>
                )}
              </div>
              <div className="shrink-0 rounded-t-2xl bg-white shadow-[0_-8px_28px_rgba(12,18,32,0.12)]">
                <div
                  className="grid grid-cols-3 gap-2.5 px-4 pt-4 sm:px-6"
                  style={{
                    paddingBottom:
                      'max(1rem, env(safe-area-inset-bottom))',
                  }}
                >
                  {VERDICTS.map((v) => (
                    <div
                      key={v.bucket}
                      className="rounded-2xl bg-[#F1F5F9] px-2 py-3 text-center text-sm font-black text-[#0C1220]"
                    >
                      <span className="block">
                        <span className="mr-1.5" aria-hidden="true">
                          {v.emoji}
                        </span>
                        {v.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] font-semibold text-slate-500">
                        {v.descriptor}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}

/**
 * The song card's preview button: the triage deck's playback
 * approach (the shared AudioPreviewButton's) in the white
 * finish that reads on the cover treatment — the
 * verified PREVIEW_MAP URL, the app-wide kill-all-audio
 * convention so only one preview ever plays at a time, and
 * playback that ends with the card: the button is keyed by
 * song and unmounts on any card change (verdict, face-off,
 * payoff, exit), and its cleanup pauses whatever is
 * playing. A song with no mapped preview renders nothing
 * (the map covers the full catalog).
 */
function DeckPreviewButton({
  song,
  small = false,
  medium = false,
}: {
  song: Song;
  small?: boolean;
  /** 44px — the face-off halves' size since the Dec 8, 2026
   *  horizontal redesign, where the button overlays the
   *  cover's bottom-right corner. */
  medium?: boolean;
}) {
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

  // Unmount cleanup — the card-change stop.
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
      className={`flex ${small ? 'h-10 w-10' : medium ? 'h-11 w-11' : 'h-14 w-14'} shrink-0 cursor-pointer items-center justify-center rounded-full border backdrop-blur-sm transition-all duration-200 active:scale-[0.95] ${
        isPlaying
          ? 'border-transparent bg-[#FFC72C] text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)]'
          : ''
      }`}
      style={
        isPlaying
          ? undefined
          : {
              color: '#FFFFFF',
              borderColor: 'rgba(255,255,255,0.4)',
              backgroundColor: 'rgba(255,255,255,0.2)',
            }
      }
    >
      {isLoading ? (
        <span
          className={`block animate-spin rounded-full border-2 border-current border-t-transparent ${
            small || medium ? 'h-4 w-4' : 'h-5 w-5'
          }`}
        />
      ) : isPlaying ? (
        <span
          className={`font-black leading-none tracking-tighter ${
            small || medium ? 'text-xs' : 'text-sm'
          }`}
        >
          ||
        </span>
      ) : (
        <span
          className={`ml-0.5 font-black leading-none ${
            small || medium ? 'text-sm' : 'text-lg'
          }`}
        >
          ▶
        </span>
      )}
    </button>
  );
}

/**
 * One ticker insight as a line of text on a
 * translucent pill, centered in the slot under the progress
 * bar — the pill's soft white wash
 * lifts the line off the cover treatment so it reads as its
 * own beat. It slides in
 * vertically (a short drop with a fade, ~300ms) whenever a
 * new insight takes the slot. The line is single-line and
 * never wraps or ellipsizes: if the text is wider than the
 * pill's cap, it pauses a beat after the slide-in and then
 * scrolls left once, inside the pill, at a steady reading
 * pace, until the end of the message has been fully in
 * view — then it stops and sits there until the card
 * changes. With reduced motion there is no slide and no
 * scroll: the text renders statically in the pill and may
 * wrap to two lines.
 */
function TickerLine({
  insight,
  reduceMotion,
}: {
  insight: Insight;
  reduceMotion: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [entered, setEntered] = useState(false);
  const [shift, setShift] = useState(0);
  const [scrollMs, setScrollMs] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    // Slide in: paint dropped and transparent, then release
    // on a double rAF so the transition actually runs.
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => setEntered(true));
    });
    // After the slide-in (300ms) plus a ~900ms pause, measure
    // the text against its window; if it overflows, scroll it
    // left once at ~45px/s until the end is fully in view.
    const scrollTimer = window.setTimeout(() => {
      const viewport = viewportRef.current;
      const text = textRef.current;
      if (!viewport || !text) return;
      const overflow = text.scrollWidth - viewport.clientWidth;
      if (overflow > 0) {
        setScrollMs(Math.max(700, Math.round((overflow / 45) * 1000)));
        setShift(-overflow);
      }
    }, 1200);
    // A resize that makes the text fit again snaps it home.
    const onResize = () => {
      const viewport = viewportRef.current;
      const text = textRef.current;
      if (!viewport || !text) return;
      if (text.scrollWidth - viewport.clientWidth <= 0) {
        setScrollMs(0);
        setShift(0);
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
      window.clearTimeout(scrollTimer);
      window.removeEventListener('resize', onResize);
    };
  }, [insight.id, reduceMotion]);

  if (reduceMotion) {
    return (
      <div className="flex items-center justify-center py-0.5">
        <div className="max-w-full rounded-full bg-white/20 px-3.5 py-1">
          <p className="text-center text-sm font-medium leading-snug text-white line-clamp-2">
            {insight.text}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex h-full items-center justify-center"
      style={{
        opacity: entered ? 1 : 0,
        transform: entered ? 'translateY(0)' : 'translateY(10px)',
        transition: 'opacity 300ms ease, transform 300ms ease',
      }}
    >
      <div className="flex max-w-full items-center overflow-hidden rounded-full bg-white/20 px-3.5 py-1">
        <div
          ref={viewportRef}
          className="min-w-0 overflow-hidden"
        >
          <span
            ref={textRef}
            className="inline-block whitespace-nowrap text-sm font-medium text-white"
            style={{
              transform: `translateX(${shift}px)`,
              transition: scrollMs
                ? `transform ${scrollMs}ms linear`
                : 'none',
            }}
          >
            {insight.text}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * A milestone beat in the widened deck: full-screen and
 * edge-to-edge like the payoff, in the payoff's type voice.
 * An album completion stands on the card's gray field with
 * the album's cover in a band under the headline, and
 * carries the album with it: a couple of fun facts
 * about the fan's take on it, the bucket tallies, and the
 * album's songs in the fan's current order — each with its
 * bucket on a chip that re-opens the verdict picker, so a
 * song can change buckets right there on the card. A count
 * checkpoint stands on the deck's pale-blue home field,
 * its headline and sub-line riding on a brand-blue slab. A
 * checkpoint card puts the fan's ranking under the headline as
 * the payoff's drag list on a white sheet — the break
 * doubles as a tune-up — and the card scrolls when the
 * lists need the room. The freshest insight rides as a
 * small line above the buttons — this is the surface
 * where it can't be missed. "Keep going" resumes the
 * deck; the payoff's trivia off-ramp is the card's one
 * break and closes every card.
 */
function MilestoneCard({
  milestone,
  rankedSongs,
  triageMap,
  onRebucket,
  onReorder,
  onKeepGoing,
  onShack,
  communityLists,
  communityMaps,
  communityLoaded,
}: {
  milestone: MilestoneData;
  /** Everything the fan has ranked so far, in order —
   *  a checkpoint card offers it as a drag list, paged
   *  in chunks of 10 so any stretch of the ranking can
   *  be tuned up, not just the top. */
  rankedSongs: Song[];
  /** The live triage map — the album sections read their
   *  songs' buckets from it, so a re-bucketing edit moves
   *  the list and the tallies in place. */
  triageMap: Record<string, TriageValue>;
  /** Re-bucket one song — the context's setSongBucket,
   *  the same funnel the deck's own verdicts write
   *  through, so the edit persists through the normal
   *  sync. Milestones are planned only inside the deck's
   *  verdict handler, so an edit here can never
   *  re-trigger, dismiss, or re-fire this card. */
  onRebucket: (song: Song, bucket: TriageValue) => void;
  onReorder: (nextOrder: Song[]) => void;
  onKeepGoing: () => void;
  onShack: () => void;
  /** The cached community rankings — context state this
   *  card only reads (no fetch of its own); the album
   *  facts' "most fans" line uses them when loaded. */
  communityLists: Song[][];
  communityMaps: Record<string, TriageValue>[];
  communityLoaded: boolean;
}) {
  const hasAlbums = milestone.albums.length > 0;
  const fg = hasAlbums ? '#FFFFFF' : '#0C1220';
  // The primary pill must contrast with the field: white
  // on the album card's gray field; the pale checkpoint
  // field takes the brand blue.
  const primaryBg = hasAlbums ? '#FFFFFF' : '#0072CE';
  const primaryFg = hasAlbums ? '#0C1220' : '#FFFFFF';
  const scrollRef = useRef<HTMLDivElement>(null);
  const showList = milestone.checkpoint !== null && rankedSongs.length > 1;

  // The drag list pages through the whole ranking in
  // chunks of 10. Page state is this card's own — the
  // card mounts fresh per milestone (keyed by milestone
  // id above), so every card starts on page 1.
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const pageCount = Math.max(
    1,
    Math.ceil(rankedSongs.length / PAGE_SIZE)
  );
  const safePage = Math.min(page, pageCount - 1);
  const chunkStart = safePage * PAGE_SIZE;
  const chunk = rankedSongs.slice(chunkStart, chunkStart + PAGE_SIZE);

  // The album sections' verdict picker: at most one
  // song's picker is open at a time.
  const [pickerSongId, setPickerSongId] = useState<string | null>(
    null
  );

  // The shared bottom block: the adopted insight, "Keep
  // going", and the payoff's trivia off-ramp — the one
  // break, exactly as the payoff presents it (the payoff
  // carries no dashboard button, and neither does this).
  const footer = (
    <div className="shrink-0 text-center">
      {milestone.insightText && (
        <p
          className="mb-4 text-sm font-semibold opacity-70"
          style={{ color: fg }}
        >
          {milestone.insightText}
        </p>
      )}
      <button
        type="button"
        onClick={onKeepGoing}
        className="w-full cursor-pointer rounded-full px-6 py-4 text-lg font-black shadow-[0_14px_30px_rgba(12,18,32,0.18)] transition-all active:scale-[0.98]"
        style={{ backgroundColor: primaryBg, color: primaryFg }}
      >
        Keep going
      </button>
      <div className="mt-5">
        <p
          className="text-xs font-semibold"
          style={{ color: fg, opacity: 0.6 }}
        >
          Need a break?
        </p>
        <button
          type="button"
          onClick={onShack}
          className="mt-0.5 cursor-pointer text-sm font-black transition-all hover:opacity-75 active:scale-[0.98]"
          style={{ color: fg }}
        >
          Play the Back to the Shack trivia game
        </button>
      </div>
    </div>
  );

  // The checkpoint's drag-list section — the checkpoint
  // layout's own.
  const dragSection = showList ? (
    <div className="mt-7 shrink-0">
      <p
        className="text-center text-xs font-semibold"
        style={{ color: fg, opacity: 0.7 }}
      >
        Drag any song to move it.
      </p>
      {pageCount > 1 && (
        <div className="mt-1.5 flex items-center justify-center gap-1">
          <button
            type="button"
            aria-label="Previous 10 songs"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-2xl font-black leading-none transition-all active:scale-90 disabled:cursor-default disabled:opacity-25"
            style={{ color: fg }}
          >
            ‹
          </button>
          <span
            className="min-w-24 text-center text-xs font-bold"
            style={{ color: fg, opacity: 0.7 }}
          >
            {chunkStart + 1}–{chunkStart + chunk.length} of{' '}
            {rankedSongs.length}
          </span>
          <button
            type="button"
            aria-label="Next 10 songs"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage(safePage + 1)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-2xl font-black leading-none transition-all active:scale-90 disabled:cursor-default disabled:opacity-25"
            style={{ color: fg }}
          >
            ›
          </button>
        </div>
      )}
      <div className="mt-2.5 rounded-2xl bg-white px-3 py-2 shadow-[0_14px_30px_rgba(12,18,32,0.10)]">
        <RankedDragList
          key={safePage}
          songs={chunk}
          onReorder={onReorder}
          scrollRef={scrollRef}
          className="relative"
          rankOffset={chunkStart}
        />
      </div>
    </div>
  ) : null;

  // One album's section: the fun facts, the live tally
  // line, and the album's songs in the fan's current
  // order — each row carrying its bucket on a chip, and
  // a tap on the row opening the verdict picker so the
  // song can change buckets right there. Everything is
  // read live from the triage map, so an edit moves the
  // row, the tallies, and the facts in place.
  const renderAlbumSection = (album: string) => {
    const songs = albumSongsInOrder(album, rankedSongs, triageMap);
    const tallies = albumTallyLine(album, triageMap);
    const facts = albumFacts(
      album,
      rankedSongs,
      communityLists,
      communityMaps,
      communityLoaded
    );
    return (
      <div key={album} className="mt-6 shrink-0">
        {milestone.albums.length > 1 && (
          <h3 className="text-center text-xs font-black uppercase tracking-[0.18em] text-white/70">
            {album}
          </h3>
        )}
        {facts.length > 0 && (
          <div
            className={`space-y-1 text-center${
              milestone.albums.length > 1 ? ' mt-2' : ''
            }`}
          >
            {facts.map((line) => (
              <p key={line} className="text-base font-bold text-white">
                {line}
              </p>
            ))}
          </div>
        )}
        {tallies && (
          <p className="mt-2 text-center text-sm font-bold text-white/80">
            {tallies}
          </p>
        )}
        <div className="mt-3 rounded-2xl bg-white px-3 py-2 shadow-[0_14px_30px_rgba(12,18,32,0.10)]">
          {songs.map((song) => {
            const bucket = triageMap[song.id];
            if (bucket === undefined) return null;
            const rankIdx = rankedSongs.findIndex(
              (s) => s.id === song.id
            );
            const pickerOpen = pickerSongId === song.id;
            const chipLabel =
              VERDICTS.find((v) => v.bucket === bucket)?.label ?? '';
            return (
              <div key={song.id}>
                <button
                  type="button"
                  onClick={() =>
                    setPickerSongId(pickerOpen ? null : song.id)
                  }
                  aria-expanded={pickerOpen}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-all active:scale-[0.99]"
                >
                  {/* "#" FORM (Dec 9, 2026, later): same
                      ranked-list idiom as the drag lists —
                      Mark's call puts "#n" here too. The
                      cell widens w-6 → w-10 so "#218" fits
                      at text-sm without crowding the
                      title; row height is the py-2, which
                      doesn't move.
                      BOXED CHIP (Dec 10, 2026): the shared
                      RankChip (SharedUI) at the sm size —
                      the same recipe scaled to these denser
                      rows (24px chip, 13px numeral). The
                      '–' fallback for an unranked song
                      stays a plain glyph, no chip. */}
                  <span className="flex w-10 shrink-0 items-center justify-center">
                    {rankIdx >= 0 ? (
                      <RankChip size="sm" rank={rankIdx + 1} />
                    ) : (
                      <span className="text-sm font-black tabular-nums text-[#0072CE]">–</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-[#0C1220]">
                    {song.title}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${BUCKET_CHIP_CLASS[bucket]}`}
                  >
                    {chipLabel}
                  </span>
                </button>
                {pickerOpen && (
                  <div className="grid grid-cols-3 gap-2 px-1.5 pb-2 pt-0.5">
                    {VERDICTS.map((v) => (
                      <button
                        key={v.bucket}
                        type="button"
                        onClick={() => {
                          onRebucket(song, v.bucket);
                          setPickerSongId(null);
                        }}
                        className={`cursor-pointer rounded-2xl px-2 py-2.5 text-center transition-all active:scale-[0.97] ${
                          bucket === v.bucket
                            ? 'bg-[#DBEAFE] ring-2 ring-[#0072CE]'
                            : 'bg-[#F1F5F9] hover:bg-[#E2E8F0]'
                        }`}
                      >
                        <span className="block text-[13px] font-black text-[#0C1220]">
                          <span className="mr-1" aria-hidden="true">
                            {v.emoji}
                          </span>
                          {v.label}
                        </span>
                        <span className="mt-0.5 block text-[10px] font-semibold text-slate-500">
                          {v.descriptor}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const fieldStyle: React.CSSProperties = {
    backgroundColor: hasAlbums ? CARD_GRAY : '#E9F4FC',
    ...(hasAlbums
      ? {}
      : {
          backgroundImage:
            'radial-gradient(rgba(0,114,206,0.08) 1.2px, transparent 1.3px)',
          backgroundSize: '22px 22px',
        }),
    paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
    paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
  };

  if (!hasAlbums && !showList) {
    // Checkpoint-only card with too little ranked to
    // list: the sub-line carries the beat and the layout
    // is the original centered one.
    return (
      <div
        className="flex min-h-0 flex-1 flex-col px-6"
        style={fieldStyle}
      >
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
          <div className="w-full rounded-2xl bg-[#0072CE] px-5 py-5 text-center shadow-[0_14px_30px_rgba(12,18,32,0.10)]">
            <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-5xl">
              {milestone.headline}
            </h2>
            <p className="mt-3 text-base font-bold text-white/80">
              {milestone.sub}
            </p>
          </div>
        </div>
        {footer}
      </div>
    );
  }

  if (hasAlbums) {
    // Album card: the field is the card's gray, the
    // scroll lives in an inner container, and the
    // finished album's cover stands in a band under the
    // headline — the whole artwork sharp and whole over
    // its own haze, at a natural size, not a backdrop
    // stretched behind the whole scroll. The album
    // sections follow the cover band. The inner scroller
    // is the drag list's auto-scroll container, like the
    // payoff's root is for its own list.
    return (
      <div
        className="relative flex min-h-0 flex-1 flex-col"
        style={fieldStyle}
      >
        <div
          ref={scrollRef}
          className="relative min-h-0 flex-1 overflow-y-auto px-6"
        >
          <div className="flex min-h-full flex-col">
            <div className="shrink-0 pt-6 text-center">
              <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-5xl">
                {milestone.headline}
              </h2>
            </div>
            <div className="relative mt-5 flex h-64 shrink-0 items-center justify-center overflow-hidden rounded-2xl sm:h-72">
              <GhostCover
                cover={coverForAlbum(milestone.albums[0])}
              />
              <SharpCover
                cover={coverForAlbum(milestone.albums[0])}
                className="relative h-52 w-auto max-w-[85%] sm:h-56"
              />
            </div>
            {milestone.albums.map((album) =>
              renderAlbumSection(album)
            )}
            {showList && (
              <>
                {milestone.sub && (
                  <div className="mt-7 shrink-0 rounded-2xl bg-[#0072CE] px-5 py-5 text-center shadow-[0_14px_30px_rgba(12,18,32,0.10)]">
                    <p className="text-base font-bold text-white">
                      {milestone.sub}
                    </p>
                  </div>
                )}
                {dragSection}
              </>
            )}
            <div className="mt-auto shrink-0 pt-7">{footer}</div>
          </div>
        </div>
      </div>
    );
  }

  // Checkpoint-only card: headline up top, the drag list
  // on a white sheet under it — one chunk of 10 at a
  // time, with a slim pager stepping through the whole
  // ranking — buttons at the end of the scroll. The root
  // is the drag list's auto-scroll container, like the
  // payoff's root is for its own list.
  return (
    <div
      ref={scrollRef}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6"
      style={fieldStyle}
    >
      <div className="shrink-0 pt-6">
        <div className="rounded-2xl bg-[#0072CE] px-5 py-5 text-center shadow-[0_14px_30px_rgba(12,18,32,0.10)]">
          <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-5xl">
            {milestone.headline}
          </h2>
          <p className="mt-3 text-base font-bold text-white/80">
            {milestone.sub}
          </p>
        </div>
      </div>
      {dragSection}
      <div className="mt-auto shrink-0 pt-7">{footer}</div>
    </div>
  );
}

/**
 * A setlist game — the widened deck's second interrupt,
 * and the one that works while it entertains: five songs
 * from a bucket that just got big enough to argue about,
 * dealt as a concert problem. On a cut, one song loses
 * its place on the setlist and drops to the bottom of
 * its bucket; on an encore, one song closes the show and
 * rises to the top. Either pick is real ordering work —
 * the bucket's edges are where refinement would have
 * agonized anyway — committed through the deck's reorder
 * path the moment it's tapped. Skip spends the game
 * without moving anything. The card stands on the same
 * motif as the verdict and face-off cards (Mark, Dec 8,
 * 2026): the dealt group's top song supplies the hazy
 * cover fill over the card gray, the headline and the
 * premise line stand in white over it, and the premise
 * ends with the actual question the player is answering.
 * The five songs are their own translucent row cards on
 * the haze — cover at the left, title beside it, echoing
 * the face-off halves. The card never names the bucket
 * the songs came from — as far as the player is
 * concerned, it's just a concert that can't fit
 * them all.
 */
function SetlistCard({
  game,
  onPick,
  onSkip,
}: {
  game: SetlistGameData;
  onPick: (song: Song) => void;
  onSkip: () => void;
}) {
  const cut = game.framing === 'cut';
  // The fill's cover comes from the dealt group's top
  // song — highest-seated first is the deal's order.
  const topCover =
    game.songs.length > 0 ? coverFor(game.songs[0]) : null;
  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: CARD_GRAY }}
    >
      <GhostCover cover={topCover} />
      <div
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-6"
        style={{
          paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
          paddingBottom:
            'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="shrink-0 pt-6 text-center">
          <h2 className="text-4xl font-black leading-[1.05] text-white sm:text-5xl">
            You&rsquo;re at a Weezer concert.
          </h2>
          <p className="mt-3 text-base font-bold text-white/80">
            {cut
              ? 'The setlist only has room for four of these five. Which one goes?'
              : "The show's over and the crowd wants one more. Which song closes it?"}
          </p>
        </div>
        <div className="mt-7 flex shrink-0 flex-col gap-2.5">
          {game.songs.map((song) => {
            const cover = coverFor(song);
            return (
              <button
                key={song.id}
                type="button"
                onClick={() => onPick(song)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-left transition-all active:scale-[0.98]"
              >
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cover}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="h-14 w-14 shrink-0 rounded-lg bg-white/10" />
                )}
                <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-white">
                  {song.title}
                </span>
              </button>
            );
          })}
        </div>
        <div className="shrink-0 pt-5 text-center">
          <button
            type="button"
            onClick={onSkip}
            className="cursor-pointer text-sm font-black text-white/70 transition-all hover:text-white active:scale-[0.98]"
          >
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The ranked drag list — the payoff's signature surface,
 * shared with the checkpoint milestone cards, which offer
 * the same top-of-the-list tune-up mid-sort. The host
 * surface owns the scroll container and hands its ref
 * down; everything else about the drag lives here.
 */
function RankedDragList({
  songs,
  onReorder,
  scrollRef,
  className,
  rankOffset = 0,
}: {
  songs: Song[];
  onReorder: (nextOrder: Song[]) => void;
  /** The scroll container the list lives in — edge
   *  auto-scroll drives it while a drag rides its edges. */
  scrollRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
  /** Added to every displayed rank — a host paging
   *  through the ranking in chunks passes the number of
   *  songs ranked above the chunk it hands down. */
  rankOffset?: number;
}) {
  // ── Drag ranking ────────────────────────────────────
  // A pointer-based reorder, built to feel native: one
  // implementation for touch and mouse (the HTML5 drag
  // path is retired). Pointerdown on a row's ≡ handle
  // starts a session — the handle is touch-none, so a
  // drag that starts there never scrolls the page — and
  // past a few px the dragged row lifts into a floating
  // card that follows the pointer 1:1 while the siblings
  // slide on GPU transforms to open a gap at the target
  // slot (FLIP-style; the DOM order never changes mid-
  // drag). A haptic ticks each time the target slot
  // changes, the host's scroll container auto-scrolls
  // near its edges with the card staying glued to the
  // finger, and on release the card settles into the gap
  // before the new order commits once through onReorder
  // — or settles back with no write when nothing changed.
  const listRef = useRef<HTMLOListElement>(null);

  type DragSession = {
    pointerId: number;
    songId: string;
    from: number;
    to: number;
    tops: number[];
    heights: number[];
    shift: number;
    startPointerY: number;
    startClientY: number;
    lastClientY: number;
    dy: number;
    activated: boolean;
    settling: boolean;
  };
  const dragRef = useRef<DragSession | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const [dragView, setDragView] = useState<{
    songId: string;
    from: number;
    to: number;
    dy: number;
    shift: number;
    tops: number[];
    settling: boolean;
  } | null>(null);

  const triggerHaptic = (duration = 15) => {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(duration);
      } catch {
        /* haptics unavailable */
      }
    }
  };

  const syncDragView = () => {
    const d = dragRef.current;
    if (!d) return;
    setDragView({
      songId: d.songId,
      from: d.from,
      to: d.to,
      dy: d.dy,
      shift: d.shift,
      tops: d.tops,
      settling: d.settling,
    });
  };

  /** Recompute the dragged row's travel and target slot
   *  from the live pointer + scroll state. Pointer Y is
   *  read in list coordinates (clientY minus the list's
   *  current viewport top), so when edge auto-scroll
   *  moves the content the card stays glued to the
   *  finger and the target keeps tracking. */
  const updateDragFromPointer = () => {
    const d = dragRef.current;
    const list = listRef.current;
    if (!d || !list) return;
    const pointerY =
      d.lastClientY - list.getBoundingClientRect().top;
    const n = d.tops.length;
    const h = d.heights[d.from];
    const total = d.tops[n - 1] + d.heights[n - 1];
    let dy = pointerY - d.startPointerY;
    dy = Math.max(
      -d.tops[d.from],
      Math.min(total - h - d.tops[d.from], dy)
    );
    d.dy = dy;
    const center = d.tops[d.from] + dy + h / 2;
    let to = 0;
    for (let k = 0; k < n; k++) {
      if (k === d.from) continue;
      const slotTop =
        k > d.from ? d.tops[k] - d.shift : d.tops[k];
      if (slotTop + d.heights[k] / 2 < center) to += 1;
    }
    if (to !== d.to) {
      d.to = to;
      triggerHaptic(12);
    }
    syncDragView();
  };

  /** Edge auto-scroll: while the pointer rides within
   *  the scroll container's top/bottom edge, scroll it
   *  smoothly (speed ramps with how deep into the edge
   *  the pointer is) and re-derive the drag from the
   *  last known pointer position. */
  const runAutoScroll = () => {
    const d = dragRef.current;
    const scroller = scrollRef.current;
    if (!d || !d.activated || d.settling || !scroller) {
      scrollRafRef.current = null;
      return;
    }
    const rect = scroller.getBoundingClientRect();
    const edge = 72;
    const maxStep = 12;
    let step = 0;
    if (d.lastClientY < rect.top + edge) {
      step = -Math.max(
        1,
        Math.ceil(((rect.top + edge - d.lastClientY) / edge) * maxStep)
      );
    } else if (d.lastClientY > rect.bottom - edge) {
      step = Math.max(
        1,
        Math.ceil(
          ((d.lastClientY - (rect.bottom - edge)) / edge) * maxStep
        )
      );
    }
    if (step !== 0) {
      const before = scroller.scrollTop;
      scroller.scrollTop += step;
      if (scroller.scrollTop !== before) updateDragFromPointer();
    }
    scrollRafRef.current = requestAnimationFrame(runAutoScroll);
  };

  const stopAutoScroll = () => {
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  };

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      stopAutoScroll();
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    },
    []
  );

  const handleHandlePointerDown = (
    e: React.PointerEvent,
    song: Song,
    index: number
  ) => {
    if (dragRef.current) return;
    if (e.button !== undefined && e.button !== 0) return;
    const list = listRef.current;
    if (!list) return;
    e.preventDefault();
    const rows = list.querySelectorAll<HTMLElement>('[data-row]');
    if (rows.length !== songs.length) return;
    const tops: number[] = [];
    const heights: number[] = [];
    rows.forEach((el) => {
      tops.push(el.offsetTop);
      heights.push(el.offsetHeight);
    });
    const gap =
      tops.length > 1 ? tops[1] - tops[0] - heights[0] : 4;
    dragRef.current = {
      pointerId: e.pointerId,
      songId: song.id,
      from: index,
      to: index,
      tops,
      heights,
      shift: heights[index] + gap,
      startPointerY:
        e.clientY - list.getBoundingClientRect().top,
      startClientY: e.clientY,
      lastClientY: e.clientY,
      dy: 0,
      activated: false,
      settling: false,
    };

    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.settling || ev.pointerId !== d.pointerId)
        return;
      d.lastClientY = ev.clientY;
      if (!d.activated) {
        if (Math.abs(ev.clientY - d.startClientY) <= 5) return;
        d.activated = true;
        triggerHaptic(25);
        scrollRafRef.current =
          requestAnimationFrame(runAutoScroll);
      }
      updateDragFromPointer();
    };
    const onUp = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      if (!d.activated) {
        dragRef.current = null;
        return;
      }
      // Settle: glide the card into the gap slot, then
      // commit through the funnel — only if it moved.
      d.settling = true;
      stopAutoScroll();
      d.dy = d.tops[d.to] - d.tops[d.from];
      syncDragView();
      triggerHaptic(15);
      const changed = d.to !== d.from;
      const finalOrder = [...songs];
      const [moved] = finalOrder.splice(d.from, 1);
      finalOrder.splice(d.to, 0, moved);
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        dragRef.current = null;
        if (changed) onReorder(finalOrder);
        setDragView(null);
      }, 190);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };
  // HAIRLINE (Dec 8, 2026): every row but the last carries
  // a black/5 bottom border, its 1px absorbed by pb-[3px]
  // against the py-1 — the drag session measures offsetTop /
  // offsetHeight at pointer-down, so row heights, tops and
  // the derived gap must not move, and with the compensation
  // they don't.
  return (
    <div className={className}>
      <ol ref={listRef} className="space-y-1">
        {songs.map((song, i) => {
          const isDragged = dragView?.songId === song.id;
          let shiftY = 0;
          if (dragView && !isDragged) {
            const { from, to, shift } = dragView;
            if (from < to && i > from && i <= to)
              shiftY = -shift;
            else if (to < from && i >= to && i < from)
              shiftY = shift;
          }
          return (
            <li
              key={song.id}
              data-row
              className={`flex items-start gap-3 rounded-lg px-1 py-1 ${
                i < songs.length - 1
                  ? 'border-b border-black/5 pb-[3px]'
                  : ''
              }`}
              style={{
                transform: shiftY
                  ? `translateY(${shiftY}px)`
                  : undefined,
                transition: dragView
                  ? 'transform 200ms ease'
                  : undefined,
                visibility: isDragged
                  ? 'hidden'
                  : undefined,
              }}
            >
              {/* NUMBER TREATMENT (Dec 8, 2026): same fix
                  as Final Review / Refine — the small text-xs
                  rank floated at the title's height. Now a
                  font-black text-2xl numeral, self-center'd
                  against the full two-line row (the li stays
                  items-start for the handle). Its 32px line
                  box stays under the text column's height,
                  so the measured row tops/heights the drag
                  session runs on don't move. Resting color
                  stays slate-400 — blue is the live drag
                  rank below.
                  "#" FORM (Dec 9, 2026, later): Mark's
                  call — every in-app ranking list shows
                  "#n", matching Final Review. The cell
                  widens w-14 → w-16, Final Review's cell
                  (the verified fit for "#218"); the title
                  column narrows by the same 8px and the
                  measured row boxes don't move.
                  BOXED CHIP (Dec 10, 2026): the shared
                  RankChip (SharedUI) replaces the numeral —
                  bare slate-600 number in a bordered 36px
                  square, centered in the same w-16 cell.
                  The chip's 36px height exactly matches
                  the two-line text column's, so the
                  measured row tops/heights the drag
                  session runs on don't move. The old
                  drag-state color cue moves inside the
                  chip: the floating card below renders it
                  `active` (blue numeral) while resting
                  chips stay slate-600. */}
              <span className="flex w-16 shrink-0 items-center justify-center self-center">
                <RankChip rank={i + 1 + rankOffset} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-[#0C1220]">
                  {song.title}
                </span>
                <span className="block text-xs font-semibold text-slate-500">
                  {song.album}
                </span>
              </span>
              <span
                onPointerDown={(e) =>
                  handleHandlePointerDown(e, song, i)
                }
                aria-label={`Drag to reorder ${song.title}`}
                className="flex h-8 w-6 shrink-0 cursor-grab touch-none select-none items-center justify-center text-lg text-[#0C1220] active:cursor-grabbing"
              >
                ≡
              </span>
            </li>
          );
        })}
      </ol>
      {dragView && (
        <div
          className="pointer-events-none absolute left-0 right-0 z-30 flex items-start gap-3 rounded-lg bg-white px-1 py-1 shadow-[0_18px_36px_rgba(12,18,32,0.28)] ring-1 ring-black/5"
          style={{
            top: dragView.tops[dragView.from],
            transform: `translateY(${dragView.dy}px) scale(1.02)`,
            transition: dragView.settling
              ? 'transform 180ms ease'
              : undefined,
          }}
        >
          <span className="flex w-16 shrink-0 items-center justify-center self-center">
            <RankChip active rank={dragView.to + 1 + rankOffset} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#0C1220]">
              {songs[dragView.from]?.title}
            </span>
            <span className="block text-xs font-semibold text-slate-500">
              {songs[dragView.from]?.album}
            </span>
          </span>
          <span className="flex h-8 w-6 shrink-0 items-center justify-center text-lg text-[#0C1220]">
            ≡
          </span>
        </div>
      )}
    </div>
  );
}

function Payoff({
  order,
  onKeepGoing,
  onReorder,
  onShack,
  shareSongs,
  username,
}: {
  order: Song[];
  onKeepGoing: () => void;
  onReorder: (nextOrder: Song[]) => void;
  onShack: () => void;
  /** The share card's tranche data: the opening 20's ordered
   *  list (real buckets only). An empty list — every song
   *  marked Don't Know It — means there is no ranking to
   *  share and the share icon never renders. */
  shareSongs: Song[];
  username?: string;
}) {
  // The drag list itself is RankedDragList (above),
  // shared with the checkpoint milestone cards; this
  // surface owns the scroll container it auto-scrolls.
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Share the payoff ──────────────────────────────────
  // The tranche's poster card, exported through the
  // shareables family's one path (exportNodeAsPng renders a
  // hidden full-size copy — the TierListChart pattern — and
  // 'auto' opens the share sheet on mobile, downloads on
  // desktop; the registered filename is also what fires the
  // share_initiated event). The trigger is a small share
  // icon at the bottom of the drag list — refining is the
  // payoff's headline act and sharing a quiet afterthought,
  // since nobody shares before they've refined — so there
  // is no label to carry feedback: the icon just pulses
  // while the export generates.
  const shareRef = useRef<HTMLDivElement>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const handleShare = async () => {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      await exportNodeAsPng(shareRef.current, PAYOFF_SHARE_FILENAME, 'auto');
    } catch {
      // A failed export just ends the pulse — the icon has
      // no surface to confess on, and the fan can tap again.
    } finally {
      setShareBusy(false);
    }
  };

  const top = order[0];
  const topTen = order.slice(0, 10);
  const blueInTopTen = topTen.filter(
    (s) => s.album === BLUE_ALBUM
  ).length;
  const pinkInTopTen = topTen.length - blueInTopTen;
  const bluePct =
    topTen.length > 0
      ? Math.round((blueInTopTen / topTen.length) * 100)
      : 0;
  const pinkPct =
    topTen.length > 0
      ? Math.round((pinkInTopTen / topTen.length) * 100)
      : 0;
  const balanceQuip =
    bluePct === 50
      ? 'Dead even in your top 10.'
      : bluePct >= 80
        ? 'Your top 10 is basically all Blue.'
        : pinkPct >= 80
          ? 'Your top 10 is basically all Pinkerton.'
          : bluePct > 50
            ? 'Your top 10 leans Blue.'
            : 'Your top 10 leans Pinkerton.';
  // The balance bar describes the Blue vs Pinkerton
  // tranche — it renders only when the top 10 is actually
  // made of those two albums. Since the unification a
  // scoped sorter can reach this payoff with a top 10 from
  // other albums entirely; the bar's math would call
  // everything that isn't Blue "Pinkerton", so it stands
  // down instead. (In the deck's original flows the top
  // 10 is always the tranche, and the bar renders exactly
  // as before.)
  const showBalance =
    topTen.length > 0 &&
    topTen.every(
      (s) => s.album === BLUE_ALBUM || s.album === PINKERTON
    );

  return (
    <div
      ref={scrollRef}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-5 sm:px-6"
      style={{
        paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="shrink-0">
        <div className="h-1 w-10 rounded-full bg-[#FFC72C]" />
        <h1 className="mt-3 text-4xl font-black leading-tight text-[#0C1220]">
          Sweet! You&apos;ve sorted <span className="text-[#0072CE]">20</span> songs!
        </h1>
      </div>

      {top && (
        <div
          className="relative mt-5 shrink-0 overflow-hidden rounded-[20px] px-5 py-5 text-center"
          style={{ backgroundColor: CARD_GRAY }}
        >
          <GhostCover cover={coverFor(top)} />
          <div className="relative flex flex-col items-center">
            <SharpCover
              cover={coverFor(top)}
              className="h-24 w-auto max-w-full sm:h-28"
            />
            <span className="mt-3 text-xs font-black uppercase tracking-[0.18em] text-white/70">
              Your #1
            </span>
            <h2 className="mt-1.5 text-3xl font-black leading-tight text-white sm:text-4xl">
              {top.title}
            </h2>
            <p className="mt-1 text-sm font-bold text-white/80">
              {top.album} · {top.year}
            </p>
          </div>
        </div>
      )}

      {showBalance && (
        <div className="mt-5 shrink-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-black text-[#0081C8]">
              Blue {bluePct}%
            </span>
            <span className="text-sm font-black text-[#26356B]">
              {pinkPct}% Pinkerton
            </span>
          </div>
          <div className="mt-1.5 flex h-3.5 overflow-hidden rounded-full">
            <div
              className="h-full bg-[#0081C8] transition-all duration-300"
              style={{
                width: `${(blueInTopTen / topTen.length) * 100}%`,
              }}
            />
            <div
              className="h-full bg-[#26356B] transition-all duration-300"
              style={{
                width: `${(pinkInTopTen / topTen.length) * 100}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-slate-500">
            {balanceQuip}
          </p>
        </div>
      )}

      {order.length > 1 && (
        <>
          <div className="mt-6 shrink-0">
            <h2 className="text-base font-black text-[#0C1220]">
              Refine your rankings
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              Drag any song to move it.
            </p>
          </div>
          <RankedDragList
            songs={order}
            onReorder={onReorder}
            scrollRef={scrollRef}
            className="relative mt-3 shrink-0"
          />
          {shareSongs.length > 0 && (
            <div className="mt-3 flex shrink-0 justify-center">
              <button
                type="button"
                onClick={handleShare}
                disabled={shareBusy}
                aria-label="Share your ranking"
                className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-all hover:bg-slate-200 hover:text-slate-600 active:scale-95 disabled:opacity-50 ${
                  shareBusy ? 'animate-pulse' : ''
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
              </button>
            </div>
          )}
        </>
      )}

      <div className="mt-5 shrink-0">
        <button
          type="button"
          onClick={onKeepGoing}
          className="w-full cursor-pointer rounded-full bg-[#0072CE] px-6 py-4 text-lg font-black text-white shadow-[0_14px_30px_rgba(0,114,206,0.35)] transition-all hover:bg-[#0A7AD6] active:scale-[0.98]"
        >
          Sort more songs
        </button>
      </div>

      <div className="mt-auto shrink-0 pt-6 text-center">
        <p className="text-xs font-semibold text-slate-400">
          Need a break?
        </p>
        <button
          type="button"
          onClick={onShack}
          className="mt-0.5 cursor-pointer text-sm font-black text-[#0072CE] transition-all hover:text-[#0A7AD6] active:scale-[0.98]"
        >
          Play the Back to the Shack trivia game
        </button>
      </div>

      {/* Hidden full-size export copy of the share card (the
          TierListChart pattern): the export renders THIS node,
          never a scaled preview, so the PNG comes out at the
          card's natural 1080px size. */}
      {shareSongs.length > 0 && (
        <div
          className="pointer-events-none absolute left-[-9999px] top-[-9999px] opacity-0"
          aria-hidden="true"
        >
          <div ref={shareRef}>
            <PayoffShareCardVisual
              songs={shareSongs}
              username={username}
            />
          </div>
        </div>
      )}
    </div>
  );
}
