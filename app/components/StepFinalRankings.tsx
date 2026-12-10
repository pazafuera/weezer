'use client';

/**
 * StepFinalRankings — the read-only final rankings page
 * (owner, Nov 9, 2026; rebuilt the same night in the fan
 * profile page's aesthetic at the owner's direction).
 *
 * Links to a fan's final rankings used to land on Final
 * Review — the editing surface, drag handles and all. This
 * page is the opposite: a showcase, no sorting, no dragging,
 * with the two prompts that belong at the end of the
 * project — show off your list, and unravel your Sweater
 * Thread. Editing still lives in Final Review ('master');
 * a quiet link at the bottom opens it.
 *
 * Sections borrow the public profile page's (`/u/[username]`)
 * panel language and its bucket-breakdown derivation
 * (app/lib/profileStats). Above the full list — expandable
 * bucket groups — sits a simple horizontal scroller of the
 * fan's top albums, in the same shrinkage-adjusted order
 * the tier cards use. Rank numbers: Bangers and Slaps
 * always carry them; a lower bucket carries them too once
 * the fan has opted into ranking it (owner, Nov 14, 2026 —
 * supersedes the Nov 10 top-two-only rule on this page).
 * Songs marked "Don't Know It" were never ranked and sit
 * in their own tail group.
 */

import React, { useMemo, useState } from 'react';
import {
  ALBUMS_BY_ID,
  ALBUM_NAME_TO_ID,
  BUCKET_CONFIG,
  FULL_SONG_POOL,
  type BucketType,
  type Song,
} from '../data/constants';
import {
  getProgressState,
  useWeezer,
  type AppStep,
  type TriageValue,
} from '../context/WeezerContext';
import {
  AlbumArtwork,
  AudioPreviewButton,
  CARD_GRAY,
  CoverHazeBackdrop,
  RankChip,
  coverFor,
} from './SharedUI';
import { handFont } from './shareables/fonts';
import {
  PROFILE_BUCKET_COLORS,
  PROFILE_BUCKET_ORDER,
  bucketCounts,
  listGroups,
} from '../lib/profileStats';

/** Bucket points for the album order — the same map the
 *  shareables tier data uses (StepShareables). */
const BUCKET_POINTS: Record<string, number> = {
  banger: 5,
  slaps: 4,
  mid: 3,
  skip: 2,
  trash: 1,
};

interface StepFinalRankingsProps {
  masterList: Song[];
  triageMap: Record<string, TriageValue>;
  setStep: (step: AppStep) => void;
}

const PANEL =
  'rounded-2xl bg-white shadow-[0_14px_30px_rgba(12,18,32,0.08)]';
const EYEBROW =
  'block text-[10px] font-black uppercase tracking-[2.2px] text-[#0072CE]';
/** The same eyebrow, for sections that sit directly on the
 *  cover haze instead of on a white card. */
const EYEBROW_ON_HAZE =
  'block text-[10px] font-black uppercase tracking-[2.2px] text-white/60';

// The groups that carry rank numbers are derived in the
// component now: the always-ranked two plus any lower
// bucket the fan opted into ranking (owner, Nov 14, 2026).

/** Downstream ranking (owner, Nov 12, 2026): the lower
 *  buckets a fan can opt into ranking, their Refine stage
 *  index, and the plural names the prompt below speaks. */
const LOWER_BUCKETS: readonly BucketType[] = ['mid', 'skip', 'trash'];
const LOWER_STAGE_IDX: Record<string, number> = { mid: 2, skip: 3, trash: 4 };
const LOWER_PLURAL: Record<string, string> = {
  mid: 'Mids',
  skip: 'Skips',
  trash: 'Trash',
};

