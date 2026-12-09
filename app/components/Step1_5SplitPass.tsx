'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Song,
  BucketType,
  ALBUM_NAME_TO_ID,
  ALBUMS_BY_ID,
  BSIDE_ORIGIN_ALBUM
} from '../data/constants';
import { AudioPreviewButton, SortingIncompleteNotice, CARD_GRAY, CoverHazeBackdrop } from './SharedUI';
import type { TriageValue } from '../context/WeezerContext';

// THE SPLIT PASS (owner, Nov 13, 2026) — a coarse-sort game for
// big buckets. Ranking 75 Mids by dragging fails on distance:
// a top Mid buried at the bottom is a 65-spot drag. The split
// fixes distance first: one song at a time, the fan drags the
// card into one of three thirds (Best / Middle / Low of the
// bucket) — or taps a third — and the bucket's order is
// rewritten band by band. One pass bounds every song's error
// to a third of the bucket; splitting a third bounds it again.
// What remains is short drags and neighbor matchups.
//
// Owner's interaction call: this is a DRAG, not the triage
// deck's taps — the game feel is the point, and it keeps the
// pass distinct from the initial sort. The drags are short
// (a few inches into a big target), and each third is also a
// button, so a tap does the same job for anyone whose thumb
// gives out.
//
// The thirds are NOT buckets: triage values never change here,
// only the order inside the bucket, so community stats (which
// read bucket points only) are untouched.
//
// Progress is device-local and resumable (the sweep-cursor
// lesson): placements persist per bucket + scope, validated
// against the song set they were made on; nothing applies to
// the real order until a pass completes a scope.

const SPLIT_STORE_KEY = 'weezer-split-progress';

type Band = 0 | 1 | 2;
type PlacedPair = [string, Band];

interface StoredPass {
  ids: string[];
  placed: PlacedPair[];
}

