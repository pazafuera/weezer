'use client';

import React, { useEffect } from 'react';
import { useWeezer } from '../context/WeezerContext';
import { ALBUM_COLORS, ALBUM_NAME_TO_ID } from '../data/constants';
import {
  AlbumArtwork,
  CARD_GRAY,
  GhostCover,
  coverForAlbum,
} from './SharedUI';

// The overall process (owner direction, Oct 17): orient on the
// journey — sort, refine, Thread. The buckets themselves are
// taught in the deck tutorial, not here (owner, Oct 17).
const PROCESS_STEPS: { title: string; desc: string }[] = [
  {
    title: 'Song Sorting',
    desc: 'Pre-sort all canon Weezer songs into groups, from Banger to Trash',
  },
  {
    title: 'Refine',
    desc: 'Rank order your top picks to dial in what kind of Weezer fan you really are',
  },
  {
    title: 'Sweater Thread',
    desc: 'Your personal results unraveled, where you can compare with friends and other fans',
  },
];

// Number-disc colors (owner, Nov 26): all three discs are the
// brand blue #0072CE with white numerals.
const DISC_STYLES: string[] = [
  'bg-[#0072CE] text-white',
  'bg-[#0072CE] text-white',
  'bg-[#0072CE] text-white',
];

const BLUE_ALBUM = 'The Blue Album';
const PINKERTON = 'Pinkerton';

/** One half of the lead face-off: the album's cover hazed
 *  over CARD_GRAY with the sharp cover standing on it — the
 *  deck face-off's visual language (SharedUI's GhostCover),
 *  at rest. */
function FaceOffHalf({
  cover,
  albumId,
}: {
  cover: string | null;
  albumId: string | undefined;
}) {
  return (
    <div
      className="relative flex-1 overflow-hidden rounded-2xl"
      style={{ backgroundColor: CARD_GRAY }}
    >
      <GhostCover cover={cover} />
      <div className="relative flex items-center justify-center p-3 sm:p-4">
        {albumId && (
          <AlbumArtwork
            albumId={albumId}
            className="aspect-square w-full max-w-[240px] rounded-2xl object-cover shadow-[0_14px_30px_rgba(12,18,32,0.25)]"
          />
        )}
      </div>
    </div>
  );
}

