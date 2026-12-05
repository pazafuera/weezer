'use client';

import { forwardRef } from 'react';
import { ALBUMS_BY_ID } from '../../data/constants';
import {
  FlyingW,
  OutlinedDisplayText,
  POSTER_BLUE,
  PosterDomain,
  resolveAlbumId,
} from './ShareCardShell';
import type { Bucket, ShareSong } from './Top10Card';
import { displayFont, handFont } from './fonts';

/** The Instant Sort payoff card: the first tranche of the sort
 *  (Blue Album + Pinkerton, 20 songs) as a shareable poster.
 *  The tranche IS the frame — this is the one card whose whole
 *  subject is the Blue vs Pinkerton debate — so the headline
 *  names it, the fan's #1 and top 5 carry the ranking, and the
 *  top-10 split bar settles the argument in percentages.
 *
 *  Poster kit, like the Top 10 card: flat POSTER_BLUE field
 *  with the halftone dot texture, white paper panels with the
 *  ink frame + hard shadow, Lilita One display type (scoped to
 *  this poster system), and the family's standard footer. The
 *  rendered card is the export — the payoff renders this one
 *  visual full-size off-screen and exports it as-is.
 *
 *  Everything on the card derives from the payoff's own data:
 *  the ordered in-scope list (real buckets only, master order),
 *  the verdict counts across the 20, and the same top-10 split
 *  math the payoff's balance bar uses. A guest with no username
 *  gets no byline — the card never invents one. */

export const PAYOFF_SHARE_FILENAME = 'my-weezer-blue-vs-pinkerton.png';

const BLUE_ALBUM = 'The Blue Album';
const PINKERTON_BLUE = '#039AD1';
const PINKERTON_PLUM = '#3B2E4A';

export interface PayoffVerdictCount {
  bucket: Bucket;
  count: number;
}

const COUNT_LABELS: Record<Bucket, { one: string; many: string }> = {
  banger: { one: 'Banger', many: 'Bangers' },
  slaps: { one: 'Slaps', many: 'Slaps' },
  mid: { one: 'Mid', many: 'Mids' },
  skip: { one: 'Skip', many: 'Skips' },
  trash: { one: 'Trash', many: 'Trash' },
  unknown: { one: "Don't Know It", many: "Don't Know It" },
};

/** Album tag under a title — the Top 10 card's helper, kept
 *  local for the same reason its doodles are: a module-local
 *  copy cannot be dropped by the bundler. The album's full
 *  canonical name with only the bridge's own trims (a leading
 *  "The", a trailing " Album"); the name is data, never
 *  chopped, and the render sizes it to fit one line. */
function albumTag(song: ShareSong): string {
  const id = resolveAlbumId(song);
  const canonical = (id && ALBUMS_BY_ID[id]?.name) || song.album;
  return canonical
    .replace(/^The\s+/i, '')
    .replace(/\s+Album$/i, '')
    .toUpperCase();
}

/** The Top 10 card's tag sizing: full size for every real tag,
 *  shrinking linearly only for longer fallback names. */
function tagSize(tag: string): number {
  return Math.min(19, Math.max(12, Math.floor(710 / tag.length)));
}

/** Size-to-fit for display titles: song titles are never
 *  truncated or wrapped, so a long title renders smaller
 *  instead. `perChar` is the font's average glyph width as a
 *  fraction of the font size. */
function fitSize(
  text: string,
  budget: number,
  perChar: number,
  max: number,
  min: number
): number {
  if (text.length === 0) return max;
  return Math.min(
    max,
    Math.max(min, Math.floor(budget / (text.length * perChar)))
  );
}

const PANEL_CLASS =
  'rounded-[20px] border-[3px] border-[#0C1220] bg-white shadow-[6px_6px_0_rgba(12,18,32,0.9)]';

export const PayoffShareCardVisual = forwardRef<
  HTMLDivElement,
  {
    /** The payoff's ordered list for the tranche: real-bucket
     *  songs only, in ranked order. */
    songs: ShareSong[];
    /** Verdict counts across all 20 tranche songs, in bucket
     *  order; zero-count buckets may be present or omitted. */
    counts: PayoffVerdictCount[];
    username?: string;
  }
