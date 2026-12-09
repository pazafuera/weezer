'use client';

import React from 'react';

// THE MICRO-PROGRAM MODULE (owner, Nov 14, 2026) — replaces
// the always-on Rank/Review toggle and the tools row on the
// Refine stage with one guided, collapsible block:
//
//   Step 1 (lower buckets, undecided): "Rank these, or just
//     review?" — asked once per bucket; the answer is the
//     bucket's remembered mode.
//   Step 2 (Rank mode): "How do you want to start?" — Head
//     to Head / Split in Chunks / Just drag. Picking a tool
//     collapses the module and launches it.
//   Collapsed: a slim strip naming the current mode. After
//     any tool finishes, the stage returns with the module
//     collapsed, so the song list sits as high as possible.
//
// The point is sequence over pile-up: the header's three
// jobs (explain, choose a mode, choose a tool) happen one
// at a time, then get out of the list's way.
//
// Dec 8, 2026: the module sits directly on the Refine
// stage's cover haze now, so its own surfaces wear the
// micro-game row treatment — bg-white/10 containers and
// tool tiles, white labels, white/60 descriptors. The
// gold/white prompt buttons (Rank them / Just review /
// Rank them instead / Go to your …) keep their fills.

export type RefineMode = 'rank' | 'review';

export default function RefineToolsModule({
  open,
  mode,
  isRankableBucket,
  songCount,
  plural,
  onOpen,
  onClose,
  onChooseMode,
  onLaunchMatchups,
  onLaunchSplit,
  toolsTouched = false,
  locked = false,
  lockedPrevPlural,
  onJumpToPrevious
}: {
  open: boolean;
  /** 'rank' | 'review' once decided; null = a lower bucket
   *  the fan hasn't chosen for yet. Rankable buckets are
   *  always 'rank'. */
  mode: RefineMode | null;
  isRankableBucket: boolean;
  songCount: number;
  /** Plural bucket name: "Mids", "Slaps", "Trash". */
  plural: string;
  onOpen: () => void;
  onClose: () => void;
  onChooseMode: (mode: RefineMode) => void;
  onLaunchMatchups: () => void;
  onLaunchSplit: () => void;
  /** True once a tool has actually been used in this bucket
   *  (a matchup session that changed the order, or an applied
   *  split pass). The tools step then speaks as a RETURNING
   *  state — drag first, tools again — instead of a fresh
   *  "how do you want to start?" (owner, Nov 14, 2026). */
  toolsTouched?: boolean;
  /** Sequential gating (owner, Nov 14, 2026): a lower bucket
   *  can't be offered ranking until the lower bucket before
   *  it has been ranked. While locked, the module shows the
   *  lock instead of the rank/review question. */
  locked?: boolean;
  /** Plural name of the bucket that must be ranked first. */
  lockedPrevPlural?: string;
  onJumpToPrevious?: () => void;
}) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Open the ranking tools"
        className="refine-step-in w-full rounded-2xl bg-white/10 hover:bg-white/15 px-4 py-3 flex items-center justify-between shadow-[0_4px_14px_rgba(12,18,32,0.06)] transition cursor-pointer"
      >
        <span className="text-[12px] font-black text-white">
          {locked
            ? `Rank your ${lockedPrevPlural} first to unlock ranking`
            : mode === 'rank'
            ? toolsTouched
              ? 'Drag to refine — or use a tool again'
              : 'Drag to rank, or use a tool'
            : mode === 'review'
              ? 'Just reviewing'
              : `Rank your ${plural}, or just review?`}
        </span>
        <span className="text-[12px] font-black text-white/60">▾</span>
      </button>
    );
  }

  if (locked) {
    return (
      <div className="rounded-2xl bg-white/10 p-4 shadow-[0_14px_30px_rgba(12,18,32,0.08)] refine-step-in">
        <div className="flex items-start justify-between mb-3">
          <span className="text-[10px] font-black uppercase tracking-widest text-white/60 pt-1">
            Optional deep dive
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[12px] font-black text-white/60 underline underline-offset-4 hover:text-white cursor-pointer min-h-[32px] px-1"
          >
            Close ▾
          </button>
        </div>
        <div key="locked" className="refine-step-in">
          <p className="text-[15px] font-black text-white leading-snug mb-1">
            Ranking unlocks in order.
          </p>
          <p className="text-[12px] font-bold text-white/60 leading-snug mb-3">
            Rank your {lockedPrevPlural} first — then these unlock. Until then, these are just sorted.
          </p>
          <button
            type="button"
            onClick={onJumpToPrevious}
            className="w-full rounded-2xl bg-[#FFC72C] px-3 py-3 text-sm font-black text-[#0C1220] shadow-[0_4px_14px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer"
          >
            Go to your {lockedPrevPlural} →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white/10 p-4 shadow-[0_14px_30px_rgba(12,18,32,0.08)] refine-step-in">
      <div className="flex items-start justify-between mb-3">
        <span className="text-[10px] font-black uppercase tracking-widest text-white/60 pt-1">
          {mode === 'rank' ? 'Ranking tools' : 'Optional deep dive'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[12px] font-black text-white/60 underline underline-offset-4 hover:text-white cursor-pointer min-h-[32px] px-1"
        >
          Close ▾
        </button>
      </div>

      {mode === null && (
        <div key="ask" className="refine-step-in">
          <p className="text-[15px] font-black text-white leading-snug mb-3">
            Do you want to Rank your {plural} or Just Review?
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => onChooseMode('rank')}
              className="flex-1 rounded-2xl bg-[#FFC72C] px-3 py-3 text-sm font-black text-[#0C1220] shadow-[0_4px_14px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer"
            >
              Rank them
            </button>
            <button
              type="button"
              onClick={() => onChooseMode('review')}
              className="flex-1 rounded-2xl bg-white px-3 py-3 text-sm font-black text-[#0C1220] shadow-[0_2px_8px_rgba(12,18,32,0.05)] transition active:scale-[0.98] cursor-pointer"
            >
              Just review
            </button>
          </div>
        </div>
      )}

      {mode === 'review' && (
        <div key="review" className="refine-step-in">
          <p className="text-[15px] font-black text-white leading-snug mb-3">
            You're just reviewing these.
          </p>
          <button
            type="button"
            onClick={() => onChooseMode('rank')}
            className="w-full rounded-2xl bg-[#FFC72C] px-3 py-3 text-sm font-black text-[#0C1220] shadow-[0_4px_14px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer"
          >
            Rank them instead
          </button>
        </div>
      )}

      {mode === 'rank' && (
        <div key="tools" className="refine-step-in">
          <p className="text-[15px] font-black text-white leading-snug mb-3">
            {toolsTouched
              ? 'Drag to refine further, or use the tools again:'
              : 'How do you want to rank?'}
          </p>
          <div className="space-y-2.5">
            {toolsTouched && (
              <button
                type="button"
                onClick={onClose}
                className="w-full text-left rounded-2xl bg-white/10 hover:bg-white/15 px-4 py-3.5 transition active:scale-[0.98] cursor-pointer"
              >
                <span className="block text-[15px] font-black text-white">↕️ Just drag</span>
                <span className="block text-xs font-bold text-white/60">
                  Order them yourself in the list.
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onLaunchMatchups}
              className="w-full text-left rounded-2xl bg-white/10 hover:bg-white/15 px-4 py-3.5 transition active:scale-[0.98] cursor-pointer"
            >
              <span className="block text-[15px] font-black text-white">⚡️ Head to Head</span>
              <span className="block text-xs font-bold text-white/60">
                {toolsTouched ? 'Another round, two at a time.' : 'Two at a time. Most precise.'}
              </span>
            </button>
            {songCount > 30 && (
              <button
                type="button"
                onClick={onLaunchSplit}
                className="w-full text-left rounded-2xl bg-white/10 hover:bg-white/15 px-4 py-3.5 transition active:scale-[0.98] cursor-pointer"
              >
                <span className="block text-[15px] font-black text-white">✂️ Split in Chunks</span>
                <span className="block text-xs font-bold text-white/60">
                  {toolsTouched ? 'Split another chunk.' : 'Thirds at a time. Fastest on big buckets.'}
                </span>
              </button>
            )}
            {!toolsTouched && (
              <button
                type="button"
                onClick={onClose}
                className="w-full text-left rounded-2xl bg-white/10 hover:bg-white/15 px-4 py-3.5 transition active:scale-[0.98] cursor-pointer"
              >
                <span className="block text-[15px] font-black text-white">↕️ Just drag</span>
                <span className="block text-xs font-bold text-white/60">
                  Order them yourself in the list.
                </span>
              </button>
            )}
          </div>
          {!isRankableBucket && (
            <button
              type="button"
              onClick={() => onChooseMode('review')}
              className="mt-3 text-[12px] font-black text-white/60 underline underline-offset-4 hover:text-white cursor-pointer"
            >
              Switch to just reviewing
            </button>
          )}
        </div>
      )}
    </div>
  );
}
