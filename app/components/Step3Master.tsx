'use client';
import React, { useState, useRef, useEffect } from 'react';
import { BucketType, Song } from '../data/constants';
import { AudioPreviewButton, FlyingWIcon, RankChip, SortingIncompleteNotice, CARD_GRAY, CoverHazeBackdrop, coverFor } from './SharedUI';
import { getRankedSongs } from '@/utils/rankingUtils';
import type { TriageValue } from '../context/WeezerContext';

// The bucket name under the rank number (Dec 8, 2026):
// the meta line's neutral chip (dot + label) is gone —
// the bucket is named once, in small type beneath the
// numeral in the rank cell. These are the SHORT names
// from Mark's spec for this spot (Banger / Slaps / Mid /
// Skip / Trash). Note BUCKET_CONFIG's slaps label is
// 'Lowkey Slaps': at the label's 11px that measures
// ~76px, which cannot fit the w-16 (64px) cell on one
// line — and a second line would grow the row (see the
// stack math at the rank cell). 'Don't Know It' has no
// entry and needs none: unbucketed songs never reach
// this list (getRankedSongs excludes them, and the row
// bails on 'unknown' before rendering).
const BUCKET_NAME_UNDER_RANK: Record<BucketType, string> = {
  banger: 'Banger',
  slaps: 'Slaps',
  mid: 'Mid',
  skip: 'Skip',
  trash: 'Trash',
};

