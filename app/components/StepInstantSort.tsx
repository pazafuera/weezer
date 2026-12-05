'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  useWeezer,
  isRealBucket,
} from '../context/WeezerContext';
import type { TriageValue } from '../context/WeezerContext';
import {
  FULL_SONG_POOL,
  SINGLE_SONG_IDS,
} from '../data/constants';
import type { BucketType, Song } from '../data/constants';
import { reconcileMasterList } from '../../utils/rankingUtils';
import { loadSortPath, saveSortPath } from '../lib/sortPath';

/**
 * Instant Sort — the full-screen front door for fresh sorters.
 * The visitor lands directly in the deck: no splash pitch, no
 * orientation, no path picker. The deck IS the sort — verdicts
 * write through setSongBucket exactly as a triage answer does,
 * and face-off wins reorder the master list through the same
 * commitEdit funnel (syncRankingsToDatabase).
 *
 * The step renders as a fixed full-viewport overlay (z-40:
 * over the shell's header and footer, under its z-50 drawer
 * and claim prompts) whose surfaces fill the screen edge to
 * edge — the album color on song and face-off cards, white
 * on the payoff — with safe-area insets only where content
 * meets the notch or home indicator; a quiet ✕ in the deck
 * header exits to the dashboard.
 *
 * Scope opens at the Blue Album + Pinkerton (20 songs, dealt
 * alternating albums in track order). Face-offs interrupt
 * after every 5 verdicts; two closing face-offs settle the
 * top when the 20 are dealt, then the payoff offers the full
 * catalog ("Sort more songs") or the trivia game. Copy is labels,
 * titles, and results only — nothing narrates the mechanics.
 */

const BLUE_ALBUM = 'The Blue Album';
const PINKERTON = 'Pinkerton';
const ALBUM_BAND: Record<string, string> = {
  [BLUE_ALBUM]: '#039AD1',
  [PINKERTON]: '#3B2E4A',
};
const bandFor = (song: Song): string =>
  ALBUM_BAND[song.album] ?? '#0072CE';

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

const VERDICTS: { bucket: TriageValue; label: string; emoji: string }[] = [
  { bucket: 'banger', label: 'Banger', emoji: '🤘' },
  { bucket: 'slaps', label: 'Slaps', emoji: '👌' },
  { bucket: 'mid', label: 'Mid', emoji: '🫤' },
  { bucket: 'skip', label: 'Skip', emoji: '⏭️' },
  { bucket: 'trash', label: 'Trash', emoji: '🗑️' },
  { bucket: 'unknown', label: "Don't Know It", emoji: '🤷' },
];

type Card =
  | { kind: 'song'; song: Song }
  | { kind: 'faceoff'; a: Song; b: Song; closing: boolean }
  | { kind: 'payoff' };

const pairKey = (a: string, b: string): string =>
  a < b ? `${a}|${b}` : `${b}|${a}`;