export default function Step05Orientation() {
  const {
    navigateTo,
    accountCreated,
    setAccountCreated,
    userProfile,
    userId,
    masterList,
    triageMap,
  } = useWeezer();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);

  // The "account created" flag belongs to THIS arrival only: clear
  // it when the page unmounts, whichever way the user leaves —
  // "Start Sorting", the menu, browser back. (The Start button
  // also clears it explicitly, below.)
  useEffect(() => {
    return () => setAccountCreated(false);
  }, [setAccountCreated]);

  // THE SPLIT (Mark's V2 lead, Dec 10, 2026): the user's OWN
  // top-10 Blue/Pinkerton split, computed exactly the way the
  // deck payoff's balance bar computes its tranche — the top
  // 10 explicitly ranked songs (Bangers/Slaps in master-list
  // order, the app's standing top-10 definition), counted by
  // album. The card renders ONLY when a top 10 exists: with
  // fewer than 10 ranked songs there is no split to show, and
  // the page never presents a sample split as the user's own.
  // Shares are of the whole top 10, so songs from other
  // albums leave the rest of the bar as open track rather
  // than being silently counted as Pinkerton.
  const top10 = masterList
    .filter(
      (s) => triageMap[s.id] === 'banger' || triageMap[s.id] === 'slaps'
    )
    .slice(0, 10);
  const showSplit = top10.length >= 10;
  const blueCount = top10.filter((s) => s.album === BLUE_ALBUM).length;
  const pinkCount = top10.filter((s) => s.album === PINKERTON).length;
  const bluePct =
    top10.length > 0 ? Math.round((blueCount / top10.length) * 100) : 0;
  const pinkPct =
    top10.length > 0 ? Math.round((pinkCount / top10.length) * 100) : 0;

  return (
    // SCROLL REGION (iOS fix, Oct 17): this page is ~1,900px of plain
    // document flow inside AppShell's min-h-screen flex column, whose
    // flex-1 <main> sizes the step area from the viewport. On iOS
    // Safari the page's overflow never became scrollable page area —
    // the page painted past the fold but would not scroll, leaving
    // both CTAs unreachable (owner report). Giving this root its own
    // full-height scroll region makes scrolling independent of the
    // document. Scoped to orientation only — the shared shell and
    // every other step are untouched.
    // CTA BAR (owner, Oct 17): the Start button must be visible
    // without scrolling, so the root is now a flex column — the copy
    // scrolls in the flex-1 region above, and the CTA bar is pinned
    // below it, outside the scroll flow. The bar is always on screen
    // (on load and mid-scroll), carries the safe-area bottom inset
    // itself, and can never cover content: the scroll region's own
    // bottom padding is all the end clearance it needs.
    <div className="h-full flex flex-col max-w-2xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex-1 overflow-y-auto px-4 space-y-4 pb-4">
      {/* ACCOUNT-CREATED BANNER — a fresh sign-up lands here (from
          the login page) instead of the old signup_success step;
          the flag rides in context and clears on any exit. */}
      {accountCreated && (
        <div className="pt-3 flex items-center gap-3 bg-emerald-50 border border-black/5 rounded-2xl px-4 py-[13px]">
          <span className="w-8 h-8 shrink-0 bg-emerald-500 text-white rounded-full flex items-center justify-center font-black text-sm shadow-sm">
            ✓
          </span>
          <p className="text-sm font-bold text-emerald-900 leading-snug">
            Account created
            {userProfile?.username ? `, @${userProfile.username}` : ''} —
            your progress is saved.
          </p>
        </div>
      )}

      {/* No in-page Back button (owner, Nov 26): navigation is
          browser back / swipe-back plus the shell header. */}

      {/* LEAD — "the debate" (Mark's V2 pick, Dec 10, 2026,
          replacing the "How the Project Works" header): the
          question the whole project answers, the two covers
          facing off in the deck's visual language, and — once
          the user has a top 10 of their own — their split. */}
      <div className="text-center pt-2">
        <h1 className="text-4xl sm:text-5xl font-black text-[#0C1220] tracking-wide">
          Blue or Pinkerton?
        </h1>
        <p className="mt-2 text-base sm:text-lg font-semibold text-slate-500">
          Rank the songs and settle it.
        </p>
      </div>

      {/* FACE-OFF CARD — Blue vs Pinkerton, hazy fills and
          sharp covers, the gold VS badge on the seam. */}
      <div className="relative bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] p-3 sm:p-4">
        <div className="flex gap-2 sm:gap-3">
          <FaceOffHalf
            cover={coverForAlbum(BLUE_ALBUM)}
            albumId={ALBUM_NAME_TO_ID[BLUE_ALBUM]}
          />
          <FaceOffHalf
            cover={coverForAlbum(PINKERTON)}
            albumId={ALBUM_NAME_TO_ID[PINKERTON]}
          />
        </div>
        <span className="absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFC72C] text-sm font-black text-[#0C1220] shadow-[0_4px_12px_rgba(12,18,32,0.20)]">
          VS
        </span>
      </div>

      {/* SPLIT BAR — the user's actual top-10 split (see the
          derivation above); omitted entirely until a top 10
          exists. Segment colors are the canonical album
          colors from ALBUM_COLORS. */}
      {showSplit && (
        <div className="bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] px-5 py-[18px]">
          <div className="flex items-baseline justify-between gap-3">
            <span
              className="text-sm font-black"
              style={{ color: ALBUM_COLORS[BLUE_ALBUM].bg }}
            >
              Blue {bluePct}%
            </span>
            <span
              className="text-sm font-black"
              style={{ color: ALBUM_COLORS[PINKERTON].bg }}
            >
              {pinkPct}% Pinkerton
            </span>
          </div>
          <div className="mt-2 flex h-3.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(blueCount / top10.length) * 100}%`,
                backgroundColor: ALBUM_COLORS[BLUE_ALBUM].bg,
              }}
            />
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${(pinkCount / top10.length) * 100}%`,
                backgroundColor: ALBUM_COLORS[PINKERTON].bg,
              }}
            />
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-500">
            Your top 10, split.
          </p>
        </div>
      )}

      {/* THE PROCESS — sort, refine, Thread. The buckets
          themselves are taught in the deck tutorial, not here.
          Nov 26: restyled into the homepage's design language —
          white cards, large rounded corners, soft shadows (the
          old ink frames and hard offset shadows are gone), and
          numbered discs in the homepage's accent colors. */}
      <div>
        <div className="space-y-3">
          {PROCESS_STEPS.map((step, idx) => (
            <div
              key={step.title}
              className="flex items-start gap-3.5 bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] p-5 sm:p-6"
            >
              <div
                className={`w-11 h-11 rounded-full ${DISC_STYLES[idx]} flex items-center justify-center text-lg font-black shrink-0`}
              >
                {idx + 1}
              </div>
              <div className="min-w-0">
                <h3 className="text-lg sm:text-xl font-black text-[#0C1220] tracking-wide leading-tight">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-sm font-medium text-[#3D4A63] leading-relaxed mt-0.5">
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* The bucket buttons are no longer taught here — the
          deck tutorial teaches each bucket at the real tiles
          (owner, Oct 17). BucketGuide still lives in the app
          for the "?" help sheet's bucket definitions. */}
      </div>

      {/* CTA BAR — pinned under the scroll region (see the root
          comment): always visible, never scrolled to. Nov 26:
          the bar's old white/90 backdrop and ink top border
          painted a white slab across the page's pale-blue
          dot-grid — the bar is now transparent so it blends
          with the page background; only the gold button shows. */}
      <div className="shrink-0 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] space-y-2.5">
        <button
          onClick={() => {
            setAccountCreated(false);
            navigateTo('triage');
          }}
          className="w-full bg-[#FFC72C] text-slate-950 font-black text-lg py-4 rounded-[14px] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center"
        >
          Start Sorting
        </button>

        {/* The signed-out "Create an Account First" secondary
            button was REMOVED (owner ruling, Nov 7, 2026):
            Start Sorting stands alone in this bar. Sign-up is
            still reachable from the account menu, and the
            post-sign-up return/banner flow is untouched — it
            never depended on this button. */}
      </div>
    </div>
  );
}