>(function PayoffShareCardVisual({ songs, counts, username }, ref) {
  const top = songs[0];
  const topFive = songs.slice(0, 5);
  const topTen = songs.slice(0, 10);
  const blueInTopTen = topTen.filter(
    (s) => s.album === BLUE_ALBUM
  ).length;
  const pinkInTopTen = topTen.length - blueInTopTen;
  // Rounded independently, exactly as the payoff's balance
  // bar computes them, so card and payoff always agree.
  const bluePct =
    topTen.length > 0
      ? Math.round((blueInTopTen / topTen.length) * 100)
      : 0;
  const pinkPct =
    topTen.length > 0
      ? Math.round((pinkInTopTen / topTen.length) * 100)
      : 0;
  const countsLine = counts
    .filter((c) => c.count > 0)
    .map(
      (c) =>
        `${c.count} ${c.count === 1 ? COUNT_LABELS[c.bucket].one : COUNT_LABELS[c.bucket].many}`
    )
    .join(' · ');

  return (
    <div
      ref={ref}
      className="relative h-[1350px] w-[1080px] overflow-hidden text-white"
      style={{
        backgroundColor: POSTER_BLUE,
        backgroundImage:
          'radial-gradient(rgba(255,255,255,0.16) 1.6px, transparent 1.7px)',
        backgroundSize: '20px 20px',
      }}
    >
      <PosterDomain />

      {/* branding header — the Flying W + wordmark treatment
          the family runs (the tier poster's gold strip voice,
          in the poster kit's white-on-blue). */}
      <div className="absolute left-[64px] top-[42px] z-20 flex items-center gap-[16px]">
        <FlyingW className="h-[32px] w-[58px] text-white" />
        <span
          className={`text-[42px] leading-none tracking-wide text-white ${displayFont.className}`}
        >
          RANKING WEEZER
        </span>
      </div>

      {/* the frame: this tranche settles exactly one debate */}
      <div className="absolute inset-x-0 top-[112px] z-10">
        <OutlinedDisplayText
          text="BLUE VS PINKERTON"
          fontSize={112}
          strokeWidth={7}
          className={displayFont.className}
        />
      </div>

      {/* content panels, stacked in flow so a short list
          (fewer than five real-bucket songs) just leaves air
          above the footer instead of stretching. */}
      <div className="absolute inset-x-[96px] top-[292px] z-10 flex flex-col gap-[22px]">
        {top && (
          <div className={`${PANEL_CLASS} px-[40px] py-[26px] text-center`}>
            <p
              className={`text-[30px] leading-none tracking-wide ${displayFont.className}`}
              style={{ color: '#0072CE' }}
            >
              MY #1
            </p>
            <p
              className={`mt-[10px] leading-none text-[#0C1220] ${displayFont.className}`}
              style={{
                fontSize: fitSize(top.title, 800, 0.52, 100, 42),
              }}
            >
              {top.title}
            </p>
            <p
              className="mt-[12px] whitespace-nowrap font-bold uppercase leading-none tracking-[0.14em] text-[#3D4A63]"
              style={{ fontSize: tagSize(albumTag(top)) }}
            >
              {albumTag(top)} · {top.year}
            </p>
          </div>
        )}

        {topFive.length > 0 && (
          <div className={`${PANEL_CLASS} px-[40px] py-[18px]`}>
            {topFive.map((song, i) => {
              const tag = albumTag(song);
              return (
                <div
                  key={song.id}
                  className="flex h-[84px] flex-col items-center justify-center"
                >
                  <div className="flex items-baseline justify-center gap-[14px]">
                    <span
                      className={`text-[32px] leading-none ${displayFont.className}`}
                      style={{ color: '#0072CE' }}
                    >
                      {i + 1}
                    </span>
                    <span
                      className="font-extrabold uppercase leading-none tracking-tight text-slate-900"
                      style={{
                        fontSize: fitSize(
                          song.title.toUpperCase(),
                          690,
                          0.56,
                          36,
                          23
                        ),
                      }}
                    >
                      {song.title}
                    </span>
                  </div>
                  <span
                    className="mt-[6px] whitespace-nowrap font-bold uppercase leading-none tracking-[0.14em] text-[#3D4A63]"
                    style={{ fontSize: tagSize(tag) }}
                  >
                    {tag}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {topTen.length > 0 && (
          <div className={`${PANEL_CLASS} px-[40px] py-[22px]`}>
            <div className="flex items-baseline justify-between gap-3">
              <span
                className="text-[30px] font-black leading-none"
                style={{ color: PINKERTON_BLUE }}
              >
                Blue {bluePct}%
              </span>
              <span
                className="text-[30px] font-black leading-none"
                style={{ color: PINKERTON_PLUM }}
              >
                {pinkPct}% Pinkerton
              </span>
            </div>
            <div className="mt-[14px] flex h-[26px] overflow-hidden rounded-full">
              <div
                className="h-full"
                style={{
                  width: `${(blueInTopTen / topTen.length) * 100}%`,
                  backgroundColor: PINKERTON_BLUE,
                }}
              />
              <div
                className="h-full"
                style={{
                  width: `${
                    ((topTen.length - blueInTopTen) / topTen.length) * 100
                  }%`,
                  backgroundColor: PINKERTON_PLUM,
                }}
              />
            </div>
          </div>
        )}

        {countsLine && (
          <p className="text-center text-[30px] font-extrabold leading-snug text-white">
            {countsLine}
          </p>
        )}

        {username && (
          <div className="flex justify-center">
            <span
              className={`-rotate-2 rounded-full bg-[#FFC72C] px-[26px] py-[10px] text-[28px] leading-none tracking-wide text-[#0C1220] shadow-[4px_4px_0_rgba(12,18,32,0.9)] ${displayFont.className}`}
            >
              BY @{username.toUpperCase()}
            </span>
          </div>
        )}
      </div>

      {/* the family's standard footer, byte-identical on every
          poster card */}
      <div className="absolute inset-x-12 bottom-[92px] z-10 flex items-center justify-center gap-[14px]">
        <FlyingW className="h-[26px] w-[48px] text-white" />
        <span className="whitespace-nowrap text-[22px] font-black uppercase tracking-[0.22em] text-white/95">
          All My Favorite Songs · The Weezer Song Ranking Project
        </span>
      </div>
      <p
        className={`absolute inset-x-12 bottom-[30px] z-10 text-center text-[44px] font-bold leading-none text-white ${handFont.className}`}
      >
        JOIN THE DEBATE AT RANKINGWEEZER.COM
      </p>
    </div>
  );
});
