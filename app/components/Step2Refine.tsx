'use client';
import React, { useState, useRef, useEffect } from 'react';
import { BucketType, Song, BUCKET_CONFIG, BUCKET_TRANSITIONS } from '../data/constants';
import { getProgressState, type TriageValue } from '../context/WeezerContext';
import { loadSortPath, sortPathSongIds } from '../lib/sortPath';
import { loadRefineDecisions, recordRefineDecision } from '../lib/lowerRank';
import { FlyingWIcon, AudioPreviewButton, RankChip, SortingIncompleteNotice, CARD_GRAY, CoverHazeBackdrop, coverFor } from './SharedUI';
import { getRankedSongs, seatMovedSongInBucket } from '@/utils/rankingUtils';
import Step1_5Matchups from './Step1_5Matchups';
import Step1_5SplitPass from './Step1_5SplitPass';
import RefineToolsModule, { type RefineMode } from './RefineToolsModule';

// Plural bucket names for the split pass's copy ("Split the
// Mids", "Best Slaps").
const SPLIT_PLURAL: Record<BucketType, string> = {
  banger: 'Bangers',
  slaps: 'Slaps',
  mid: 'Mids',
  skip: 'Skips',
  trash: 'Trash'
};

// The bucket strip (Dec 6, 2026 reskin): a flat band of the
// bucket's own solid color with white text across the top of
// the list card — the bucket wearing its color the way the
// deck's cards wear their album color. (Was a pastel -100
// tint framed inside the card, Round 2.)
const BAND_STRIP: Record<BucketType, string> = {
  banger: 'bg-emerald-600',
  slaps: 'bg-blue-600',
  mid: 'bg-amber-600',
  skip: 'bg-orange-600',
  trash: 'bg-rose-600',
};

// The stage band's label (owner, Nov 7): the band drops "Lowkey"
// — it renders "SLAPS (n)" — so the label and the Help Me Rank
// button each fit on one line at phone widths. BAND CONTEXT ONLY:
// BUCKET_CONFIG's 'Lowkey Slaps' label still names the bucket
// everywhere else (triage, tier names, Thread copy, the promote /
// demote controls below).
const BAND_LABEL: Record<BucketType, string> = {
  banger: 'Banger',
  slaps: 'Slaps',
  mid: 'Mid',
  skip: 'Skip',
  trash: 'Trash',
};

const REFINEMENT_STAGES: { bucket: BucketType; title: string; desc: string; nextBtn: string; rankTitle?: string }[] = [
  { bucket: 'banger', title: 'Rank Your Bangers', desc: "To you, these songs are the best of the best.", nextBtn: "Next: Rank Slaps →" },
  { bucket: 'slaps', title: 'Rank Your Slaps', desc: "You think these songs rock, but they wouldn't make your 20-song mixtape.", nextBtn: "Next: Review Mid →" },
  { bucket: 'mid', title: 'Review Your Mids', desc: "These are good jams but wouldn't make your Spotify playlist.", nextBtn: "Next: Review Skips →", rankTitle: 'Rank Your Mids' },
  { bucket: 'skip', title: 'Review Your Skips', desc: "These are songs you skip when no one is watching.", nextBtn: "Next: Review Trash →", rankTitle: 'Rank Your Skips' },
  { bucket: 'trash', title: 'Review Your Trash', desc: "These are songs you'd be fine never hearing again.", nextBtn: "Generate Final List →", rankTitle: 'Rank Your Trash' },
];

// STAGE RESUME (Nov 6, 2026): stageIdx is component state, so a
// full page reload — iOS discarding the backgrounded app while the
// owner flips between apps — remounted Refine at stage 0 (Bangers)
// even mid-work on a later stage. The stage now persists in
// sessionStorage (the same session-scoped lifetime the app already
// uses for weezer-pending-scroll-restore). Restore rule, applied
// in the state initializer below:
// - A deliberate landing stage (initialStageIdx > 0 — Final
//   Review's Back, the Wrapped edit-intent) always wins; the
//   persisted value is never read.
// - A fresh matchup entry (autoStartMatchups armed) never reads
//   it either — the pre-sort decides the landing — and entering
//   that way clears it.
// - Otherwise (a reload/remount mid-work) the persisted stage is
//   restored.
// The persisted value is cleared when Refine completes (the last
// stage's Generate button) and on a fresh matchup entry; ordinary
// exits (back to triage, keep sorting) leave it in place, so
// coming back resumes the stage the work was on.
const REFINE_STAGE_KEY = 'weezer-refine-stage';

function readPersistedRefineStage(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(REFINE_STAGE_KEY);
    if (raw === null) return null;
    const idx = Number.parseInt(raw, 10);
    if (!Number.isFinite(idx) || idx < 0 || idx >= REFINEMENT_STAGES.length) return null;
    return idx;
  } catch {
    return null;
  }
}

function persistRefineStage(idx: number) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(REFINE_STAGE_KEY, String(idx));
  } catch {
    /* storage unavailable — resume simply won't survive a reload */
  }
}

