'use client';
import React, { useState, useRef, useEffect } from 'react';
import { ALBUMS_BY_ID, ALBUM_NAME_TO_ID, BSIDE_ORIGIN_ALBUM, FULL_SONG_POOL } from '../data/constants';
import type { Song } from '../data/constants';
import { PREVIEW_MAP } from '../data/previewMap';
import { countCategorizedSongs } from '../context/WeezerContext';
import type { AppStep, TriageValue } from '../context/WeezerContext';
import { loadSortPath, sortPathSongIds } from '../lib/sortPath';

// OFFICIAL WEEZER FLYING-W LOGO
export function FlyingWIcon({ className = "w-8 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1000 550" className={className} fill="currentColor">
      <path d="M 0,0 L 240,0 L 330,260 L 500,150 L 670,260 L 760,0 L 1000,0 L 1000,65 L 870,65 L 870,125 L 960,125 L 960,190 L 760,190 L 630,540 L 500,310 L 370,540 L 240,190 L 40,190 L 40,125 L 130,125 L 130,65 L 0,65 Z" />
    </svg>
  );
}

// UNIFORM SHARE BUTTON (owner, Nov 5): ONE button style for
// every save/share action — the Sweater Thread's SHARE MY
// RESULTS hero (Step4Wrapped's SmartShareModule) and the
// shareable cards' Share button (ShareablesGallery's LibraryItem
// and ThumbnailItem modal). Brand-blue fill, white font-black
// text, soft shadow, and the press recipe (active scale) are
// defined HERE, once. The 3px border survives as a transparent
// spacer: call sites own the padding, so the border width is
// what keeps every one of these buttons at its tuned height
// now that the ink ring is gone. call sites add only their size/layout and the
// state background. The resting fill is deliberately NOT in
// this string — the gallery buttons flip to emerald/rose on
// saved/failed, and their conditional background composition
// (default 'bg-[#0072CE] hover:bg-blue-600') picks the fill
// exactly as it did before this string existed. No icon or
// emoji rides on either button (the 📸 is gone — also owner,
// Nov 5).
export const SHARE_BUTTON_CLASS =
  'text-white font-black border-[3px] border-transparent shadow-[0_6px_14px_rgba(12,18,32,0.08)] transition-all active:scale-[0.98] cursor-pointer';

// HELP BUTTON — the "?" affordance for the triage step's chrome
// (deck progress row + list progress bar; both modes carry one,
// styled and wired identically from this single component). The
// help sheet itself lives in AppShell; clicking dispatches the
// 'weezer:open-help' window event AppShell listens for — the same
// window-event pattern as the deck tutorial replay
// ('weezer:replay-tutorial'), so no props need plumbing through
// page.tsx.
export function HelpButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('weezer:open-help'))}
      aria-label="Help"
      title="Help"
      className="w-7 h-7 shrink-0 flex items-center justify-center rounded-full bg-[#0072CE] hover:bg-blue-600 text-white font-black text-sm leading-none shadow-xs transition-colors cursor-pointer"
    >
      ?
    </button>
  );
}