function readStoredPass(key: string): StoredPass | null {
  try {
    const raw = localStorage.getItem(SPLIT_STORE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredPass>;
    const rec = map[key];
    if (!rec || !Array.isArray(rec.ids) || !Array.isArray(rec.placed)) return null;
    return rec;
  } catch {
    return null;
  }
}

function storePass(key: string, rec: StoredPass | null) {
  try {
    const raw = localStorage.getItem(SPLIT_STORE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, StoredPass>) : {};
    if (rec) map[key] = rec;
    else delete map[key];
    localStorage.setItem(SPLIT_STORE_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable — resuming is best-effort */
  }
}

interface ActivePass {
  scopeKey: string;
  title: string;
  /** Drill path from the bucket root, e.g. ['Top third'] —
   *  rendered as a breadcrumb so a fan splitting a split
   *  always knows where they are (owner, Nov 13, 2026). */
  path: string[];
  base: Song[];
  start: number;
  end: number;
  queue: Song[];
  placed: PlacedPair[];
}

const BAND_NAMES = ['Best', 'Middle', 'Low'] as const;

/** The song's album cover from the canonical registry —
 *  a B-side wears its ORIGIN album's cover, exactly as
 *  the deck resolves it (StepInstantSort's coverFor). */
const coverFor = (song: Song): string | null => {
  const id = ALBUM_NAME_TO_ID[BSIDE_ORIGIN_ALBUM[song.id] ?? song.album];
  return id ? (ALBUMS_BY_ID[id]?.cover ?? null) : null;
};

/**
 * STABLE VIEWPORT HEIGHT — the takeover pins itself to a
 * measured pixel height (visualViewport), re-adopted only
 * when the WIDTH changes with the resize (rotation, a real
 * window resize). Height-only resizes are mobile chrome
 * showing/hiding and are ignored, so a swipe can never
 * resize the screen mid-gesture. Returns null until
 * measured, so the caller can fall back to its `100dvh`
 * class for the first paint. (The sweep's copy of this
 * hook lives in Step1_5Matchups.tsx.)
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

export default function Step1_5SplitPass({
  songs,
  bucket,
  plural,
  onApply,
  onExit,
  triageMap,
  onKeepSorting
}: {
  songs: Song[];
  bucket: BucketType;
  /** Plural bucket name for copy: "Mids", "Slaps", "Trash". */
  plural: string;
  /** Applies a completed pass's full bucket order. The
   *  takeover stays open (the done panel offers third-splits). */
  onApply: (sortedSongs: Song[]) => void;
  onExit: () => void;
  triageMap?: Record<string, TriageValue>;
  onKeepSorting?: () => void;
}) {
  const songsRef = useRef(songs);
  songsRef.current = songs;

  const [pass, setPass] = useState<ActivePass | null>(null);
  const [doneScope, setDoneScope] = useState<string | null>(null);

  // The takeover stands at a measured, pinned height and
  // the page behind it is scroll-locked for its whole life
  // (see the two hooks above) — a swipe can never resize
  // the screen or scroll what's under it.
  const stableHeight = useStableViewportHeight();
  useScrollLock();

  // PLACEMENT FLIGHT (Dec 2026 reskin): a placed card first
  // flies to its third (~210ms), then the placement commits
  // through commitPlace — whose body is the original place()
  // verbatim (band rebuild, scoped splice-back, persist,
  // apply). The flight is presentation only; input is inert
  // while it runs.
  const [exitFlight, setExitFlight] = useState<{ dx: number; dy: number } | null>(null);
  const flightTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (flightTimerRef.current !== null) {
        window.clearTimeout(flightTimerRef.current);
      }
    },
    []
  );

  const startPass = (
    scopeKey: string,
    title: string,
    path: string[],
    start: number,
    end: number,
    base: Song[]
  ) => {
    const slice = base.slice(start, end);
    const ids = slice.map((s) => s.id);
    const storeKey = `${bucket}|${scopeKey}`;
    let placed: PlacedPair[] = [];
    const stored = readStoredPass(storeKey);
    if (
      stored &&
      stored.ids.length === ids.length &&
      stored.ids.every((id, i) => id === ids[i])
    ) {
      const inSlice = new Set(ids);
      placed = stored.placed.filter(([id]) => inSlice.has(id));
    }
    const placedIds = new Set(placed.map(([id]) => id));
    setPass({
      scopeKey,
      title,
      path,
      base,
      start,
      end,
      queue: slice.filter((s) => !placedIds.has(s.id)),
      placed
    });
    setDoneScope(null);
  };

  // The first pass is always the whole bucket, started once on
  // mount. Later passes (the thirds) start from the done panel
  // against the freshest order, via songsRef.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const base = songsRef.current;
    startPass('whole', `Split the ${plural}`, [], 0, base.length, base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = (p: ActivePass, queue: Song[], placed: PlacedPair[]) => {
    storePass(`${bucket}|${p.scopeKey}`, {
      ids: p.base.slice(p.start, p.end).map((s) => s.id),
      placed
    });
  };

  const place = (band: Band) => {
    if (!pass || pass.queue.length === 0 || exitFlight) return;
    // Flight geometry: from the card's REST center (its
    // live rect includes any drag offset, so subtract the
    // offset back out) to the target zone's center. If the
    // refs aren't measurable, fall back to a short drop.
    let dx = 0;
    let dy = 160;
    const cardEl = cardRef.current;
    const zoneEl = zoneRefs.current[band];
    if (cardEl && zoneEl) {
      const cr = cardEl.getBoundingClientRect();
      const zr = zoneEl.getBoundingClientRect();
      const restCx = cr.left + cr.width / 2 - (drag?.dx ?? 0);
      const restCy = cr.top + cr.height / 2 - (drag?.dy ?? 0);
      dx = zr.left + zr.width / 2 - restCx;
      dy = zr.top + zr.height / 2 - restCy;
    }
    dragStart.current = null;
    setDrag(null);
    setHoverZone(null);
    setExitFlight({ dx, dy });
    flightTimerRef.current = window.setTimeout(() => {
      flightTimerRef.current = null;
      setExitFlight(null);
      commitPlace(band);
    }, 210);
  };

  const commitPlace = (band: Band) => {
    if (!pass || pass.queue.length === 0) return;
    const song = pass.queue[0];
    const placed: PlacedPair[] = [...pass.placed, [song.id, band]];
    const queue = pass.queue.slice(1);
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(20); } catch (e) { /* ignore */ }
    }
    if (queue.length > 0) {
      persist(pass, queue, placed);
      setPass({ ...pass, queue, placed });
      return;
    }
    // Pass complete: rebuild the order band by band (within a
    // band, songs keep the order they were presented in), splice
    // the scope back into the full bucket, and apply.
    const byId = new Map(pass.base.map((s) => [s.id, s]));
    const orderedSlice: Song[] = [];
    ([0, 1, 2] as Band[]).forEach((b) => {
      placed
        .filter(([, pb]) => pb === b)
        .forEach(([id]) => {
          const s = byId.get(id);
          if (s) orderedSlice.push(s);
        });
    });
    const next = [
      ...pass.base.slice(0, pass.start),
      ...orderedSlice,
      ...pass.base.slice(pass.end)
    ];
    storePass(`${bucket}|${pass.scopeKey}`, null);
    setPass(null);
    setDoneScope(pass.title);
    onApply(next);
  };

  const undo = () => {
    if (!pass || pass.placed.length === 0 || exitFlight) return;
    const placed = pass.placed.slice(0, -1);
    const [lastId] = pass.placed[pass.placed.length - 1];
    const song = pass.base.find((s) => s.id === lastId);
    if (!song) return;
    const queue = [song, ...pass.queue];
    persist(pass, queue, placed);
    setPass({ ...pass, queue, placed });
  };

  // --- Drag mechanics (pointer events; HTML5 drag is a no-show
  // on touch). The card follows the pointer; dropping it over a
  // third places the song there. A drop anywhere else springs
  // the card back and places nothing. ---
  const cardRef = useRef<HTMLDivElement>(null);
  const zoneRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  const [hoverZone, setHoverZone] = useState<Band | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const zoneAt = (x: number, y: number): Band | null => {
    for (let i = 0; i < 3; i++) {
      const el = zoneRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        return i as Band;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!pass || pass.queue.length === 0 || exitFlight) return;
    dragStart.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ dx: 0, dy: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setDrag({ dx, dy });
    setHoverZone(zoneAt(e.clientX, e.clientY));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone !== null) {
      // place() clears the drag state itself — it still
      // needs the drag offset for its flight geometry.
      place(zone);
      return;
    }
    dragStart.current = null;
    setDrag(null);
    setHoverZone(null);
  };

  const zoneBounds = pass
    ? [
        pass.start,
        pass.start + Math.ceil((pass.end - pass.start) / 3),
        pass.start + Math.ceil((2 * (pass.end - pass.start)) / 3),
        pass.end
      ]
    : [0, 0, 0, 0];

  const current = pass && pass.queue.length > 0 ? pass.queue[0] : null;
  const currentCover = current ? coverFor(current) : null;
  const placedCount = pass ? pass.placed.length : 0;
  const totalInPass = pass ? pass.end - pass.start : 0;
  const bandCounts: [number, number, number] = [0, 0, 0];
  if (pass) pass.placed.forEach(([, b]) => { bandCounts[b] += 1; });

  const n = songs.length;
  const third = Math.ceil(n / 3);
  const third2 = Math.ceil((2 * n) / 3);

  // COVER HAZE (Dec 8, 2026): the takeover stands on the
  // deck's album-cover motif — the song currently being
  // placed supplies the cover, so the backdrop follows the
  // pass as it advances (the done panel falls back to the
  // bucket's top song). The white song card, zone lanes and
  // pills are unchanged; only the field and the header text
  // sitting on it changed. (Was the pale dot-grid field,
  // Dec 2026 reskin.)
  const backdropSong = current ?? songs[0] ?? null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-40 flex h-[100dvh] flex-col overflow-hidden overscroll-none"
      style={{
        backgroundColor: CARD_GRAY,
        ...(stableHeight !== null ? { height: stableHeight } : {}),
      }}
    >
    <CoverHazeBackdrop cover={backdropSong ? coverFor(backdropSong) : null} />
    <div className="refine-stage-in relative mx-auto flex h-full w-full max-w-lg flex-col px-4 py-6">
      {triageMap && onKeepSorting && (
        <div className="shrink-0 mb-4">
          <SortingIncompleteNotice triageMap={triageMap} onKeepSorting={onKeepSorting} />
        </div>
      )}

      {pass && current ? (
        <>
          <div className="text-center mb-4 mt-2 shrink-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-white/60">
              {placedCount} of {totalInPass} placed
            </span>
            {pass.path.length > 0 && (
              <div className="text-[11px] font-black uppercase tracking-wider text-white/50 mt-1">
                {plural} › {pass.path.join(' › ')} · spots {pass.start + 1}–{pass.end}
              </div>
            )}
            <h2 className={`font-black text-[27px] text-white mt-1`}>
              {pass.title}
            </h2>
            <p className="text-sm font-bold text-white/80">
              Drag the song to its third — or just tap one.
            </p>
          </div>

          {/* THE SONG CARD — the drag handle. shrink-0 and the
              fixed column are the matchup discipline: this
              screen never scrolls. The wrapper is keyed by
              song and carries the rise entrance, so each new
              card slides in as the placed one flies off. */}
          <div key={current.id} className="refine-stage-in shrink-0 flex justify-center mb-4 px-1">
            <div
              ref={cardRef}
              role="button"
              aria-label={`Song: ${current.title}. Drag it to a third, or tap a third below.`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full max-w-sm bg-white rounded-2xl shadow-[0_14px_30px_rgba(12,18,32,0.08)] px-5 pt-4 pb-5 text-center cursor-grab active:cursor-grabbing touch-none select-none"
              style={{
                transform: exitFlight
                  ? `translate(${exitFlight.dx}px, ${exitFlight.dy}px) scale(0.94)`
                  : drag
                  ? `translate(${drag.dx}px, ${drag.dy}px) rotate(${Math.max(-6, Math.min(6, drag.dx * 0.04))}deg) scale(1.03)`
                  : undefined,
                opacity: exitFlight ? 0.85 : undefined,
                transition: exitFlight
                  ? 'transform 210ms ease-in, opacity 210ms ease-in'
                  : drag
                  ? 'none'
                  : 'transform 200ms ease',
                zIndex: drag || exitFlight ? 30 : undefined,
                position: 'relative'
              }}
            >
              {currentCover && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentCover}
                    alt=""
                    className="mx-auto mb-3 h-20 w-20 rounded-xl object-cover shadow-[0_8px_20px_rgba(12,18,32,0.18)]"
                  />
                </>
              )}
              <h3 className={`font-black text-2xl sm:text-3xl leading-tight text-[#0C1220] line-clamp-3 mb-2`}>
                {current.title}
              </h3>
              <p className="text-xs font-bold uppercase tracking-widest text-[#3D4A63] mb-4">
                {current.album}
              </p>
              <div className="flex justify-center" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                <AudioPreviewButton id={current.id} title={current.title} album={current.album} large />
              </div>
            </div>
          </div>

          {/* THE THREE THIRDS — drop targets and, equally,
              plain tap buttons. flex-1 so the column absorbs
              any viewport shortfall instead of scrolling. */}
          <div className="flex-1 flex flex-col gap-2.5 min-h-0">
            {([0, 1, 2] as Band[]).map((b) => (
              <button
                key={b}
                ref={(el) => { zoneRefs.current[b] = el; }}
                type="button"
                onClick={() => place(b)}
                className={`flex-1 rounded-2xl px-4 flex items-center justify-between transition-all cursor-pointer ${
                  hoverZone === b
                    ? 'bg-[#FFC72C] shadow-[0_14px_30px_rgba(12,18,32,0.08)] scale-[1.01]'
                    : 'bg-white shadow-[0_14px_30px_rgba(12,18,32,0.08)]'
                }`}
              >
                <span className={`font-black text-xl text-[#0C1220]`}>
                  {pass.path.length === 0
                    ? `${BAND_NAMES[b]} ${plural}`
                    : `${BAND_NAMES[b]} of the ${pass.path[pass.path.length - 1].toLowerCase()}`}
                </span>
                <span className="text-[11px] font-black uppercase tracking-wider text-[#3D4A63] whitespace-nowrap">
                  spots {zoneBounds[b] + 1}–{zoneBounds[b + 1]}
                  {bandCounts[b] > 0 ? ` · ${bandCounts[b]} in` : ''}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between mt-4 shrink-0 px-1">
            <button
              type="button"
              onClick={undo}
              className={`min-h-[44px] rounded-full bg-white px-4 text-sm font-black text-[#3D4A63] shadow-[0_2px_8px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer ${
                placedCount > 0 ? 'hover:text-[#0C1220]' : 'invisible'
              }`}
            >
              ↩ Undo
            </button>
            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] rounded-full bg-white px-4 text-sm font-black text-[#3D4A63] shadow-[0_2px_8px_rgba(12,18,32,0.08)] transition hover:text-[#0C1220] active:scale-[0.98] cursor-pointer"
            >
              {placedCount === 0 ? 'Skip for now' : 'Finish later'}
            </button>
          </div>
        </>
      ) : (
        <>
          {/* DONE PANEL — the pass applied; from here a third
              can be split again (the radix second pass), or
              the fan goes back to short drags. */}
          <div className="text-center mb-4 mt-2 shrink-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-white/60">
              Split complete
            </span>
            <h2 className={`font-black text-[27px] text-white mt-1`}>
              The {plural} are in rough order
            </h2>
            <p className="text-sm font-bold text-white/80">
              Drags are short now. Split a third to get even closer.
            </p>
          </div>

          <div className="flex-1 flex flex-col gap-2.5 min-h-0">
            {([
              { label: `Top third`, sub: `spots 1–${third}`, start: 0, end: third, key: `t0` },
              { label: `Middle third`, sub: `spots ${third + 1}–${third2}`, start: third, end: third2, key: `t${third}` },
              { label: `Bottom third`, sub: `spots ${third2 + 1}–${n}`, start: third2, end: n, key: `t${third2}` }
            ]).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() =>
                  startPass(t.key, `Split the ${t.label.toLowerCase()}`, [t.label], t.start, t.end, songsRef.current)
                }
                className="flex-1 rounded-2xl bg-white shadow-[0_14px_30px_rgba(12,18,32,0.08)] px-4 flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer"
              >
                <span className={`font-black text-xl text-[#0C1220]`}>
                  {t.label}
                </span>
                <span className="text-[11px] font-black uppercase tracking-wider text-[#3D4A63]">
                  {t.sub}
                </span>
              </button>
            ))}
          </div>

          <div className="text-center mt-4 shrink-0">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] rounded-full bg-white px-5 text-sm font-black text-[#0C1220] shadow-[0_2px_8px_rgba(12,18,32,0.08)] transition active:scale-[0.98] cursor-pointer"
            >
              Done — back to the list
            </button>
          </div>
        </>
      )}
    </div>
    </div>
  );
}