export default function Step3Master({
  masterList,
  triageMap,
  moveMasterSong,
  setSongBucket,
  setStep,
  onBack,
  onKeepSorting,
  lowerRankOptIns,
  onRankBucket
}: {
  masterList: Song[];
  triageMap: Record<string, TriageValue>;
  moveMasterSong: (idx: number, dir: 'up'|'down') => void;
  setSongBucket: (id: string, bucket: TriageValue) => void;
  setStep: (s: 'wrapped') => void;
  onBack: () => void;
  onKeepSorting: () => void;
  /** Downstream ranking opt-ins: lower buckets the fan chose
   *  to rank carry real rank numbers here too (owner,
   *  Nov 14, 2026 — "when a user opts to rank a bucket, it
   *  should then show up in my final list as ranked"). */
  lowerRankOptIns: BucketType[];
  /** Deep link from the "stopped ranking" divider: land on
   *  that bucket's Refine stage with ranking switched on. */
  onRankBucket: (bucket: BucketType) => void;
}) {
  const triggerHaptic = (duration = 15) => {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) try { navigator.vibrate(duration); } catch (e) {}
  };

  // Final Review only lists explicitly ranked songs. A song missing from the
  // triage map is unranked — never infer a bucket (especially Trash) for it.
  const rankedSongs = getRankedSongs(masterList, triageMap);

  // A bucket is RANKED in the final list when it's one of
  // the always-ranked two or a lower bucket the fan opted
  // into ranking (Nov 14, 2026). Ranked rows get numbers
  // and the drag handle; the rest keep the "-" chip.
  const isRankedFinal = (b: TriageValue | undefined): boolean =>
    b === 'banger' || b === 'slaps' || (b !== undefined && lowerRankOptIns.includes(b as BucketType));

  // THE STOPPED-RANKING DIVIDER (owner, Nov 14, 2026): on
  // the full list, mark where the numbers stop — the first
  // unranked lower bucket with ranked songs above it gets a
  // divider naming it, with a button that deep-links to its
  // Refine stage. Motivates finishing the ranking instead of
  // leaving the tail silently unnumbered.
  const DIVIDER_PLURAL: Partial<Record<BucketType, string>> = { mid: 'Mids', skip: 'Skips', trash: 'Trash' };
  const dividerTarget = (['mid', 'skip', 'trash'] as BucketType[]).find(
    (b) => rankedSongs.some((x) => triageMap[x.id] === b) && !isRankedFinal(b)
  );
  const dividerBeforeIdx = dividerTarget
    ? rankedSongs.findIndex((x) => triageMap[x.id] === dividerTarget)
    : -1;
  const dividerBucket: BucketType | null =
    dividerTarget !== undefined &&
    dividerBeforeIdx > 0 &&
    rankedSongs.slice(0, dividerBeforeIdx).some((x) => isRankedFinal(triageMap[x.id]))
      ? dividerTarget
      : null;

  // Find the index of the very last rankable song (so we can disable the down arrow on it)
  const lastRankableIndex = rankedSongs.map(s => triageMap[s.id]).findLastIndex(b => isRankedFinal(b));

  // Displayed rank numbers count ONLY the rankable songs (Banger/Slaps —
  // the songs that actually carry a master-list rank), in order. Using
  // the row index instead leaked inflated numbers deep into the list
  // whenever unrankable songs sat above a rankable one (e.g. after a
  // song was promoted to Banger from a lower section in triage).
  const rankNumberById = new Map<string, number>();
  rankedSongs.forEach((s) => {
    const b = triageMap[s.id];
    if (isRankedFinal(b)) {
      rankNumberById.set(s.id, rankNumberById.size + 1);
    }
  });

  // ── DRAG-TO-REORDER (owner, Nov 5) ─────────────────────────────
  // Replaces the ↑/↓ arrow buttons, ported from Refine's drag
  // (Step2Refine): the same ☰ handle, the same custom drag ghost,
  // the same touch mechanics (elementFromPoint over
  // [data-song-card] rows). One mechanical difference, forced by
  // this page's update path: Refine writes a whole reordered list
  // in a single update, but Final Review's only write paths are
  // the arrows' own functions — moveSong below, which is the
  // arrow handlers' logic verbatim:
  //
  // BOUNDARY MOVES (UAT P-12) — the rankable rows live in two
  // bucket blocks (Banger, then Lowkey Slaps), so a step whose
  // neighbor sits in a DIFFERENT bucket is exactly a block
  // boundary. A plain master-list swap there used to silently
  // revert on the next normalize, because the bucket never
  // changed. So a boundary step changes the BUCKET through the
  // same write path triage uses (setSongBucket →
  // reconcileMasterList), and the established seating rule
  // applies — promotion seats at the END of the block above,
  // demotion at the START of the block below — while Refine,
  // which derives its lists from the same triageMap + master
  // list, agrees. Steps inside a block are the plain
  // moveMasterSong swap.
  //
  // A drag applies moveSong one adjacent step at a time: touch
  // steps fire per move event, like Refine's live reorder; a
  // mouse drop records a step plan and the effect under it walks
  // the song to the drop row one arrow-step per render. Every
  // step is an update the arrows themselves would have made,
  // through the same normalize/save path — ordering semantics
  // and persistence are unchanged. The arrows' enablement rules
  // bind the drag too: no stepping up from row 0 (the context
  // no-ops it), and no stepping down from the last rankable row
  // (its ↓ was disabled: below Slaps sits Mid, which carries no
  // rank — a one-way demotion out of the ranked region is not
  // this control's job). Rows that had no arrows (the "-" chip
  // buckets) get no drag handle — movement eligibility is
  // unchanged.
  const [dragState, setDragState] = useState<{ songId: string; type: 'mouse' | 'touch' } | null>(null);
  const touchDragState = useRef<{ songId: string; startY: number; isActivated: boolean } | null>(null);
  const [stepPlan, setStepPlan] = useState<{ songId: string; targetIndex: number } | null>(null);

  const moveSong = (song: Song, idx: number, dir: 'up' | 'down') => {
    const bucket = triageMap[song.id];
    const neighborBucket =
      dir === 'up'
        ? idx > 0
          ? triageMap[rankedSongs[idx - 1].id]
          : undefined
        : idx < rankedSongs.length - 1
          ? triageMap[rankedSongs[idx + 1].id]
          : undefined;
    if (
      neighborBucket !== undefined &&
      neighborBucket !== 'unknown' &&
      neighborBucket !== bucket
    ) {
      setSongBucket(song.id, neighborBucket);
    } else {
      moveMasterSong(idx, dir);
    }
  };

  // Step-plan pump (mouse drops): one arrow-step per render
  // until the dragged song reaches the drop row or an arrow
  // guard stops it.
  useEffect(() => {
    if (!stepPlan) return;
    const idx = rankedSongs.findIndex((s) => s.id === stepPlan.songId);
    if (idx === -1 || idx === stepPlan.targetIndex) {
      setStepPlan(null);
      return;
    }
    if (stepPlan.targetIndex < idx) {
      moveSong(rankedSongs[idx], idx, 'up');
    } else if (idx < lastRankableIndex) {
      moveSong(rankedSongs[idx], idx, 'down');
    } else {
      setStepPlan(null);
    }
  });

  const handleDragStart = (e: React.DragEvent, song: Song) => {
    triggerHaptic(25);
    setStepPlan(null);
    const target = e.currentTarget as HTMLElement;

    try {
      const dragGhost = target.cloneNode(true) as HTMLElement;
      dragGhost.style.width = `${target.offsetWidth}px`;
      dragGhost.style.height = `${target.offsetHeight}px`;

      // The ghost is a white floating card now (Dec 2026
      // reskin), matching the touch-drag row's lifted look —
      // the selectors below are unchanged: h3, span.truncate
      // (album line), span.w-16 (rank — widened from w-10
      // with the Dec 8, 2026 number treatment), .cursor-grab
      // (handle).
      dragGhost.style.backgroundColor = '#ffffff';
      dragGhost.style.borderColor = 'transparent';
      dragGhost.style.borderWidth = '0px';
      dragGhost.style.borderStyle = 'solid';
      dragGhost.style.boxShadow = '0 18px 36px rgba(12,18,32,0.28)';
      dragGhost.style.borderRadius = '1rem';

      const h3 = dragGhost.querySelector('h3');
      if (h3) { h3.style.color = '#0C1220'; h3.style.fontWeight = '800'; }

      // Refine's ghost recolors its album line via
      // 'span.text-[10px]'; this port targets the album
      // line by its truncate class instead (the row's only
      // span.truncate).
      const subtitle = dragGhost.querySelector('span.truncate');
      if (subtitle) (subtitle as HTMLElement).style.color = '#3D4A63';

      const rankBadge = dragGhost.querySelector('span.w-16');
      if (rankBadge) {
        (rankBadge as HTMLElement).style.backgroundColor = 'transparent';
        (rankBadge as HTMLElement).style.color = '#0072CE';
      }

      const hamburger = dragGhost.querySelector('.cursor-grab');
      if (hamburger) {
        (hamburger as HTMLElement).style.color = '#0C1220';
        (hamburger as HTMLElement).style.transform = 'scale(1.25)';
      }

      dragGhost.style.position = 'absolute';
      dragGhost.style.top = '-9999px';
      dragGhost.style.left = '-9999px';
      document.body.appendChild(dragGhost);

      const offsetX = e.nativeEvent.offsetX || 30;
      const offsetY = e.nativeEvent.offsetY || 30;
      e.dataTransfer.setDragImage(dragGhost, offsetX, offsetY);

      setTimeout(() => {
        if (document.body.contains(dragGhost)) document.body.removeChild(dragGhost);
      }, 50);
    } catch (err) {
      console.error("Failed to generate custom drag image:", err);
    }

    setTimeout(() => setDragState({ songId: song.id, type: 'mouse' }), 0);
  };

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();

  const handleDrop = (targetIndex: number) => {
    if (!dragState || dragState.type !== 'mouse') return;
    triggerHaptic(15);
    const songId = dragState.songId;
    setDragState(null);
    setStepPlan({ songId, targetIndex });
  };

  const handleTouchStart = (e: React.TouchEvent, song: Song) => {
    const touch = e.touches[0];
    if (touch) {
      touchDragState.current = {
        songId: song.id,
        startY: touch.clientY,
        isActivated: false
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchDragState.current) return;
    const touch = e.touches[0];
    if (!touch) return;

    const deltaY = Math.abs(touch.clientY - touchDragState.current.startY);
    if (!touchDragState.current.isActivated) {
      if (deltaY > 8) {
        touchDragState.current.isActivated = true;
        triggerHaptic(25);
        setStepPlan(null);
        setDragState({ songId: touchDragState.current.songId, type: 'touch' });
      } else return;
    }

    const edgeThreshold = 120;
    if (touch.clientY < edgeThreshold) window.scrollBy(0, -15);
    else if (touch.clientY > window.innerHeight - edgeThreshold) window.scrollBy(0, 15);

    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
    const cardEl = targetEl?.closest('[data-song-card]');
    if (!cardEl) return;

    const targetIndexStr = cardEl.getAttribute('data-index');
    if (targetIndexStr === null) return;
    const targetIndex = parseInt(targetIndexStr, 10);
    if (isNaN(targetIndex)) return;

    const songIdx = rankedSongs.findIndex((s) => s.id === touchDragState.current!.songId);
    if (songIdx === -1 || targetIndex === songIdx) return;

    // One arrow-step toward the row under the finger (the
    // update path moves one row per write — see moveSong).
    if (targetIndex < songIdx) {
      triggerHaptic(12);
      moveSong(rankedSongs[songIdx], songIdx, 'up');
    } else if (songIdx < lastRankableIndex) {
      triggerHaptic(12);
      moveSong(rankedSongs[songIdx], songIdx, 'down');
    }
  };

  const handleTouchEnd = () => {
    if (touchDragState.current) {
      if (touchDragState.current.isActivated) triggerHaptic(15);
      touchDragState.current = null;
      setDragState(null);
    }
  };

  // COVER HAZE (Dec 8, 2026): the page stands on the
  // deck's album-cover motif — the fan's overall #1 song
  // supplies the cover, hazed over the CARD_GRAY base
  // (SharedUI's CoverHazeBackdrop). The white list card,
  // the rows inside it and the floating action bar are
  // unchanged; only the field and the header text sitting
  // on it changed. (Was the pale dot-grid field.)
  const topSong = rankedSongs[0] ?? masterList[0] ?? null;

  return (
    <div
      className="relative -mx-6 -my-4 px-6 pt-4 pb-44 sm:-mx-6 sm:-my-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-my-8 lg:px-8 lg:pt-8"
      style={{ backgroundColor: CARD_GRAY }}
    >
    <CoverHazeBackdrop cover={topSong ? coverFor(topSong) : null} />
    <div className="refine-stage-in relative space-y-6">

      {/* SORTING-INCOMPLETE NOTICE — in-flow above the header when
          triage isn't finished (renders nothing at 206). In-flow
          on purpose: the list derivation above and the fixed
          floating action bar below are both untouched by it. */}
      <SortingIncompleteNotice triageMap={triageMap} onKeepSorting={onKeepSorting} />

      {/* SHARP, SUCCINCT HEADER — no step pill, no top-left back
          link (owner, Oct 18): Back now lives in the floating bar
          at the bottom, next to the Wrapped button. */}
      <div className="text-center space-y-2 px-4 mb-8 pt-2">
        <h1 className={`font-black text-[32px] text-white`}>
          Final Review
        </h1>
        <p className="text-sm font-bold text-white/80 max-w-sm mx-auto leading-tight">
          Make any final tweaks to your top rankings. If a song is in the wrong bucket, go back to fix it!
        </p>
      </div>

      <div className="bg-white rounded-2xl px-3 py-[15px] sm:px-5 sm:py-[23px] shadow-[0_14px_30px_rgba(12,18,32,0.08)]">
        {rankedSongs.length === 0 ? (
          /* Reachable in an edge state (a master list whose songs
             are all un-bucketed after a data heal): the list used
             to render as a blank white card with no explanation. */
          <div className="py-10 text-center space-y-3">
            <p className="text-base font-black text-slate-950">
              Nothing to review yet
            </p>
            <p className="text-sm font-bold text-slate-500 max-w-sm mx-auto leading-snug">
              Songs you put in real buckets during sorting and
              Refine show up here for their final check.
            </p>
            <button
              onClick={() => { triggerHaptic(15); onKeepSorting(); }}
              className="bg-[#0072CE] hover:bg-blue-600 text-white font-black text-sm px-6 py-3 rounded-full transition-colors cursor-pointer"
            >
              Keep sorting →
            </button>
          </div>
        ) : (
        <div className="space-y-1.5" onDragOver={handleDragOver} onDrop={() => handleDrop(rankedSongs.length - 1)}>
          {rankedSongs.map((song, idx) => {
            const bucket = triageMap[song.id];
            // rankedSongs only holds real buckets (getRankedSongs), so
            // 'unknown'/missing can't occur — narrow for the label lookup.
            if (bucket === undefined || bucket === 'unknown') return null;
            const isRankable = isRankedFinal(bucket);

            const isMouseDrag = dragState?.type === 'mouse' && dragState.songId === song.id;
            const isTouchDrag = dragState?.type === 'touch' && dragState.songId === song.id;
            const isLastRow = idx === rankedSongs.length - 1;

            return (
              <React.Fragment key={song.id}>
              {dividerBucket !== null && idx === dividerBeforeIdx && (
                <div className="py-3 px-1">
                  <div className="flex items-center gap-3">
                    <div className="h-[2.5px] flex-1 bg-slate-300 rounded" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#3D4A63]">
                      You stopped ranking here
                    </span>
                    <div className="h-[2.5px] flex-1 bg-slate-300 rounded" />
                  </div>
                  <p className="text-center text-[12px] font-bold text-[#3D4A63] mt-2">
                    Your {DIVIDER_PLURAL[dividerBucket]} are only sorted, not ranked.
                  </p>
                  <div className="flex justify-center mt-2">
                    <button
                      type="button"
                      onClick={() => { triggerHaptic(15); onRankBucket(dividerBucket); }}
                      className="rounded-full bg-[#FFC72C] px-5 py-[10.5px] text-[12px] font-black text-[#0C1220] shadow-[0_2px_8px_rgba(12,18,32,0.08)] transition hover:brightness-105 active:scale-[0.98] cursor-pointer"
                    >
                      Rank your {DIVIDER_PLURAL[dividerBucket]} →
                    </button>
                  </div>
                </div>
              )}
              <div
                data-song-card="true"
                data-index={idx}
                draggable={isRankable}
                onDragStart={isRankable ? (e) => handleDragStart(e, song) : undefined}
                onDragEnd={() => setDragState(null)}
                onDragOver={handleDragOver}
                onDrop={(e) => { e.stopPropagation(); handleDrop(idx); }}
                className={`rounded-2xl px-2.5 py-[6px] flex items-center gap-2.5 transition-all duration-150 ${
                  isMouseDrag
                    ? 'opacity-40 border-2 border-dashed border-slate-300 bg-slate-100 scale-[0.98]'
                    : isTouchDrag
                    ? 'bg-white scale-[1.02] shadow-[0_18px_36px_rgba(12,18,32,0.28)] ring-1 ring-black/5 z-30 relative'
                    : isLastRow
                    ? 'bg-transparent'
                    : 'bg-transparent border-b border-black/5 pb-[5px]'
                }`}
              >

                {/* TWO-LINE ROW (owner, Nov 7): line 1 is the rank
                    chip + title, with the drag handle at its right;
                    line 2 is a single flex row — the small play
                    control and the album name — that never wraps.
                    (The row stacked three lines before: title /
                    pill / album; the bucket pill later rode this
                    line until Dec 8, 2026, when the bucket name
                    moved under the rank number.) The meta line
                    fits at 360px with room to spare now: play
                    button (14px) + "B-Sides & Rarities" (~88px
                    since the year was dropped from this line,
                    Nov 7) + gap (6px) ≈ 108px against ~236px of
                    text-column width; the album span's truncate
                    stays as the safety net, and it remains the
                    row's only span.truncate — the drag ghost
                    recolors it by that selector.
                    COMPACTED (owner, Nov 7, later): the two-line
                    restructure kept the old three-line breathing
                    room, so the row box itself shrank — vertical
                    padding 10px → 4px, drag handle h-8 → h-6, the
                    rank chip h-7 → h-6 (it sizes to its content;
                    the column drives the height, and the ghost's
                    span.w-7 selector still resolves), the title→
                    meta gap 4px → 2px, the pill's vertical padding
                    removed. Rendered height by the numbers,
                    rankable row: borders 4 + padding 8 + line 1
                    (handle) 24 + gap 2 + meta line 15 = 53px,
                    down from 77px (4 + 20 + 32 + 4 + 17) — about
                    a third off. A "-" row: 47px, down from 63px.
                    The 6px gap BETWEEN rows is the list's
                    space-y-1.5, not the row's box — untouched.
                    PILL HEIGHT RESTORED (owner, Nov 7, same day):
                    at py-0 the pill read as a cramped sliver
                    around its emoji + label, so the pill's own
                    py-0.5 came back and ONLY the pill grew —
                    pill 13px → 17px (borders 3 + padding 4 +
                    content 10), meta line 15px → 17px, rankable
                    row 53px → 55px, "-" row 47px → 49px — still
                    far under the old 77px / 63px. The row's
                    padding, the chip, the handle, and the
                    title→meta gap all stay compacted.
                    HAIRLINE (Dec 8, 2026): rows now carry a
                    black/5 bottom border between songs — the
                    borderless tiles read as odd and imbalanced
                    on the cover motif, and the line gives the
                    drag structure. The border's 1px comes out
                    of the bottom padding (pb-[5px] against the
                    base py-[6px]) on every row but the last, so
                    the 55px / 49px heights above hold exactly.
                    BUCKET NAME UNDER THE NUMBER (Dec 8, 2026,
                    later): the neutral chip that rode the meta
                    line (black/5 fill, bucket-color dot, label)
                    is gone — the bucket is named once, under
                    the rank number (see the rank cell). The
                    chip used to set the meta line's 17px; the
                    line now holds that height explicitly
                    (h-[17px]) so the row math doesn't move. */}
                {/* RANK NUMBERS FOR RANKED BUCKETS (top two + opted-in lowers).
                    NUMBER TREATMENT (Dec 8, 2026): the small
                    13px chip read as detached from its song —
                    too small, floating at the title's height.
                    The rank became a large font-black text-2xl
                    numeral in a w-16 cell (fits "#218"), and
                    the row's items-center centers it against
                    the full two-line row. The "-" placeholder
                    takes the same cell so the title column
                    never shifts between row kinds.
                    BUCKET NAME UNDER THE NUMBER (Dec 8, 2026,
                    later): the cell is now a centered stack —
                    the numeral (leading-none, a 24px line box)
                    over the bucket name (text-[11px]
                    font-semibold slate-500, leading-none,
                    1px gap) from BUCKET_NAME_UNDER_RANK. The
                    stack totals 36px, under the text column's
                    43px on ranked rows and ~36.5px on "-"
                    rows, so the 55px / 49px row math above
                    holds and the stack never drives a row's
                    height. The outer span keeps w-16, so the
                    drag ghost's span.w-16 selector still
                    resolves to the cell.
                    BOXED CHIP (Dec 10, 2026): the big blue
                    "#n" is retired for the shared RankChip
                    (SharedUI) — bare slate-600 numeral in a
                    bordered square. THIS PAGE'S CHIP IS THE
                    md SIZE (30px, not the standard 36px):
                    chip 30px + 1px gap + the 11px bucket
                    name = a 42px stack, still under the text
                    column's 43px, so the load-bearing
                    55px / 49px row heights and the drag math
                    hold exactly. A 36px chip would have made
                    the stack 48px and grown every ranked row.
                    The "-" placeholder stays a plain "-",
                    no chip. */}
                <span className="w-16 shrink-0 flex flex-col items-center justify-center">
                  {isRankable ? (
                    <RankChip size="md" rank={rankNumberById.get(song.id) ?? 0} />
                  ) : (
                    <span className="font-black text-2xl leading-none text-slate-400">
                      -
                    </span>
                  )}
                  <span className="mt-[1px] text-[11px] font-semibold leading-none text-slate-500">
                    {BUCKET_NAME_UNDER_RANK[bucket]}
                  </span>
                </span>

                <div className="min-w-0 text-left flex-1">
                  <div className="flex items-center justify-between gap-2">
                    {/* Titles never truncate (owner, Nov 5): long
                        titles wrap to a second line instead of
                        ellipsizing. A wrapped title grows line 1
                        only; the meta line below stays one line. */}
                    <h3 className={`text-sm leading-tight min-w-0 text-[#0C1220] ${isTouchDrag ? 'font-extrabold' : 'font-bold'}`}>{song.title}</h3>
                    {/* DRAG HANDLE — rankable rows only, mirroring
                        the arrows' eligibility: the "-" chip rows
                        never had a reorder control and still don't. */}
                    {isRankable && (
                      <span
                        onTouchStart={(e) => handleTouchStart(e, song)}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        className={`w-6 h-6 flex items-center justify-center text-lg cursor-grab active:cursor-grabbing select-none touch-none transition-transform shrink-0 text-[#0C1220] ${
                          isTouchDrag ? 'scale-125' : ''
                        }`}
                      >
                        ☰
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0 mt-0.5 flex-nowrap h-[17px]">
                    {/* The small play control, exactly as Refine's
                        rows render it (owner, Nov 5) — it replaces
                        the large standalone button that used to sit
                        on the row's right side. CIRCLED PREVIEW
                        (Dec 8, 2026): the shared button's small
                        variant — a 17px ringed circle — replaces
                        the bare ▶ glyph the overrides used to
                        crush it into. The layout slot stays
                        w-3.5 h-3.5, so the meta line's width math
                        above and its 17px height (and the row's
                        55px / 49px box) don't move; the circle
                        centers on the slot and paints ~1.5px into
                        each 6px gap, overlapping nothing. */}
                    <div
                      data-preview-btn="true"
                      className="shrink-0 flex items-center justify-center w-3.5 h-3.5"
                    >
                      <AudioPreviewButton id={song.id} title={song.title} album={song.album} small />
                    </div>
                    <span className="text-[10px] font-semibold truncate min-w-0 text-[#3D4A63]">{song.album}</span>
                  </div>
                </div>
              </div>
              </React.Fragment>
            );
          })}
        </div>
        )}
      </div>
    </div>

      {/* FLOATING ACTION BAR — the Sweater Thread CTA plus Back
          (owner, Oct 18: the top-left back link moved down here).
          Back runs the same onBack the top link used — page.tsx
          wires it to closeMaster, which since Nov 7 always lands
          in Refine, never back at Final Review's entry origin. */}
      <div style={{ bottom: 'calc(74px + env(safe-area-inset-bottom))' }} className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-2 max-w-[calc(100vw-1rem)]">
        <button
          onClick={() => { triggerHaptic(15); onBack(); }}
          className="bg-white hover:bg-slate-100 text-[#0C1220] font-black text-sm px-4 py-[18px] rounded-full border border-slate-200 shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
        >
          ← Back
        </button>
        <button
          onClick={() => { triggerHaptic(20); setStep('wrapped'); }}
          className="bg-[#FFC72C] hover:bg-[#FFD257] text-slate-950 font-black text-sm px-5 sm:px-8 py-[19px] rounded-full shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <FlyingWIcon className="w-6 h-4 text-slate-950" />
          <span>Generate Sweater Thread →</span>
        </button>
      </div>

    </div>
  );
}