// SORTING-INCOMPLETE NOTICE — the amber heads-up at the top of
// every Refine stage list (rank_buckets) and of My Rankings /
// Final Review (master) when the user got there without finishing
// triage (owner, Oct 18). Both steps unlock on partial sorting,
// and both only ever show the songs sorted so far — the notice
// says so plainly and offers the way back to triage. It never
// blocks, and it is NOT dismissible (it renders for exactly as
// long as the condition is true).
// Nov 3 (owner): the original slim pale-amber banner was too easy
// to miss, and the copy rambled — the notice is now a solid amber
// block with dark text and a strong border, and the copy is two
// short sentences. Since Nov 7 (owner) it also renders INSIDE
// the matchups takeover (Step1_5Matchups), and there — since the
// Dec 6, 2026 deck-style rebuild of that overlay — it uses the
// `compact` form below: a slim one-to-two-line banner pinned at
// the top of the overlay instead of the full block.
// "Finished" = every song in the fan's current scope
// categorized — a real bucket OR a "Don't Know It" mark
// (countCategorizedSongs for the full catalog; the path's
// own count on a sort path, per the owner's Nov 21, 2026
// ruling below); at a full scope it renders nothing.
// The Keep Sorting action is drilled from page.tsx as
// navigateTo('triage') — the normal navigation path, guards and
// URL sync intact.
export function SortingIncompleteNotice({
  triageMap,
  onKeepSorting,
  compact = false,
}: {
  triageMap: Record<string, TriageValue>;
  onKeepSorting: () => void;
  /** Slim banner form for the matchups overlay (Dec 6, 2026):
   *  same facts and the same Keep sorting action, compressed
   *  to one or two lines so the face-off keeps the screen. */
  compact?: boolean;
}) {
  // "Finished" is measured against the fan's own finish
  // line (owner, Nov 21, 2026): on a sort path, the totals
  // are the path's — a fan who finished their 20 has
  // finished sorting, and the notice neither nags them with
  // the catalog's 218 nor quotes it.
  const activePath = loadSortPath();
  const scopeIds =
    activePath && activePath.kind !== 'all'
      ? sortPathSongIds(activePath)
      : null;
  const total = scopeIds ? scopeIds.length : FULL_SONG_POOL.length;
  const sortedCount = scopeIds
    ? scopeIds.filter((id) => triageMap[id] !== undefined).length
    : countCategorizedSongs(triageMap);
  if (sortedCount >= total) return null;
  // Copy rewritten Dec 8, 2026 (owner): the old "…of {total}
  // songs sorted. This page covers only those." read as
  // technical, not human. The catalog total is gone on
  // purpose — "so far" carries it.
  if (compact) {
    return (
      <div className="bg-[#FFC72C] rounded-2xl px-3.5 py-2 shadow-[0_8px_20px_rgba(12,18,32,0.18)]">
        <p className="text-xs font-bold text-slate-950 leading-snug text-center">
          You&apos;ve sorted {sortedCount} songs so far. This page only
          uses those — sort more to bring in the rest.{' '}
          <button
            type="button"
            onClick={onKeepSorting}
            className="font-black text-[#0072CE] underline underline-offset-2 hover:text-blue-800 cursor-pointer whitespace-nowrap"
          >
            Keep sorting →
          </button>
        </p>
      </div>
    );
  }
  return (
    <div className="bg-[#FFC72C] rounded-[28px] px-4 py-[15px] shadow-[0_14px_30px_rgba(12,18,32,0.08)]">
      <p className="text-sm sm:text-base font-bold text-slate-950 leading-snug text-center">
        You&apos;ve sorted {sortedCount} songs so far. This page only
        uses those — sort more to bring in the rest.{' '}
        <button
          type="button"
          onClick={onKeepSorting}
          className="font-black text-[#0072CE] underline underline-offset-2 hover:text-blue-800 cursor-pointer whitespace-nowrap"
        >
          Keep sorting →
        </button>
      </p>
    </div>
  );
}

// GUARD NOTICE — the explanation that appears on a landing the
// progression guard rewrote (UAT P-1). Before this, tapping a
// locked destination (My Rankings, the Sweater Thread, Refine)
// silently landed the user on an earlier step with no word about
// why — the single mechanism behind most "I keep getting stuck"
// reports. The notice names the page the user asked for, the
// condition that unlocks it, and where they are instead. It is
// dismissible, and context clears it on the next navigation that
// isn't itself a rewrite, so it explains one landing and leaves.
// Copy is derived from the guard map (resolveGuardedStep): the
// only rewrites that exist are rank_buckets → triage and
// master/wrapped → rank_buckets or triage, and every string
// below is true for its pair — the unlock gate for My Rankings
// and the Sweater Thread is a refined list, and Refine is the
// step that produces it; the gate for Refine is one rated song,
// and the Gut Check (triage) is where rating happens.
const GUARD_REQUESTED_NAMES: Partial<Record<AppStep, string>> = {
  master: 'My Rankings',
  wrapped: 'Your Sweater Thread',
  rank_buckets: 'Refine',
};

function guardNoticeText(requested: AppStep, landed: AppStep): string {
  if (requested === 'rank_buckets') {
    return "Refine unlocks once you've rated a song — you're in the Gut Check, where that happens.";
  }
  const name = GUARD_REQUESTED_NAMES[requested] ?? 'That page';
  if (landed === 'rank_buckets') {
    return `${name} unlocks once you've refined your rankings — you're in Refine, the step that unlocks it.`;
  }
  return `${name} unlocks once you've refined your rankings — that starts with sorting songs here in the Gut Check.`;
}