export default function StepFinalRankings({
  masterList,
  triageMap,
  setStep,
}: StepFinalRankingsProps) {
  const [groupOverrides, setGroupOverrides] = useState<
    Record<string, boolean>
  >({});
  const {
    userProfile,
    lowerRankOptIns,
    setRefineStageIdx,
    setAutoStartMatchups,
    setLowerRankOptIn,
    setRefineOpenTools,
  } = useWeezer();
  const rankedGroups: ReadonlySet<string> = new Set([
    'banger',
    'slaps',
    ...lowerRankOptIns,
  ]);
  const username = userProfile?.username?.trim();

  // One-touch share of the fan's public profile link: the
  // native share sheet where offered, else copy + confirm.
  const [linkCopied, setLinkCopied] = useState(false);
  const handleShareProfileLink = async () => {
    if (!username) return;
    const url = `https://rankingweezer.com/u/${username}`;
    if (navigator.share) {
      try {
        await navigator.share({ url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      /* clipboard unavailable — nothing more to do */
    }
  };

  const data = useMemo(() => {
    const progress = getProgressState(triageMap, masterList);
    const complete = masterList.length >= FULL_SONG_POOL.length;
    const triage = triageMap as Record<string, BucketType>;
    // Album order — StepShareables' exact computation:
    // bucket-points means per album, shrunk toward the
    // fan's own overall mean (K=5), best first.
    const albumScores: Record<
      string,
      { id: string; name: string; total: number; count: number }
    > = {};
    let totalScore = 0;
    let totalCount = 0;
    FULL_SONG_POOL.forEach((song) => {
      const bucket = triageMap[song.id];
      if (!bucket) return;
      const score = BUCKET_POINTS[bucket];
      if (score === undefined) return;
      totalScore += score;
      totalCount += 1;
      const resolvedId =
        song.albumId || ALBUM_NAME_TO_ID[song.album] || 'unknown';
      if (!albumScores[resolvedId]) {
        albumScores[resolvedId] = {
          id: resolvedId,
          name: ALBUMS_BY_ID[resolvedId]?.name || song.album,
          total: 0,
          count: 0,
        };
      }
      albumScores[resolvedId].total += score;
      albumScores[resolvedId].count += 1;
    });
    const priorMean = totalCount > 0 ? totalScore / totalCount : 3;
    const SHRINKAGE_K = 5;
    const albums = Object.values(albumScores)
      .map((entry) => {
        const rawMean = entry.total / entry.count;
        const adjusted =
          (entry.count / (entry.count + SHRINKAGE_K)) * rawMean +
          (SHRINKAGE_K / (entry.count + SHRINKAGE_K)) * priorMean;
        return { id: entry.id, name: entry.name, adjusted };
      })
      .sort((x, y) => y.adjusted - x.adjusted);
    return {
      progress,
      complete,
      albums,
      counts: bucketCounts(masterList, triage),
      bucketed: masterList.length,
      groups: listGroups(masterList, triage),
      unknowns: FULL_SONG_POOL.filter((s) => triageMap[s.id] === 'unknown'),
    };
  }, [masterList, triageMap]);

  const { progress, complete, albums, counts, bucketed, groups, unknowns } =
    data;
  // Lower buckets with songs in them that this fan has not
  // opted into ranking — the prompt below offers the first
  // one's Refine stage.
  const unrankedLowers = LOWER_BUCKETS.filter(
    (b) => counts[b] > 0 && !lowerRankOptIns.includes(b),
  );
  const lowerNames = unrankedLowers.map((b) => LOWER_PLURAL[b]);
  const lowerPhrase =
    lowerNames.length > 1
      ? `${lowerNames.slice(0, -1).join(', ')} and ${lowerNames[lowerNames.length - 1]}`
      : lowerNames[0];
  const pct =
    FULL_SONG_POOL.length > 0
      ? Math.round((bucketed / FULL_SONG_POOL.length) * 100)
      : 0;

  // COVER HAZE: the page stands on the ranking family's
  // cover motif — the fan's #1 song (the master list's
  // first song) supplies the cover, hazed over the
  // CARD_GRAY base (SharedUI's CoverHazeBackdrop), exactly
  // as Final Review and Refine do. No rankings yet means
  // no top song: the backdrop renders its scrim alone.
  const topSong = masterList[0] ?? null;

  return (
    <div
      className="relative -mx-4 -my-4 px-4 pt-4 pb-24 sm:-mx-6 sm:-my-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-my-8 lg:px-8 lg:pt-8"
      style={{ backgroundColor: CARD_GRAY }}
    >
    <CoverHazeBackdrop cover={topSong ? coverFor(topSong) : null} />
    <div className="relative mx-auto w-full max-w-3xl space-y-5">
      {/* Header — the owner's headline, centered on the haze. */}
      <section className="px-4 pt-2 text-center text-white">
        <div className="relative text-center">
          {username ? (
            <div className="mb-2 text-[26px] font-black tracking-[0.5px] text-[#FFC72C]">
              @{username}
            </div>
          ) : null}
          <h1 className="text-[34px] font-black leading-[1.05] text-white [text-wrap:balance] sm:text-[42px]">
            {complete ? 'All Your Favorite Songs' : 'Not done yet.'}
          </h1>
          {complete ? (
            <p className="mt-2.5 text-sm font-bold text-white/80">
              Here&rsquo;s how you ranked all the songs.
            </p>
          ) : (
            <div className="mx-auto mt-4 max-w-md">
              <div className="h-2.5 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#FFC72C]"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-2 text-xs font-black uppercase tracking-[0.14em] text-white/80">
                {bucketed} ranked so far
              </p>
            </div>
          )}

          {bucketed > 0 &&
            (complete ? (
              <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep('shareables')}
                  className="rounded-full bg-[#FFC72C] px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:brightness-105 active:scale-[0.98]"
                >
                  Show off your list
                </button>
                <button
                  type="button"
                  onClick={() => setStep('wrapped')}
                  className="rounded-full bg-white px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:bg-slate-100 active:scale-[0.98]"
                >
                  Unravel Your Sweater Thread
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStep('triage')}
                  className="rounded-full bg-[#FFC72C] px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:brightness-105 active:scale-[0.98]"
                >
                  Keep sorting
                </button>
                {progress.isWrappedUnlocked && (
                  <button
                    type="button"
                    onClick={() => setStep('wrapped')}
                    className="rounded-full bg-white px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:bg-slate-100 active:scale-[0.98]"
                  >
                    Unravel Your Sweater Thread
                  </button>
                )}
              </div>
            ))}

          {username && bucketed > 0 && (
            <button
              type="button"
              onClick={handleShareProfileLink}
              className="mt-4 text-[13px] font-black text-white underline decoration-[#FFC72C] decoration-2 underline-offset-4 transition hover:text-[#FFC72C]"
            >
              {linkCopied ? '✓ Link copied!' : 'Share your profile link'}
            </button>
          )}
        </div>
      </section>

      {bucketed === 0 ? (
        <section className={`${PANEL} px-8 py-[34px] text-center`}>
          <h2
            className={`font-black text-2xl text-[#0C1220]`}
          >
            Nothing ranked yet
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm font-semibold text-[#3D4A63]">
            Sort some songs and your list builds itself here.
          </p>
          <button
            type="button"
            onClick={() => setStep('triage')}
            className="mt-5 rounded-full bg-[#FFC72C] px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:brightness-105 active:scale-[0.98]"
          >
            Start sorting
          </button>
        </section>
      ) : (
        <>
          {/* Bucket breakdown — the profile page's panel. */}
          <section className={`${PANEL} px-5 py-[22px] sm:px-6 sm:py-[26px]`}>
            <div className="mb-[14px]">
              <span className={EYEBROW}>The Breakdown</span>
              <h3
                className={`font-black mt-[2px] text-2xl tracking-[0.4px] text-[#0C1220]`}
              >
                How They Shake Out
              </h3>
            </div>
            <div className="flex h-[26px] overflow-hidden rounded-lg border border-black/5">
              {PROFILE_BUCKET_ORDER.map((b) =>
                counts[b] > 0 ? (
                  <div
                    key={b}
                    style={{
                      width: `${(counts[b] / bucketed) * 100}%`,
                      minWidth: 4,
                      backgroundColor: PROFILE_BUCKET_COLORS[b],
                    }}
                  />
                ) : null,
              )}
            </div>
            <div className="mt-3 flex flex-col gap-[6px]">
              {PROFILE_BUCKET_ORDER.map((b) =>
                counts[b] > 0 ? (
                  <div
                    key={b}
                    className="flex items-center gap-2 text-[13px] font-extrabold text-[#0C1220]"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-[4px] border border-black/10"
                      style={{ backgroundColor: PROFILE_BUCKET_COLORS[b] }}
                    />
                    {BUCKET_CONFIG[b].label}
                    <span
                      className={`font-black ml-auto text-[15px]`}
                    >
                      {counts[b]}
                    </span>
                  </div>
                ) : null,
              )}
            </div>
            {complete && counts.skip === 1 && (
              <p
                className={`${handFont.className} mt-[10px] text-xl font-bold leading-tight text-[#3D4A63]`}
              >
                One single Skip in the whole catalog.
              </p>
            )}
          </section>

          {/* Downstream ranking prompt (owner, Nov 12, 2026):
              the list page is where a fan looks at their
              lower buckets, so it carries the same offer
              the Refine stages make — quietly, once, and
              only for buckets not yet opted into. */}
          {complete && unrankedLowers.length > 0 && (
            <section className={`${PANEL} px-5 py-[22px] sm:px-6 sm:py-[26px]`}>
              <h3 className={`font-black text-xl text-[#0C1220]`}>
                You&rsquo;re ranking like a legit fan!
              </h3>
              <p className="mt-1.5 text-sm font-semibold leading-snug text-[#3D4A63]">
                Your {lowerPhrase} are still just sorted. Do you want to keep ranking?
              </p>
              <button
                type="button"
                onClick={() => {
                  // Order matters (owner bug report, Nov 12,
                  // 2026): navigateTo resets the Refine stage
                  // to 0 on every fresh entry, so the stage is
                  // set AFTER the navigation — the same
                  // after-navigateTo pattern the Sweater
                  // Thread's edit-intent uses for the matchup
                  // flag in page.tsx. Setting it first landed
                  // everyone on Rank Your Bangers.
                  setStep('rank_buckets');
                  setRefineStageIdx(LOWER_STAGE_IDX[unrankedLowers[0]]);
                  setAutoStartMatchups(false);
                  // The button promises ranking, so the stage's
                  // Rank toggle is flipped on for the landing.
                  setLowerRankOptIn(unrankedLowers[0], true);
                  // …and the stage's tools module lands open
                  // on its tool step (micro-program, Nov 14,
                  // 2026): the tap was the mode choice, so
                  // step 1 would be asking twice.
                  setRefineOpenTools(true);
                }}
                className="mt-3.5 rounded-full bg-[#FFC72C] px-6 py-[15px] text-sm font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition hover:brightness-105 active:scale-[0.98]"
              >
                Rank my {LOWER_PLURAL[unrankedLowers[0]]}
              </button>
            </section>
          )}

          {/* Top albums — a simple horizontal scroller in
              the fan's album order, above the song listings. */}
          {albums.length > 0 && (
            <section>
              <span className={EYEBROW_ON_HAZE}>Top Albums</span>
              <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-2.5 pb-1 pt-2">
                {albums.map((album, i) => (
                  <div
                    key={album.id}
                    className="w-[104px] shrink-0 snap-start"
                  >
                    <div className="relative">
                      <AlbumArtwork
                        albumId={album.id}
                        className="h-[104px] w-[104px] rounded-[12px] object-cover shadow-[0_14px_30px_rgba(12,18,32,0.08)]"
                      />
                      <span className="absolute -left-1.5 -top-1.5 flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-white bg-[#FFC72C] px-1 text-[13px] font-black text-[#0C1220] shadow-sm">
                        {i + 1}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs font-extrabold leading-tight text-white">
                      {album.name}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* The full list — the profile page's expandable
              groups, with rank numbers wherever songs were
              actually ranked (Bangers, Slaps, and any lower
              bucket the fan opted into ranking). */}
          {groups.length > 0 && (
            <section className={`${PANEL} px-5 py-[22px] sm:px-6 sm:py-[26px]`}>
              {groups.map((group, gi) => {
                const isOpen = groupOverrides[group.key] ?? gi < 2;
                const ranked = rankedGroups.has(group.key);
                const firstRank = group.songs[0].rank;
                const lastRank = group.songs[group.songs.length - 1].rank;
                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() =>
                        setGroupOverrides((prev) => ({
                          ...prev,
                          [group.key]: !isOpen,
                        }))
                      }
                      className={`${gi === 0 ? '' : 'mt-2 border-t border-black/5 '}flex w-full cursor-pointer items-baseline gap-2 px-1 py-3 text-left`}
                      aria-expanded={isOpen}
                    >
                      <span className="text-[16.5px] font-black tracking-[0.4px] text-[#0C1220]">
                        {group.key === 'banger' ? 'BANGERS' : group.label}
                      </span>
                      <span className="text-[24px] font-black leading-[0.6] text-slate-500">
                        {isOpen ? '▾' : '▸'}
                      </span>
                      <span className="ml-auto text-[10.5px] font-black tracking-[1px] text-[#3D4A63]">
                        {ranked
                          ? `#${firstRank}–${lastRank} · ${group.songs.length} SONGS`
                          : `${group.songs.length} SONGS`}
                      </span>
                    </button>
                    {isOpen && (
                      <div>
                        {group.songs.map(({ song, rank }, si) => (
                          <div
                            key={song.id}
                            className={`flex items-center gap-2.5 rounded-2xl px-2.5 py-[6px] ${
                              si === group.songs.length - 1
                                ? ''
                                : 'border-b border-black/5 pb-[5px]'
                            }`}
                          >
                            {/* The ranking family's row idiom
                                (Final Review / Refine): the rank
                                inside a w-16 cell; an unranked
                                bucket's rows carry the "-"
                                placeholder in the same cell so
                                the title column never shifts.
                                BOXED CHIP (Dec 10, 2026): the
                                big blue "#n" is now the shared
                                RankChip (SharedUI) — bare
                                slate-600 numeral in a bordered
                                36px square. The "-" stays a
                                plain glyph, no chip. */}
                            <span className="flex w-16 shrink-0 items-center justify-center">
                              {ranked ? (
                                <RankChip rank={rank} />
                              ) : (
                                <span className="text-2xl font-black leading-none text-slate-400">
                                  -
                                </span>
                              )}
                            </span>
                            <div className="min-w-0 flex-1 text-left">
                              {/* Titles never truncate: long
                                  titles wrap instead of
                                  ellipsizing. */}
                              <div className="text-sm font-bold leading-tight text-[#0C1220]">
                                {song.title}
                              </div>
                              <div className="mt-0.5 flex h-[17px] flex-nowrap items-center gap-1.5 min-w-0">
                                <div
                                  data-preview-btn="true"
                                  className="flex h-3.5 w-3.5 shrink-0 items-center justify-center"
                                >
                                  <AudioPreviewButton
                                    id={song.id}
                                    title={song.title}
                                    album={song.album}
                                    small
                                  />
                                </div>
                                <span className="min-w-0 truncate text-[10px] font-semibold text-[#3D4A63]">
                                  {song.album}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {unknowns.length > 0 && (
                <div>
                  <div className="mt-2 flex w-full items-baseline gap-2 border-t border-black/5 px-1 py-3">
                    <span className="text-[16.5px] font-black tracking-[0.4px] text-[#3D4A63]">
                      DON&rsquo;T KNOW IT
                    </span>
                    <span className="ml-auto text-[10.5px] font-black tracking-[1px] text-[#3D4A63]">
                      {unknowns.length} SONGS
                    </span>
                  </div>
                  <div>
                    {unknowns.map((song, si) => (
                      <div
                        key={song.id}
                        className={`flex items-center gap-2.5 rounded-2xl px-2.5 py-[6px] ${
                          si === unknowns.length - 1
                            ? ''
                            : 'border-b border-black/5 pb-[5px]'
                        }`}
                      >
                        <span className="flex w-16 shrink-0 items-center justify-center">
                          <span className="text-2xl font-black leading-none text-slate-400">
                            -
                          </span>
                        </span>
                        <div className="min-w-0 flex-1 text-left">
                          <div className="text-sm font-bold leading-tight text-[#3D4A63]">
                            {song.title}
                          </div>
                          <div className="mt-0.5 flex h-[17px] flex-nowrap items-center gap-1.5 min-w-0">
                            <div
                              data-preview-btn="true"
                              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center"
                            >
                              <AudioPreviewButton
                                id={song.id}
                                title={song.title}
                                album={song.album}
                                small
                              />
                            </div>
                            <span className="min-w-0 truncate text-[10px] font-semibold text-[#3D4A63]">
                              {song.album}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 px-[2px] text-[11px] font-semibold text-[#3D4A63]">
                    You haven&rsquo;t ranked these. Sort them any time and
                    they&rsquo;ll join the list.
                  </p>
                </div>
              )}
            </section>
          )}

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => setStep('master')}
              className="text-xs font-black text-white/70 underline decoration-white/40 underline-offset-4 transition hover:text-white"
            >
              Need to change something? Open Final Review →
            </button>
          </div>
        </>
      )}
    </div>
    </div>
  );
}