function clearPersistedRefineStage() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(REFINE_STAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export default function Step2Refine({
  bucketRanks,
  triageMap,
  masterList,
  onUpdateRanks,
  handleFinishBucketRanking,
  onBackToTriage,
  onKeepSorting,
  autoStartMatchups,
  initialStageIdx = 0,
  onStageChange,
  lowerRankOptIns,
  onToggleLowerRank,
  openTools,
  onConsumeOpenTools,
}: {
  bucketRanks: Record<BucketType, Song[]>;
  triageMap: Record<string, TriageValue>;
  masterList: Song[];
  onUpdateRanks: (newRanks: Record<BucketType, Song[]>, newMap?: Record<string, TriageValue>) => void;
  handleFinishBucketRanking: () => void;
  onBackToTriage: () => void;
  onKeepSorting: () => void;
  autoStartMatchups: boolean;
  initialStageIdx?: number;
  onStageChange?: (idx: number) => void;
  lowerRankOptIns: BucketType[];
  onToggleLowerRank: (bucket: BucketType, on: boolean) => void;
  /** Armed by the My Rankings prompt's deep link: land with
   *  the tools module open on its tool step. Consumed on
   *  sight (onConsumeOpenTools clears the context flag). */
  openTools: boolean;
  onConsumeOpenTools: () => void;
}) {
  // Set inside the initializer when the stage came from
  // sessionStorage, so the prop-sync effect below doesn't stomp
  // the restore with the mount-time prop (0) on its first run.
  const restoredStageRef = useRef(false);
  const [stageIdx, setStageIdx] = useState(() => {
    if (initialStageIdx > 0) return initialStageIdx;
    if (autoStartMatchups) return 0;
    const persisted = readPersistedRefineStage();
    if (persisted !== null) {
      restoredStageRef.current = true;
      return persisted;
    }
    return initialStageIdx;
  });
  // The prop-sync effect skips exactly its mount run when the
  // initializer restored a persisted stage; later prop changes
  // (a deliberate landing while mounted) apply normally.
  const skipPropSyncRef = useRef(restoredStageRef.current);

  // Stage moves go through here so the context copy stays current:
  // a return landing (Final Review's Back) reads it back as
  // initialStageIdx and lands on the stage the user left.
  const goToStage = (idx: number) => {
    setStageIdx(idx);
    persistRefineStage(idx);
    onStageChange?.(idx);
  };

  const [showMatchups, setShowMatchups] = useState(false);
  const [showSplit, setShowSplit] = useState(false);

  // STAGE ENTRANCE (Dec 6, 2026 reskin): the stage view
  // (header + tools module + list card) renders under a key
  // of stage + this counter; a return from a tool bumps the
  // counter, so stage changes and tool returns both remount
  // the view and replay its rise entrance — the deck's
  // covered-arrival feel at page scale. Purely presentational:
  // every piece of state lives outside the keyed wrapper.
  const [stageViewCount, setStageViewCount] = useState(0);
  const toolOpenRef = useRef(false);
  useEffect(() => {
    const toolOpen = showMatchups || showSplit;
    if (toolOpenRef.current && !toolOpen) {
      setStageViewCount((c) => c + 1);
    }
    toolOpenRef.current = toolOpen;
  }, [showMatchups, showSplit]);

  useEffect(() => {
    if (skipPropSyncRef.current) {
      skipPropSyncRef.current = false;
      return;
    }
    setStageIdx(initialStageIdx);
    persistRefineStage(initialStageIdx);
  }, [initialStageIdx]);

  // The old mount-only auto-start (fire the first matchup
  // stage's pre-sort on a fresh entry) retired Nov 21, 2026:
  // Head to Head is now the default on EVERY ranking stage's
  // first showing — see the stage-entry effect below, where
  // canOrder and the stage's songs are known.

  const currentStage = REFINEMENT_STAGES[stageIdx] || REFINEMENT_STAGES[0];
  // An opted-in lower stage speaks the ranking language
  // (Rank Your Mids…), not the review language.
  const stageTitle =
    lowerRankOptIns.includes(currentStage.bucket) && currentStage.rankTitle
      ? currentStage.rankTitle
      : currentStage.title;
  // The subhead is the explainer only, in both modes: the
  // "put them in rank order / promote or demote" instruction
  // tail retired Nov 14, 2026 — the tools module under the
  // header carries the ranking ask now (owner).
  const stageDesc = currentStage.desc;
  const bucket = currentStage.bucket;

  const songs = bucketRanks[bucket] || [];

  // TRUE OVERALL RANK NUMBERS (owner, Nov 5): the chip on a stage
  // row shows the song's rank in the overall ranking — the same
  // number Final Review shows for it — not its position within
  // this bucket (his #1 Slap is his #21 song overall). Derived
  // from the exact source Final Review uses — getRankedSongs over
  // the master list, counting only the RANKED buckets in order —
  // so the two pages can never disagree. A bucket is ranked when
  // it's one of the always-ranked two or a lower bucket the fan
  // opted into ranking (lowerRankOptIns, the account-level flag
  // whose durable home is the DB row) — the same predicate Final
  // Review's isRankedFinal applies (Dec 9, 2026: this map used to
  // count Banger / Lowkey Slaps only, so an opted-in lower bucket
  // had no numbers to show even though the fan ranked it; a
  // bucketed-but-unranked lower bucket still gets none).
  // Display-only: no ordering, data, or state changes. The
  // within-bucket index remains as a defensive fallback for a
  // song with no master-list position (unreachable in normal
  // flow: bucketRanks is itself derived from the master list).
  const rankNumberById = new Map<string, number>();
  getRankedSongs(masterList, triageMap).forEach((s) => {
    const b = triageMap[s.id];
    if (
      b === 'banger' ||
      b === 'slaps' ||
      (b !== undefined && lowerRankOptIns.includes(b as BucketType))
    ) {
      rankNumberById.set(s.id, rankNumberById.size + 1);
    }
  });

  const cfg = BUCKET_CONFIG[bucket];
  // Bangers and Slaps are ranked by the project itself: they
  // carry rank numbers. A lower bucket joins the ordering
  // when its Rank toggle is on (downstream ranking, Nov 12,
  // 2026) — drag, the handle, Help Me Rank, and (Dec 9, 2026)
  // the rank number all follow canOrder, so a ranked lower
  // bucket is numbered just like Bangers and Slaps, and an
  // unranked one shows no number (owner, Nov 12 / Dec 9).
  const isRankableBucket = bucket === 'banger' || bucket === 'slaps';
  const optedIn = !isRankableBucket && lowerRankOptIns.includes(bucket);
  const canOrder = isRankableBucket || optedIn;
  // THE MICRO-PROGRAM MODULE (owner, Nov 14, 2026) — the
  // Nov 12 Rank/Review toggle and the Nov 13 tools row are
  // replaced by one guided, collapsible module under the
  // header (RefineToolsModule): step 1 asks rank-or-review
  // once per lower bucket, step 2 offers the tools, and the
  // resting state is a slim collapsed strip so the song list
  // sits high. The mode itself still rides the existing
  // opt-in flag (canOrder above); what's new is a device-
  // local record of DECISIONS, so "chose Review" is
  // distinguishable from "never asked" and step 1 only
  // greets the undecided.
  // The completeness gate is measured against the fan's own
  // finish line (owner, Nov 20, 2026): on a sort path,
  // finishing the path IS finishing triage. The full-pool
  // check alone hid this module — the rank-or-review
  // question and the tools with it — from every scoped
  // sorter, leaving Final Review's divider as the only door
  // to ranking the lower buckets.
  const activePath = loadSortPath();
  const triageDone =
    activePath && activePath.kind !== 'all'
      ? sortPathSongIds(activePath).every(
          (id) => triageMap[id] !== undefined
        )
      : getProgressState(triageMap, masterList).isTriageComplete;
  const showModule = songs.length > 0 && (isRankableBucket || triageDone);
  const [modeDecisions, setModeDecisions] = useState<Partial<Record<BucketType, RefineMode>>>({});
  const [decisionsLoaded, setDecisionsLoaded] = useState(false);
  useEffect(() => {
    setModeDecisions(loadRefineDecisions());
    setDecisionsLoaded(true);
  }, []);
  const moduleMode: RefineMode | null = isRankableBucket
    ? 'rank'
    : optedIn
      ? 'rank'
      : (modeDecisions[bucket] ?? null);
  // SEQUENTIAL GATING (owner, Nov 14, 2026): a lower bucket
  // is only OFFERED ranking once the lower bucket before it
  // (Mid → Skip → Trash) has been ranked. An empty previous
  // bucket never locks. A bucket already opted in keeps its
  // ranking even if the one before it is later un-ranked.
  const LOWER_SEQ: BucketType[] = ['mid', 'skip', 'trash'];
  const prevLower: BucketType | undefined = !isRankableBucket
    ? LOWER_SEQ[LOWER_SEQ.indexOf(bucket) - 1]
    : undefined;
  const rankLocked =
    !!prevLower &&
    !optedIn &&
    (bucketRanks[prevLower] || []).length > 0 &&
    !lowerRankOptIns.includes(prevLower);
  const [moduleOpen, setModuleOpen] = useState(false);
  // Landings: an undecided lower bucket opens on its
  // question; anything already decided lands collapsed.
  useEffect(() => {
    if (!decisionsLoaded) return;
    setModuleOpen(!isRankableBucket && moduleMode === null && showModule && !rankLocked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, decisionsLoaded]);
  // The My Rankings prompt arms openTools: land on the tools.
  useEffect(() => {
    if (openTools) {
      setModuleOpen(true);
      onConsumeOpenTools();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTools]);
  // MATCHUP AUTO-START (owner, Nov 21, 2026): Head to Head is
  // the default way to rank — the first time a ranking stage
  // is shown, its matchups open on their own instead of
  // hiding behind the collapsed tools strip. The tools strip
  // stays the way back in, and drag stays available the
  // moment a session ends.
  // THE GATE (Dec 9, 2026): the navigation layer's arm
  // (autoStartMatchups) is the authority, and it is computed
  // from ACCOUNT data — the finish seam arms a first refine
  // pass, ordinary entries arm only a sort still in progress,
  // and an account showing a completed process is never
  // armed, on any device. This effect used to consult only
  // the device record below, so a veteran on a fresh device
  // was greeted with the sweep on a routine Refine visit;
  // the record now only spaces the greeting within an armed
  // pass (once per bucket). A deliberate tools landing
  // (openTools, from Final Review) keeps its landing. A
  // return landing on a later stage keeps its stage list too
  // — the auto-start greets fresh entries (which land at
  // stage 0) and stage changes along the runway, not
  // restorations of work in progress.
  const [autoStarted, setAutoStarted] = useState<BucketType[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('weezer-matchup-autostarted');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter(
            (b): b is BucketType =>
              b === 'banger' ||
              b === 'slaps' ||
              b === 'mid' ||
              b === 'skip' ||
              b === 'trash'
          )
        : [];
    } catch {
      return [];
    }
  });
  const mountStageRef = useRef(stageIdx);
  useEffect(() => {
    if (!autoStartMatchups) return;
    if (showMatchups || showSplit || openTools) return;
    if (!canOrder || songs.length < 2) return;
    if (stageIdx === mountStageRef.current && initialStageIdx !== 0) return;
    if (autoStarted.includes(bucket)) return;
    const next = [...autoStarted, bucket];
    setAutoStarted(next);
    try {
      window.localStorage.setItem(
        'weezer-matchup-autostarted',
        JSON.stringify(next)
      );
    } catch {
      /* the in-state record still holds for the session */
    }
    setShowMatchups(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageIdx]);
  // TOOL-USE MEMORY (owner, Nov 14, 2026): once a tool has
  // actually been used in a bucket — a matchup session that
  // changed the order, or an applied split pass — the module
  // speaks as a returning state ("drag to refine further, or
  // use the tools again") instead of a fresh start. Device-
  // local, like the mode decisions.
  const [toolUse, setToolUse] = useState<Partial<Record<BucketType, boolean>>>({});
  useEffect(() => {
    try {
      const raw = localStorage.getItem('weezer-refine-tooluse');
      if (raw) setToolUse(JSON.parse(raw));
    } catch { /* storage unavailable */ }
  }, []);
  const markToolUsed = (b: BucketType) => {
    setToolUse((prev) => {
      if (prev[b]) return prev;
      const next = { ...prev, [b]: true };
      try { localStorage.setItem('weezer-refine-tooluse', JSON.stringify(next)); } catch { /* best-effort */ }
      return next;
    });
  };
  const chooseRefineMode = (m: RefineMode) => {
    if (m === 'rank' && rankLocked) return;
    triggerHaptic(10);
    if (!isRankableBucket) {
      onToggleLowerRank(bucket, m === 'rank');
      setModeDecisions(recordRefineDecision(bucket, m));
    }
    if (m === 'review') setModuleOpen(false);
  };
  const transitions = BUCKET_TRANSITIONS[bucket];

  const [pendingMove, setPendingMove] = useState<{ song: Song; targetBucket: BucketType } | null>(null);

  const [dragState, setDragState] = useState<{ bucket: BucketType; songId: string; type: 'mouse' | 'touch' } | null>(null);
  const touchDragState = useRef<{ bucket: BucketType; songId: string; startIndex: number; currentIndex: number; startY: number; isActivated: boolean } | null>(null);

  const triggerHaptic = (duration = 15) => {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) try { navigator.vibrate(duration); } catch (e) {}
  };

  const handleNext = () => {
    triggerHaptic(20);
    window.scrollTo(0, 0);
    if (stageIdx < REFINEMENT_STAGES.length - 1) {
      goToStage(stageIdx + 1);
      setShowMatchups(false);
    } else {
      // Refine is complete: the resume point has done its job.
      clearPersistedRefineStage();
      handleFinishBucketRanking();
    }
  };

  const handleBack = () => {
    triggerHaptic(15);
    window.scrollTo(0, 0);
    if (stageIdx > 0) {
      goToStage(stageIdx - 1);
      setShowMatchups(false);
    } else if (onBackToTriage) {
      onBackToTriage();
    }
  };

  const handleDragStart = (e: React.DragEvent, b: BucketType, song: Song) => { 
    triggerHaptic(25); 
    const target = e.currentTarget as HTMLElement;

    try {
      const dragGhost = target.cloneNode(true) as HTMLElement;
      dragGhost.style.width = `${target.offsetWidth}px`;
      dragGhost.style.height = `${target.offsetHeight}px`;

      // The ghost wears the deck payoff's floating-card
      // idiom (Dec 6, 2026 reskin): a white card with a soft
      // shadow — the same treatment the payoff's dragged row
      // and this list's touch-dragged row wear. (Was a dark
      // slate card with an amber frame.) Visual only: the
      // drag mechanics are untouched.
      dragGhost.style.backgroundColor = '#ffffff';
      dragGhost.style.borderColor = 'transparent';
      dragGhost.style.borderWidth = '0px';
      dragGhost.style.borderStyle = 'solid';
      dragGhost.style.boxShadow = '0 18px 36px rgba(12,18,32,0.28)';
      dragGhost.style.borderRadius = '0.75rem';

      const h3 = dragGhost.querySelector('h3');
      if (h3) { h3.style.color = '#0C1220'; h3.style.fontWeight = '800'; }

      const subtitle = dragGhost.querySelector('span.text-xs');
      if (subtitle) subtitle.style.color = '#64748b';

      const rankBadge = dragGhost.querySelector('[data-rank-num]');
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

    setTimeout(() => setDragState({ bucket: b, songId: song.id, type: 'mouse' }), 0); 
  };

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();

  const handleDrop = (targetBucket: BucketType, targetIndex: number) => {
    if (!dragState || dragState.bucket !== targetBucket) return;
    const list = [...bucketRanks[targetBucket]];
    const currentIndex = list.findIndex(s => s.id === dragState.songId);
    if (currentIndex === -1) return;

    const [movedItem] = list.splice(currentIndex, 1);
    list.splice(targetIndex, 0, movedItem);

    triggerHaptic(15);
    setDragState(null);
    onUpdateRanks({ ...bucketRanks, [targetBucket]: list });
  };

  const handleTouchStart = (e: React.TouchEvent, b: BucketType, song: Song, index: number) => {
    const touch = e.touches[0];
    if (touch) {
      touchDragState.current = { 
        bucket: b, 
        songId: song.id, 
        startIndex: index, 
        currentIndex: index, 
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
        setDragState({ bucket: touchDragState.current.bucket, songId: touchDragState.current.songId, type: 'touch' });
      } else return;
    }

    const edgeThreshold = 120;
    if (touch.clientY < edgeThreshold) window.scrollBy(0, -15);
    else if (touch.clientY > window.innerHeight - edgeThreshold) window.scrollBy(0, 15);

    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
    const cardEl = targetEl?.closest('[data-song-card]');
    if (!cardEl) return;

    const targetIndexStr = cardEl.getAttribute('data-index');
    if (targetIndexStr !== null) {
      const targetIndex = parseInt(targetIndexStr, 10);
      if (!isNaN(targetIndex) && targetIndex !== touchDragState.current.currentIndex) {
        triggerHaptic(12);
        const b = touchDragState.current.bucket;
        const list = [...bucketRanks[b]];
        const [moved] = list.splice(touchDragState.current.currentIndex, 1);
        list.splice(targetIndex, 0, moved);
        touchDragState.current.currentIndex = targetIndex;
        onUpdateRanks({ ...bucketRanks, [b]: list });
      }
    }
  };

  const handleTouchEnd = () => {
    if (touchDragState.current) {
      if (touchDragState.current.isActivated) triggerHaptic(15);
      touchDragState.current = null;
      setDragState(null);
    }
  };

  const promptMoveSong = (song: Song, targetBucket: BucketType) => {
    triggerHaptic(10);
    setPendingMove({ song, targetBucket });
  };

  const confirmMoveSong = () => {
    if (!pendingMove) return;
    triggerHaptic(20);

    const { song, targetBucket } = pendingMove;
    const sourceList = bucketRanks[bucket].filter(s => s.id !== song.id);
    // SEATING (owner, Nov 7): a demotion lands at the TOP of the
    // bucket it drops into; a promotion lands at the BOTTOM of the
    // bucket it rises into. The rule lives in seatMovedSongInBucket
    // (rankingUtils) — the old unconditional append here put songs
    // demoted out of Bangers at the bottom of Slaps.
    const targetList = seatMovedSongInBucket(bucketRanks[targetBucket], song, bucket, targetBucket);
    const nextTriage = { ...triageMap, [song.id]: targetBucket };

    onUpdateRanks({ ...bucketRanks, [bucket]: sourceList, [targetBucket]: targetList }, nextTriage);
    setPendingMove(null);
  };

  const handleSongTitleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const card = e.currentTarget.closest('[data-song-card]');
    const previewBtn = card?.querySelector<HTMLButtonElement>('[data-preview-btn] button');
    if (previewBtn) previewBtn.click();
  };

  // THE SPLIT PASS takeover (Nov 13, 2026): coarse-sort game
  // for big buckets — see Step1_5SplitPass. onApply writes the
  // new order but keeps the takeover open (its done panel
  // offers to split a third); onExit closes it.
  if (showSplit && canOrder && songs.length > 30) {
    return (
      <Step1_5SplitPass
        songs={songs}
        bucket={bucket}
        plural={SPLIT_PLURAL[bucket]}
        onApply={(sorted) => {
          markToolUsed(bucket);
          onUpdateRanks({ ...bucketRanks, [bucket]: sorted });
        }}
        onExit={() => setShowSplit(false)}
        triageMap={triageMap}
        onKeepSorting={onKeepSorting}
      />
    );
  }

  if (showMatchups && canOrder && songs.length >= 2) {
    return (
      <Step1_5Matchups
        songs={songs}
        bucketTitle={bucket === 'banger' ? 'Banger' : bucket === 'slaps' ? 'Slap' : cfg.label}
        onComplete={(sorted) => {
          // A session counts as USED when it changed the
          // order (Skip Pre-Sort and hold-only sessions hand
          // back the same sequence and don't count).
          const before = (bucketRanks[bucket] || []).map((x) => x.id).join('|');
          const after = sorted.map((x) => x.id).join('|');
          if (before !== after) markToolUsed(bucket);
          onUpdateRanks({ ...bucketRanks, [bucket]: sorted });
          setShowMatchups(false);
        }}
        triageMap={triageMap}
        onKeepSorting={onKeepSorting}
      />
    );
  }

  return (
    <div
      className="pb-40 relative -mx-6 -my-4 px-6 pt-4 sm:-mx-6 sm:-my-6 sm:px-6 sm:pt-6 sm:pb-44 lg:-mx-8 lg:-my-8 lg:px-8 lg:pt-8 lg:pb-48"
      style={{ backgroundColor: CARD_GRAY }}
    >
      {/* COVER HAZE (Dec 8, 2026): the stage stands on the
          deck's album-cover motif — the stage bucket's
          highest-seated song supplies the cover, hazed over
          the CARD_GRAY base (SharedUI's CoverHazeBackdrop);
          the white list sheet and the sticky nav below are
          unchanged, and the header/module chrome that sits
          directly on the haze went white with it. (Was the
          pale dot-grid field, Dec 6 reskin.) */}
      <CoverHazeBackdrop cover={songs[0] ? coverFor(songs[0]) : null} />

      <div className="relative space-y-6">
      {/* SORTING-INCOMPLETE NOTICE — tops every refine stage when
          triage isn't finished (renders nothing at 206). The
          matchups interstitial above replaces this whole view
          while it runs; since the owner's Nov 7, 2026 ruling the
          notice renders INSIDE the takeover too (Step1_5Matchups
          receives triageMap/onKeepSorting and shows it at the top
          of its column), closing the gap the Nov 3 bracketing
          compromise left. */}
      <SortingIncompleteNotice triageMap={triageMap} onKeepSorting={onKeepSorting} />

      {/* CUSTOM CONFIRMATION MODAL OVERLAY */}
      {pendingMove && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl px-6 py-[25px] w-full max-w-sm animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-2xl">{BUCKET_CONFIG[pendingMove.targetBucket].emoji}</span>
              <h3 className="text-xl font-black text-slate-900">
                Move to {BUCKET_CONFIG[pendingMove.targetBucket].label}?
              </h3>
            </div>
            <p className="text-sm font-medium text-slate-600 mb-6 leading-relaxed">
              Are you sure you want to move <span className="font-bold text-slate-900">"{pendingMove.song.title}"</span>?
              {/* DRAG TIP — only on stages where this list actually
                  offers drag-reorder. canOrder is the flag
                  that renders the ☰ handle and enables dragging
                  (Banger / Lowkey Slaps, plus a lower bucket the
                  fan opted to rank); a lower stage without the
                  opt-in has no drag, so the tip must not claim
                  there is (owner, Nov 3). No substitute advice
                  where it doesn't apply — the box just isn't there. */}
              {canOrder && (
                <>
                  <br /><br />
                  <span className="text-xs text-slate-500 flex gap-1.5 bg-slate-50 p-[9px] rounded-xl">
                    <span className="shrink-0">💡</span>
                    <span>To simply reorder songs within this list, hold and drag the ☰ icon instead.</span>
                  </span>
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button onClick={() => setPendingMove(null)} className="flex-1 px-4 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition cursor-pointer">
                Cancel
              </button>
              <button 
                onClick={confirmMoveSong} 
                className={`flex-1 px-4 py-3.5 rounded-2xl text-slate-950 font-black shadow-sm transition cursor-pointer
                  ${pendingMove.targetBucket === 'banger' ? 'bg-blue-300 hover:bg-blue-400' : ''}
                  ${pendingMove.targetBucket === 'slaps' ? 'bg-emerald-300 hover:bg-emerald-400' : ''}
                  ${pendingMove.targetBucket === 'mid' ? 'bg-amber-300 hover:bg-amber-400' : ''}
                  ${pendingMove.targetBucket === 'skip' ? 'bg-orange-300 hover:bg-orange-400' : ''}
                  ${pendingMove.targetBucket === 'trash' ? 'bg-rose-300 hover:bg-rose-400' : ''}
                `}
              >
                Yes, Move It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STAGE VIEW — the header, the tools module, and the
          list card ride one keyed wrapper: a stage change or
          a return from a tool remounts it and replays the
          rise entrance (see stageViewCount above). */}
      <div key={`${stageIdx}:${stageViewCount}`} className="refine-stage-in space-y-6">
      {/* EYEBROW (owner, Nov 7) — every stage carries the same
          eyebrow, "It's Time to Refine", in the style the old
          UAT P-10 stage indicator used. The "Stage X of 5" count
          is gone from the Refine flow entirely: it rendered only
          on stages 2–5, which read as a leftover artifact next
          to the eyebrow-less first stage. (P-10's "← Dashboard"
          pill beside the old indicator was already removed
          app-wide on Oct 19 — the app menu is the way to the
          dashboard.) CENTERED above the headline (owner, Nov 7,
          later): the indicator's old left alignment and its pl-1
          went with the count — the eyebrow now sits centered over
          the centered headline block below it, on all five stages
          (this header renders once per stage from the stage data).
          SPACING (owner, Nov 7, later still): the eyebrow sits
          RIGHT above the headline (~3px of visible gap), not
          floating well above it. The pair renders inside one
          plain wrapper so it takes a single space-y-6 slot from
          the root: as separate root children they stacked the
          root's 24px slot margin plus the headline block's pt-2
          (8px) between the two lines — ~43px glyph-to-glyph once
          the line boxes' half-leadings are counted. Inside the
          wrapper the eyebrow carries -mb-2 and the headline
          block drops its pt-2, which cancels the headline's top
          half-leading: 2.75px (eyebrow bottom half-leading) +
          8px (headline top half-leading) − 8px = ~3px. (A -mt-*
          on the headline block could not do this job — the
          root's space-y selector outranks a lone margin utility —
          and an -mb-* on an un-wrapped eyebrow lost to space-y's
          margin-bottom: 0 whenever the sorting-incomplete notice
          renders above it; the wrapper makes the tight gap hold
          in both states.) */}
      <div>
      <div className="text-center -mb-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-white/60">
          It's Time to Refine
        </span>
      </div>

      {/* HEADER — the headline wraps balanced (owner, Nov 5):
          the old "Rank Your Lowkey Slaps" broke unbalanced,
          stranding a single word on the second line. Since
          Nov 7 the Slaps title is "Rank Your Slaps", which fits
          one line at this size on a 390px screen (~230px of
          glyphs vs ~326px available); the other four titles fit
          one line too. text-wrap: balance stays as the safety
          treatment. (The arbitrary-property form is deliberate:
          this project is on Tailwind 3.3, which has no
          text-balance utility.) */}
      <div className="text-center space-y-2 px-4 mb-8">
        <h1 className="font-black text-[32px] text-white [text-wrap:balance]">{stageTitle}</h1>
        <p className="text-sm font-bold text-white/80 max-w-sm mx-auto leading-tight">{stageDesc}</p>
        {/* STAGE PROGRESS (Dec 6, 2026 reskin) — the deck's
            header treatment: a plain position label over a
            slim gold bar, here tracking the five stages. The
            bar-and-label pairing is the deck's idiom; the
            count text rides with it (flagged in the reskin
            report against its Nov 7 removal). */}
        <div className="max-w-md mx-auto pt-3 text-left">
          <span className="text-[13px] font-black text-white">
            Stage {stageIdx + 1} of {REFINEMENT_STAGES.length}
          </span>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-[#FFC72C] transition-all duration-300"
              style={{ width: `${((stageIdx + 1) / REFINEMENT_STAGES.length) * 100}%` }}
            />
          </div>
        </div>
      </div>
      </div>

      {/* THE MICRO-PROGRAM MODULE — between the header and
          the list card (owner, Nov 14, 2026). Collapsed, it's
          one slim strip; the song list below is the star. */}
      {showModule && (
        <RefineToolsModule
          open={moduleOpen}
          mode={moduleMode}
          isRankableBucket={isRankableBucket}
          songCount={songs.length}
          plural={SPLIT_PLURAL[bucket]}
          onOpen={() => setModuleOpen(true)}
          onClose={() => setModuleOpen(false)}
          onChooseMode={chooseRefineMode}
          onLaunchMatchups={() => { setModuleOpen(false); setShowMatchups(true); }}
          onLaunchSplit={() => { setModuleOpen(false); setShowSplit(true); }}
          toolsTouched={!!toolUse[bucket]}
          locked={rankLocked}
          lockedPrevPlural={prevLower ? SPLIT_PLURAL[prevLower] : undefined}
          onJumpToPrevious={() => goToStage(stageIdx - 1)}
        />
      )}

      {/* ACTIVE BUCKET DRAG-AND-DROP CONTAINER */}
      <div className="bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] overflow-hidden" onDragOver={canOrder ? handleDragOver : undefined} onDrop={canOrder ? () => handleDrop(bucket, songs.length) : undefined}>

        {/* The bucket strip sits flush across the card's top
            (Dec 6, 2026 reskin): flat bucket color, white
            text, one line — the label never wraps and never
            shrinks (owner, Nov 7). */}
        <div className={`flex items-center justify-between ${BAND_STRIP[bucket]} px-4 sm:px-5 py-2.5`}>
          <h2 className="text-sm sm:text-base font-black uppercase tracking-wider whitespace-nowrap shrink-0 text-white">
            {cfg.emoji} {BAND_LABEL[bucket]} <span className="text-white/75">({songs.length})</span>
          </h2>

        </div>

        <div className="p-3 sm:p-5">
        {songs.length === 0 ? (
          <div className="px-4 py-[17px] text-center text-xs font-bold text-slate-400 bg-slate-50 rounded-2xl">
            No songs in {cfg.label}.
          </div>
        ) : (
          <div className="space-y-1">
            {songs.map((song, idx) => {
              const isMouseDrag = dragState?.type === 'mouse' && dragState.bucket === bucket && dragState.songId === song.id;
              const isTouchDrag = dragState?.type === 'touch' && dragState.bucket === bucket && dragState.songId === song.id;

              return (
                // Row height ≈72px (py-4 over the two-line
                // content) — Mark, Dec 6, 2026: the old ~60px
                // rows were too narrow to grab and drag. No
                // height constant lives anywhere: the mouse
                // ghost measures the row's offsetHeight and
                // touch drag hit-tests the real elements, so
                // both follow this padding automatically. The
                // ≡ handle's hit area spans the full row: its
                // container stretches over the row padding
                // (-my-4) and the handle stretches to fill it.
                // HAIRLINE (Dec 8, 2026): every row but the
                // last carries a black/5 bottom border — its
                // 1px is absorbed by pb-[15px] against the
                // py-4, so the offsetHeight the ghost measures
                // and the box the hit-test sees are unchanged.
                <div
                  key={song.id}
                  data-song-card="true"
                  data-bucket={bucket}
                  data-index={idx}
                  draggable={canOrder}
                  onDragStart={canOrder ? (e) => handleDragStart(e, bucket, song) : undefined}
                  onDragOver={handleDragOver}
                  onDrop={canOrder ? (e) => { e.stopPropagation(); handleDrop(bucket, idx); } : undefined}
                  className={`rounded-xl py-4 px-2 flex items-center justify-between gap-2 transition-all duration-150 ${
                    isMouseDrag 
                      ? 'opacity-40 border-2 border-dashed border-slate-300 bg-slate-100 scale-[0.98]'
                      : isTouchDrag
                      ? 'bg-white scale-[1.02] shadow-[0_18px_36px_rgba(12,18,32,0.28)] ring-1 ring-black/5 z-30 relative text-[#0C1220]'
                      : idx === songs.length - 1
                      ? 'bg-transparent text-[#0C1220]'
                      : 'bg-transparent text-[#0C1220] border-b border-black/5 pb-[15px]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {canOrder && (
                      // GATE (Dec 9, 2026): canOrder, not the
                      // always-ranked pair alone — an opted-in
                      // lower bucket is ranked, so its rows
                      // carry their numbers; a lower bucket
                      // without the opt-in renders no cell at
                      // all, exactly as before.
                      // NUMBER TREATMENT (Dec 8, 2026): same
                      // fix as Final Review — the small text-sm
                      // rank read as detached from its song.
                      // Now a font-black text-2xl numeral,
                      // centered against the two-line block by
                      // the parent's items-center. Its 32px
                      // line box stays under the text column's
                      // height, so the ~72px row box and the
                      // ghost's measurements don't move.
                      // "#" FORM (Dec 9, 2026, later): Mark
                      // caught Refine running bare numbers
                      // while Final Review runs "#n" — his
                      // call: the # wins everywhere. The cell
                      // widens w-14 → w-16, exactly Final
                      // Review's cell (the verified fit for
                      // "#218"); the title column narrows by
                      // the same 8px and no row height moves.
                      // BOXED CHIP (Dec 10, 2026): the # form
                      // lasted a day — Mark picked the shared
                      // RankChip (SharedUI) from stills: bare
                      // slate-600 numeral in a bordered 36px
                      // square, centered in the same w-16
                      // cell. The chip carries data-rank-num
                      // itself, so the drag ghost's recolor
                      // (blue numeral, transparent ground)
                      // lands on the chip; its 36px height
                      // stays under the text column's, so the
                      // ~72px row box doesn't move.
                      <span className="flex w-16 shrink-0 items-center justify-center">
                        <RankChip rank={rankNumberById.get(song.id) ?? idx + 1} />
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      {/* Titles never truncate (owner, Nov 5) — same
                          rule F3 applied on Final Review: long titles
                          wrap to a second line instead of ellipsizing. */}
                      <h3
                        onClick={handleSongTitleClick}
                        className={`text-sm leading-tight min-w-0 cursor-pointer hover:text-[#0072CE] transition-colors text-[#0C1220] ${
                          isTouchDrag ? 'font-extrabold' : 'font-bold'
                        }`}
                        title="Tap to preview audio"
                      >
                        {song.title}
                      </h3>

                      <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                        {/* CIRCLED PREVIEW (Dec 8, 2026): the
                            small variant's 17px ringed circle
                            replaces the bare ▶ glyph this wrapper
                            used to crush the shared button into.
                            The slot stays w-5 h-5, so the 20px
                            meta line and the ~72px row box (and
                            the ghost's measurements) don't move;
                            the title-click proxy still finds the
                            button via [data-preview-btn] button. */}
                        <div
                          data-preview-btn="true"
                          className="shrink-0 flex items-center justify-center w-5 h-5"
                        >
                          <AudioPreviewButton id={song.id} title={song.title} album={song.album} small />
                        </div>
                        <span className="text-xs font-semibold text-slate-500">
                          {song.album}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto self-stretch -my-4">
                    <div className="flex items-center gap-1">
                      {/* PROMOTE / DEMOTE (Dec 8, 2026): ghost
                          buttons — the pastel bucket fills and
                          emojis clashed with the cover motif.
                          Just the arrow glyph in slate-500 at
                          the same h-8 target; the title still
                          names the destination bucket and the
                          tap still opens the confirm modal. */}
                      {transitions.above && (
                        <button
                          type="button"
                          onClick={() => promptMoveSong(song, transitions.above!)}
                          className="px-2 h-8 flex items-center justify-center text-slate-500 transition cursor-pointer active:scale-90"
                          title={`Promote to ${BUCKET_CONFIG[transitions.above].label}`}
                        >
                          <span className="text-[14px] leading-none -mt-0.5">↑</span>
                        </button>
                      )}
                      {transitions.below && (
                        <button
                          type="button"
                          onClick={() => promptMoveSong(song, transitions.below!)}
                          className="px-2 h-8 flex items-center justify-center text-slate-500 transition cursor-pointer active:scale-90"
                          title={`Demote to ${BUCKET_CONFIG[transitions.below].label}`}
                        >
                          <span className="text-[14px] leading-none -mt-0.5">↓</span>
                        </button>
                      )}
                    </div>

                    {canOrder && (
                      <span 
                        onTouchStart={(e) => handleTouchStart(e, bucket, song, idx)}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        className={`w-8 self-stretch flex items-center justify-center text-lg cursor-grab active:cursor-grabbing select-none touch-none transition-transform ${
                          isTouchDrag ? 'text-[#0C1220] scale-125' : 'text-[#0C1220]'
                        }`} 
                      >
                        ≡
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
      </div>

      </div>

      {/* STICKY BOTTOM NAVIGATION CONTROLS */}
      <div style={{ bottom: 'calc(74px + env(safe-area-inset-bottom))' }} className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-3">
        <button
          onClick={handleBack}
          className="bg-white hover:bg-slate-50 text-[#0C1220] font-black text-sm px-5 py-4 rounded-full shadow-[0_8px_20px_rgba(12,18,32,0.10)] transition active:scale-[0.98] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
        >
          <span>←</span>
          <span>Back</span>
        </button>

        <button
          onClick={handleNext}
          className="bg-[#FFC72C] hover:bg-[#FFD257] text-slate-950 font-black text-sm px-8 py-4 rounded-full shadow-[0_8px_20px_rgba(12,18,32,0.12)] transition active:scale-[0.98] cursor-pointer flex items-center gap-2.5 whitespace-nowrap"
        >
          {stageIdx === REFINEMENT_STAGES.length - 1 && <FlyingWIcon className="w-6 h-4 text-slate-950" />}
          <span>{currentStage.nextBtn}</span>
        </button>
      </div>

    </div>
  );
}