export default function StepInstantSort({
  onFinishAll,
}: {
  /** The page's existing triage-finish path (the rank-depth
   *  question, then Refine) — reused untouched at 218. */
  onFinishAll: () => void;
}) {
  const {
    triageMap,
    masterList,
    setSongBucket,
    syncRankingsToDatabase,
    navigateTo,
  } = useWeezer();

  const [scope, setScope] = useState<'duo' | 'all'>(() =>
    DUO_DECK.every((s) => triageMap[s.id] !== undefined) &&
    loadSortPath()?.kind === 'all'
      ? 'all'
      : 'duo'
  );
  const [card, setCard] = useState<Card>(() => {
    const duoDone = DUO_DECK.every((s) => triageMap[s.id] !== undefined);
    if (!duoDone) {
      const next = DUO_DECK.find((s) => triageMap[s.id] === undefined);
      return { kind: 'song', song: next ?? DUO_DECK[0] };
    }
    if (loadSortPath()?.kind === 'all') {
      const next = FULL_ORDER.find((s) => triageMap[s.id] === undefined);
      if (next) return { kind: 'song', song: next };
    }
    return { kind: 'payoff' };
  });

  const settledPairsRef = useRef<Set<string>>(new Set());
  const verdictsSinceFaceoffRef = useRef(0);
  const closingServedRef = useRef(0);
  const lockRef = useRef(false);

  // The opening scope is the Blue + Pinkerton path — the same
  // stored choice the campaign landing produces in triage, so
  // the path mirrors, scoped-completion analytics, and any
  // later triage visit all see the state they already know.
  // An arrival intent stash is consumed here so it can never
  // ambush a later visit.
  useEffect(() => {
    try {
      window.sessionStorage.removeItem('weezer-path-intent');
    } catch {
      /* storage unavailable — nothing to consume */
    }
    if (loadSortPath() === null) {
      saveSortPath({
        kind: 'albums',
        albums: [BLUE_ALBUM, PINKERTON],
      });
    }
    // Seed the face-off cadence from the songs already dealt,
    // so leaving and returning resumes the rhythm.
    const deck = scope === 'all' ? FULL_ORDER : DUO_DECK;
    const dealt = deck.filter(
      (s) => triageMap[s.id] !== undefined
    ).length;
    verdictsSinceFaceoffRef.current = dealt % 5;
    // Mount-only: the boot has settled before this step renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scopeSongs = scope === 'duo' ? DUO_DECK : FULL_ORDER;
  const scopeIds = scope === 'duo' ? DUO_IDS : null;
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

  const lock = (): boolean => {
    if (lockRef.current) return true;
    lockRef.current = true;
    window.setTimeout(() => {
      lockRef.current = false;
    }, 300);
    return false;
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
    // Nothing left undealt in scope.
    if (scope === 'duo') {
      setCard({ kind: 'payoff' });
    } else {
      // Deferred a tick so the page's finish handler reads
      // the state this last verdict committed.
      window.setTimeout(() => onFinishAll(), 0);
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
    if (lock()) return;
    setSongBucket(song.id, bucket);
    // The state this verdict produces, computed locally —
    // setSongBucket reconciles the same inputs the same way,
    // so the next card is chosen off the post-verdict truth.
    const nextMap = { ...triageMap, [song.id]: bucket };
    const nextMaster = reconcileMasterList(masterList, nextMap);
    const dealt = scopeSongs.filter(
      (s) => nextMap[s.id] !== undefined
    ).length;

    if (scope === 'duo' && dealt >= DUO_DECK.length) {
      closingServedRef.current = 0;
      serveClosingOrPayoff(nextMaster, nextMap);
      return;
    }
    if (scope === 'all' && dealt >= FULL_ORDER.length) {
      window.setTimeout(() => onFinishAll(), 0);
      return;
    }
    verdictsSinceFaceoffRef.current += 1;
    if (verdictsSinceFaceoffRef.current >= 5) {
      const pair = pickPair(nextMaster, nextMap);
      if (pair) {
        verdictsSinceFaceoffRef.current = 0;
        setCard({
          kind: 'faceoff',
          a: pair.a,
          b: pair.b,
          closing: false,
        });
        return;
      }
    }
    serveNextSong(nextMap, scopeSongs);
  };

  const handleFaceoffWin = (winner: Song, loser: Song) => {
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
    if (card.kind === 'faceoff' && card.closing) {
      closingServedRef.current += 1;
      serveClosingOrPayoff(reordered, triageMap);
      return;
    }
    serveNextSong(triageMap, scopeSongs);
  };

  const handleKeepGoing = () => {
    // The Thread's keep-sorting widening, verbatim: the path
    // opens to the full catalog and the deck deals what is
    // left, in the triage sections order.
    saveSortPath({ kind: 'all' });
    setScope('all');
    verdictsSinceFaceoffRef.current = 0;
    const next = FULL_ORDER.find((s) => triageMap[s.id] === undefined);
    if (next) {
      setCard({ kind: 'song', song: next });
    } else {
      window.setTimeout(() => onFinishAll(), 0);
    }
  };

  const topSoFar = rankedInScope(masterList, triageMap).slice(0, 3);
  const total = scopeSongs.length;
  const position =
    card.kind === 'song' ? Math.min(dealtCount + 1, total) : dealtCount;

  // Mid-deck exit: every verdict is already committed, so
  // leaving is just navigation — the dashboard is where the
  // splash and the game send people too.
  const handleExit = () => navigateTo('dashboard');

  // The deck header — counter, progress, top-so-far — sits
  // on the album color: white text, a translucent track,
  // and the strip rides in one white card. Face-off cards get
  // the slim header only (no strip): it stands in flow above
  // the two panels on the top song's color, so the panels
  // split the remaining height into two equal halves and
  // each title centers in its own half.
  const renderHeader = (withStrip: boolean) => (
    <div
      className="px-4 pb-3 sm:px-6"
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="shrink-0 text-base font-black text-white">
          Song {position} of {total}
        </span>
        <button
          type="button"
          onClick={handleExit}
          aria-label="Close"
          className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/70 text-sm font-black text-slate-500 transition-all hover:text-[#0C1220] active:scale-[0.95]"
        >
          ✕
        </button>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/30">
        <div
          className="h-full rounded-full bg-[#FFC72C] transition-all duration-300"
          style={{
            width: `${Math.round((dealtCount / total) * 100)}%`,
          }}
        />
      </div>
      {withStrip && topSoFar.length > 0 && (
        <div className="mt-2.5 rounded-[28px] bg-white px-4 py-3 shadow-[0_14px_30px_rgba(12,18,32,0.08)]">
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-400">
            Your top so far
          </span>
          <div className="mt-1">
            {topSoFar.map((song, i) => (
              <div
                key={song.id}
                className={`flex items-center gap-2.5 py-1.5 ${
                  i > 0 ? 'border-t border-slate-200/70' : ''
                }`}
              >
                {i === 0 ? (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFC72C] text-xs font-black text-[#0C1220]">
                    1
                  </span>
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center text-sm font-black text-[#0072CE]">
                    {i + 1}
                  </span>
                )}
                <span className="text-sm font-bold leading-snug text-[#0C1220]">
                  {song.title}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex h-[100dvh] flex-col bg-white">
        {card.kind === 'song' && (
          <div
            className="flex min-h-0 flex-1 flex-col"
            style={{ backgroundColor: bandFor(card.song) }}
          >
            <div className="shrink-0">{renderHeader(true)}</div>
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-8 text-center">
              <span className="text-xs font-black uppercase tracking-[0.18em] text-white/70">
                {card.song.album} · {card.song.year}
              </span>
              <h2 className="mt-3 text-4xl font-black leading-[1.05] text-white sm:text-6xl">
                {card.song.title}
              </h2>
            </div>
            <div className="shrink-0 rounded-t-[28px] bg-white shadow-[0_-8px_28px_rgba(12,18,32,0.12)]">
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
                    className="cursor-pointer rounded-2xl bg-[#F1F5F9] px-2 py-4 text-sm font-black text-[#0C1220] transition-all hover:bg-[#E2E8F0] active:scale-[0.98]"
                  >
                    <span className="mr-1.5" aria-hidden="true">
                      {v.emoji}
                    </span>
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {card.kind === 'faceoff' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              className="shrink-0"
              style={{ backgroundColor: bandFor(card.a) }}
            >
              {renderHeader(false)}
            </div>
            <div className="relative flex min-h-0 flex-1 flex-col">
              {[card.a, card.b].map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() =>
                    handleFaceoffWin(
                      song,
                      song.id === card.a.id ? card.b : card.a
                    )
                  }
                  className="flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center px-6 text-center transition-all active:scale-[0.99]"
                  style={{ backgroundColor: bandFor(song) }}
                >
                  <span className="text-xs font-black uppercase tracking-[0.18em] text-white/70">
                    {song.album} · {song.year}
                  </span>
                  <span className="mt-2 text-3xl font-black leading-tight text-white sm:text-5xl">
                    {song.title}
                  </span>
                </button>
              ))}
              <span className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFC72C] text-sm font-black text-[#0C1220] shadow-[0_8px_20px_rgba(12,18,32,0.25)]">
                VS
              </span>
            </div>
          </div>
        )}

        {card.kind === 'payoff' && (
          <Payoff
            order={rankedInScope(masterList, triageMap)}
            onKeepGoing={handleKeepGoing}
            onShack={() => navigateTo('lore')}
          />
        )}
    </div>
  );
}

function Payoff({
  order,
  onKeepGoing,
  onShack,
}: {
  order: Song[];
  onKeepGoing: () => void;
  onShack: () => void;
}) {
  const top = order[0];
  // The hero already shows #1, so the list under it starts
  // at rank 2 and runs through rank 5.
  const runnersUp = order.slice(1, 5);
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

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white px-5 sm:px-6"
      style={{
        paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="shrink-0">
        <div className="h-1 w-10 rounded-full bg-[#FFC72C]" />
        <h1 className="mt-3 text-4xl font-black leading-tight text-[#0C1220]">
          Sweet! You&apos;ve ranked <span className="text-[#0072CE]">20</span> songs!
        </h1>
      </div>

      {top && (
        <div
          className="mt-5 shrink-0 rounded-[20px] px-5 py-5 text-center"
          style={{ backgroundColor: bandFor(top) }}
        >
          <span className="text-xs font-black uppercase tracking-[0.18em] text-white/70">
            Your #1
          </span>
          <h2 className="mt-1.5 text-3xl font-black leading-tight text-white sm:text-4xl">
            {top.title}
          </h2>
          <p className="mt-1 text-sm font-bold text-white/80">
            {top.album} · {top.year}
          </p>
        </div>
      )}

      {runnersUp.length > 0 && (
        <ol className="mt-5 shrink-0 space-y-1.5">
          {runnersUp.map((song, i) => (
            <li
              key={song.id}
              className="flex items-start gap-3 rounded-xl bg-[#F8FAFC] px-3.5 py-2.5"
            >
              <span className="w-6 shrink-0 text-sm font-black leading-5 text-[#0072CE]">
                {i + 2}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-[#0C1220]">
                  {song.title}
                </span>
                <span className="block text-xs font-bold text-slate-500">
                  {song.album}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {topTen.length > 0 && (
        <div className="mt-5 shrink-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-black text-[#039AD1]">
              Blue {bluePct}%
            </span>
            <span className="text-sm font-black text-[#3B2E4A]">
              {pinkPct}% Pinkerton
            </span>
          </div>
          <div className="mt-1.5 flex h-3.5 overflow-hidden rounded-full">
            <div
              className="h-full bg-[#039AD1] transition-all duration-300"
              style={{
                width: `${(blueInTopTen / topTen.length) * 100}%`,
              }}
            />
            <div
              className="h-full bg-[#3B2E4A] transition-all duration-300"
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

      {order.length > 5 && (
        <details className="mt-3 shrink-0">
          <summary className="cursor-pointer text-sm font-black text-[#0072CE]">
            Full list
          </summary>
          <ol className="mt-2 space-y-1">
            {order.map((song, i) => (
              <li
                key={song.id}
                className="flex items-start gap-3 px-1 py-1"
              >
                <span className="w-6 shrink-0 text-xs font-black leading-5 text-slate-400">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[#0C1220]">
                    {song.title}
                  </span>
                  <span className="block text-xs font-semibold text-slate-500">
                    {song.album}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className="mt-auto shrink-0 space-y-2.5 pt-6">
        <button
          type="button"
          onClick={onKeepGoing}
          className="w-full cursor-pointer rounded-full bg-[#0072CE] px-6 py-4 text-lg font-black text-white shadow-[0_14px_30px_rgba(0,114,206,0.35)] transition-all hover:bg-[#0A7AD6] active:scale-[0.98]"
        >
          Sort more songs
        </button>
        <div className="pt-1 text-center">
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
      </div>
    </div>
  );
}