export function GuardNotice({
  notice,
  onDismiss,
}: {
  notice: { requested: AppStep; landed: AppStep } | null;
  onDismiss: () => void;
}) {
  if (!notice) return null;
  // The list splash says why you're there on its own page —
  // a banner repeating it would just be noise.
  if (notice.landed === 'list_empty') return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 shadow-xs flex items-start gap-2 mb-4">
      <p className="flex-1 text-xs sm:text-sm font-semibold text-amber-900 leading-relaxed">
        {guardNoticeText(notice.requested, notice.landed)}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 w-8 h-8 -mr-1.5 -mt-1 flex items-center justify-center rounded-full text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

// Save-failure notice, same banner pattern as GuardNotice above:
// renders when the rankings sync gives up after its retries (see
// WeezerContext's syncNotice). The unsaved changes are retained
// and retried on the next edit or flush — this banner exists so a
// failed save is never silent (Oct 22 save-race fix).
export function SyncNotice({
  show,
  onDismiss,
}: {
  show: boolean;
  onDismiss: () => void;
}) {
  if (!show) return null;
  return (
    <div className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 shadow-xs flex items-start gap-2 mb-4">
      <p className="flex-1 text-xs sm:text-sm font-semibold text-rose-900 leading-relaxed">
        Your latest ranking changes haven&apos;t saved yet — check your
        connection. They&apos;re still on this device and the app will keep
        trying.
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 w-8 h-8 -mr-1.5 -mt-1 flex items-center justify-center rounded-full text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

// THE COVER HAZE — the album-cover motif the deck's verdict
// cards, face-offs and micro-game stand on (built in
// StepInstantSort, Dec 2026), shared since Dec 8, 2026 with
// the ranking pages (Refine stages, Split in Chunks, the
// rank-depth ladder, Final Review) so every surface in the
// flow wears the same backdrop: a neutral dark gray base,
// the song's own cover blurred out edge-to-edge under a
// neutral scrim — the artwork "extended" to fill the frame,
// the way a video fills the gaps beside a too-narrow frame —
// with the page's content standing on top of it. The host is
// responsible for being positioned (relative), clipping
// (overflow-hidden), and for standing its content above the
// fill. ALBUM_COLORS still drives other surfaces of the app
// — just not card fields here.
export const CARD_GRAY = '#33373E';

/** How present the blurred fill is inside its zone: the
 *  artwork's coloring washes the whole surface without
 *  ever competing with the sharp cover or the text —
 *  the value Mark's ghost-tuning playtests settled on
 *  (0.62 → 0.50 → 0.44), carried over to the haze. */
const GHOST_OPACITY = 0.44;

/** The haze itself: a strong blur, scaled up a quarter
 *  so the blur's soft falloff at the frame's edges never
 *  thins out to the gray base — the fill reads as
 *  artwork all the way to every edge. */
const GHOST_BLUR = 'blur(28px)';
const GHOST_SCALE = 'scale(1.25)';

/** The neutral scrim over the cover: gray-black, lightest
 *  toward the zone's upper middle, deepening at the edges
 *  (where the zone meets the gray around it) and across
 *  the center band where the title sits — so the artwork
 *  shows through everywhere and the text never fights it. */
const GHOST_SCRIM =
  'linear-gradient(to bottom, rgba(22,24,29,0.52), rgba(22,24,29,0.30) 32%, rgba(22,24,29,0.38) 55%, rgba(22,24,29,0.52))';

/** An album's cover from the canonical registry, by the
 *  album's name. */
export const coverForAlbum = (album: string): string | null => {
  const id = ALBUM_NAME_TO_ID[album];
  return id ? (ALBUMS_BY_ID[id]?.cover ?? null) : null;
};

/** The song's album cover — a B-side wears its ORIGIN
 *  album's cover, exactly as it did its colors before. */
export const coverFor = (song: Song): string | null =>
  coverForAlbum(BSIDE_ORIGIN_ALBUM[song.id] ?? song.album);

/** The hazy fill: the cover blurred out to fill whatever
 *  zone its host gives it (absolute inset-0 of that
 *  zone), with the neutral scrim laid over it — the
 *  "extended artwork" around the sharp cover, so no
 *  surface is ever bare gray where a song stands. */
export function GhostCover({ cover }: { cover: string | null }) {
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

/** The haze as a page backdrop layer (Dec 8, 2026): a
 *  self-clipping absolute layer a page drops in as its
 *  first child — the host root carries the CARD_GRAY base
 *  and position, this layer clips the blurred fill to the
 *  page's box, and the page's content stands above it in a
 *  positioned (relative) wrapper. With no cover to source
 *  from, the layer is the scrim alone over the gray base.
 *  (The deck doesn't use this wrapper — its hosts give
 *  GhostCover their own positioned, clipped zones.) */
export function CoverHazeBackdrop({ cover }: { cover: string | null }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {cover ? (
        <GhostCover cover={cover} />
      ) : (
        <div
          className="absolute inset-0"
          style={{ backgroundImage: GHOST_SCRIM }}
        />
      )}
    </div>
  );
}

// BULLETPROOF ARTWORK COMPONENT
export function AlbumArtwork({ albumId, className = "" }: { albumId: string; className?: string }) {
  const album = ALBUMS_BY_ID[albumId];
  const src = album ? album.cover : "/albums/fallback.jpg";
  const alt = album ? album.name : "Unknown Album";
  
  return (
    <img 
      src={src} 
      alt={alt} 
      className={className} 
      onError={(e) => {
        // Prevent infinite loops if the fallback image itself is missing
        if (!e.currentTarget.src.endsWith("/albums/fallback.jpg")) {
          e.currentTarget.src = "/albums/fallback.jpg";
        }
      }}
    />
  );
}

// FALLBACK PREVIEW PICK — only for songs with no PREVIEW_MAP entry.
// Mirrors the resolver's rules (preview_map_resolver.py): a live search
// result is admitted only when its artist is Weezer, its base title
// matches, and version qualifiers (demo / hindi / teaser / live / …)
// are penalized. Anything less is how the button used to end up
// playing tribute acts and alternate mixes.
function normPreviewText(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function previewBaseTitle(s: string): string {
  let t = s || '';
  let prev = '';
  while (prev !== t) {
    prev = t;
    t = t.replace(/\s*[\(\[][^\(\)\[\]]*[\)\]]\s*$/, '').trim();
  }
  t = t.replace(/\s+(feat\.?|ft\.)\s+.*$/i, '').trim();
  return normPreviewText(t);
}

const PREVIEW_QUALIFIER_PENALTIES: Array<[string, number]> = [
  ['pre production', 100],
  ['demo', 100],
  ['hindi', 100],
  ['teaser', 100],
  ['instrumental', 100],
  ['karaoke', 100],
  ['radio remix', 80],
  ['acoustic', 60],
  ['live', 120],
  ['remix', 40],
  ['mix', 30],
  ['single version', 5],
  ['bonus track', 5],
  ['rarities version', 5],
];

function previewQualifierPenalty(rawTitle: string): number {
  const n = ` ${normPreviewText(rawTitle)} `;
  let pen = 0;
  const hit = new Set<string>();
  for (const [token, p] of PREVIEW_QUALIFIER_PENALTIES) {
    if (n.includes(` ${token} `)) {
      if (token === 'mix' && hit.has('remix')) continue;
      if (token === 'remix' && hit.has('radio remix')) continue;
      pen += p;
      hit.add(token);
    }
  }
  return pen;
}

function pickFallbackPreview(results: any[], title: string, album?: string): string | null {
  const songBase = previewBaseTitle(title);
  let bestUrl: string | null = null;
  let bestScore = Infinity;
  for (const r of results || []) {
    if (!r || !r.previewUrl) continue;
    if (normPreviewText(r.artistName) !== 'weezer') continue;
    const trackBase = previewBaseTitle(r.trackName);
    let tier: number;
    if (trackBase === songBase) tier = 0;
    else if (
      trackBase.startsWith(songBase) || trackBase.endsWith(songBase) ||
      songBase.startsWith(trackBase) || songBase.endsWith(trackBase)
    ) tier = 8;
    else continue;
    let coll = 14;
    if (album && normPreviewText(r.collectionName).includes(normPreviewText(album))) coll = 2;
    const score = tier * 1000 + previewQualifierPenalty(r.trackName) * 10 + coll;
    if (score < bestScore) {
      bestScore = score;
      bestUrl = r.previewUrl;
    }
  }
  return bestUrl;
}

export function AudioPreviewButton({ id, title, album, compact = false, large = false, small = false }: { id: string; title: string; album?: string; compact?: boolean; large?: boolean; small?: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Clear cached audio when the song changes (prevents playing previous song in Gauntlet)
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsPlaying(false);
    setIsLoading(false);
  }, [id]);

  // Listen for global kill switch
  useEffect(() => {
    const handleKillAudio = () => {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };

    window.addEventListener('kill-all-audio', handleKillAudio);
    return () => window.removeEventListener('kill-all-audio', handleKillAudio);
  }, []);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    window.dispatchEvent(new Event('kill-all-audio'));

    try {
      setIsLoading(true);
      
      if (!audioRef.current) {
        // Verified map first — no live search for mapped songs. The
        // old limit=1 first-result fetch played tribute acts and
        // alternate mixes whenever search ranking felt like it.
        let previewUrl: string | null = PREVIEW_MAP[id]?.previewUrl ?? null;

        if (!previewUrl) {
          const res = await fetch(`https://itunes.apple.com/search?term=Weezer+${encodeURIComponent(title)}&entity=song&limit=25`);
          const data = await res.json();
          previewUrl = pickFallbackPreview(data.results || [], title, album);
        }

        if (previewUrl) {
          audioRef.current = new Audio(previewUrl);
          audioRef.current.onended = () => setIsPlaying(false);
        } else {
          console.warn("No audio preview found for this song.");
          setIsLoading(false);
          return;
        }
      }

      await audioRef.current.play();
      setIsPlaying(true);
    } catch (error) {
      console.error("Error playing audio:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={togglePlay}
      className={`flex items-center justify-center rounded-full transition-all duration-200 shrink-0 cursor-pointer ${
        // SMALL VARIANT (Dec 8, 2026): the in-row preview for
        // the Refine / Final Review lists. The rows used to
        // crush the default button down to a bare ▶ glyph with
        // wrapper overrides — it read as a stray character, not
        // a button. Now the triangle sits in a ringed circle,
        // matching the deck's circular preview vocabulary;
        // while playing it takes the deck's gold fill with an
        // ink glyph. The circle is 17px (shrunk from 20px at
        // Mark's word later that day) and lives entirely in
        // this component: both callers keep their layout slots
        // (Refine's w-5 h-5, Final Review's w-3.5 h-3.5) and
        // center the circle in them, so no meta line, row box
        // (Refine ~72px, Final Review 55px / 49px), padding,
        // or drag/ghost measurement moves. All of the small
        // variant's colors live in this one conditional so the
        // playing state never fights the resting ring in the
        // cascade.
        small
          ? `w-[17px] h-[17px] border-[1.5px] ${isPlaying ? 'bg-[#FFC72C] border-[#FFC72C] text-[#0C1220] hover:bg-[#FFD257]' : 'bg-transparent border-slate-300 text-slate-600 hover:bg-slate-100'}`
          : compact
          ? 'w-7 h-7 bg-white hover:bg-slate-100 border border-slate-300 shadow-2xs' 
          : large
          ? 'w-16 h-16 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#0072CE]'
          : 'w-10 h-10 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#0072CE]'
      } ${
        small
          ? ''
          : isPlaying 
          ? 'bg-amber-400 hover:bg-amber-300 text-slate-900 border-amber-500 shadow-sm ring-2 ring-amber-200' 
          : 'text-slate-600'
      }`}
      title="Play 30s Preview"
    >
      {isLoading ? (
        <span className={`block ${small ? 'w-2 h-2' : large ? 'w-5 h-5' : 'w-3 h-3'} border-2 border-current border-t-transparent rounded-full animate-spin`} />
      ) : isPlaying ? (
        <span className={`font-black leading-none tracking-tighter ${small ? 'text-[7px]' : compact ? 'text-[9px]' : large ? 'text-lg' : 'text-xs'}`}>||</span>
      ) : (
        <span className={`font-black leading-none ${small ? 'text-[8px] ml-px' : compact ? 'text-[10px] ml-0.5' : large ? 'text-xl ml-0.5' : 'text-sm ml-0.5'}`}>▶</span>
      )}
    </button>
  );
}

// RANK CHIP (Dec 10, 2026): Mark's pick from the stills — the
// big blue "#n" numerals (Dec 8/9, 2026) are retired. Every
// in-app ranking list now shows the bare numeral (no #) in
// slate-600, font-extrabold, inside a square chip: 1.5px
// slate-300 border, rounded-md corners, numeral centered.
// The chip is 36px tall at the standard size and widens past
// its min-width for 3-digit ranks (218 becomes a short
// rounded rect). Sizes scale the same recipe down for denser
// rows: md is Final Review's (its chip + bucket-name stack
// must fit the load-bearing 55px/49px rows), sm the album
// milestone rows, xs the public profile's Full List.
// `active` carries the old drag cue inside the chip — the
// numeral turns brand blue while its row is being dragged
// (the deck drag lists' floating card); resting is slate-600.
const RANK_CHIP_SIZES = {
  lg: 'h-9 min-w-[36px] px-1.5 text-lg',
  md: 'h-[30px] min-w-[30px] px-1 text-lg',
  sm: 'h-6 min-w-[24px] px-1 text-[13px]',
  xs: 'h-5 min-w-[20px] px-1 text-[11px]',
} as const;

export function RankChip({
  rank,
  size = 'lg',
  active = false,
}: {
  rank: number;
  size?: keyof typeof RANK_CHIP_SIZES;
  active?: boolean;
}) {
  return (
    <span
      data-rank-num="true"
      className={`inline-flex items-center justify-center rounded-md border-[1.5px] border-slate-300 font-extrabold tabular-nums leading-none ${
        active ? 'text-[#0072CE]' : 'text-slate-600'
      } ${RANK_CHIP_SIZES[size]}`}
    >
      {rank}
    </span>
  );
}