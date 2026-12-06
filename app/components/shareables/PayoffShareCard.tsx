'use client';

import { forwardRef } from 'react';
import { ALBUMS_BY_ID } from '../../data/constants';
import { resolveAlbumId } from './ShareCardShell';
import type { Bucket, ShareSong } from './Top10Card';

/** The Instant Sort payoff card: the first tranche of the sort
 *  (Blue Album + Pinkerton, 20 songs) as a shareable poster.
 *
 *  Design (Dec 5, 2026 — Mark picked the "Clean type" mock and
 *  asked for the display font gone): flat brand-blue field, no
 *  panels, no halftone, no ink frames, no footer stack. The two
 *  album covers sit small up top, the top 5 runs big underneath
 *  in the site's own Inter at black weight with gold rank
 *  numbers, then one split bar, one verdict-counts line, and a
 *  single rankingweezer.com at the bottom. The rendered card is
 *  the export — the payoff renders this one visual full-size
 *  off-screen and exports it as-is.
 *
 *  Everything on the card derives from the payoff's own data:
 *  the ordered in-scope list (real buckets only, master order),
 *  the verdict counts across the 20, and the same top-10 split
 *  math the payoff's balance bar uses. A guest with no username
 *  gets no byline — the card never invents one. */

export const PAYOFF_SHARE_FILENAME = 'my-weezer-blue-vs-pinkerton.png';

const BRAND_BLUE = '#0072CE';
const GOLD = '#FFC72C';
const BLUE_ALBUM = 'The Blue Album';
const BLUE_ALBUM_COLOR = '#039AD1';
const PINKERTON_PLUM = '#3B2E4A';
/** The plum lifted for label text on the blue field (the bar
 *  itself carries the true plum). */
const PLUM_LABEL = '#9A86B5';
/** Blue Album blue lifted for label text on the blue field. */
const BLUE_LABEL = '#6EBEF0';
/** Pale blue for the small album tags. */
const TAG_COLOR = '#BDDFF8';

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

/** Size-to-fit for titles: song titles are never truncated or
 *  wrapped, so a long title renders smaller instead. `perChar`
 *  is the font's average glyph width as a fraction of the font
 *  size (Inter black, mixed case). */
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
  const topFive = songs.slice(0, 5);
  const topTen = songs.slice(0, 10);
  const blueInTopTen = topTen.filter(
    (s) => s.album === BLUE_ALBUM
  ).length;
  // Rounded independently, exactly as the payoff's balance
  // bar computes them, so card and payoff always agree.
  const bluePct =
    topTen.length > 0
      ? Math.round((blueInTopTen / topTen.length) * 100)
      : 0;
  const pinkPct =
    topTen.length > 0
      ? Math.round(((topTen.length - blueInTopTen) / topTen.length) * 100)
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
      className="relative flex h-[1350px] w-[1080px] flex-col overflow-hidden px-[72px] pb-[52px] pt-[64px] text-white"
      style={{ backgroundColor: BRAND_BLUE }}
    >
      {/* header: the frame on the left, the two covers small
          at the top right — the covers say the debate, the
          label just names it once. */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[84px] font-black leading-none tracking-tight">
            My Top 5
          </p>
          <p className="mt-[20px] text-[25px] font-bold uppercase leading-none tracking-[0.34em] text-white/70">
            Blue vs Pinkerton
          </p>
        </div>
        <div className="flex shrink-0 gap-[14px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/albums/blue.jpg"
            alt=""
            draggable={false}
            className="h-[168px] w-[168px] rounded-[10px] shadow-[0_10px_24px_rgba(12,18,32,0.35)]"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/albums/pinkerton.jpg"
            alt=""
            draggable={false}
            className="h-[168px] w-[168px] rounded-[10px] shadow-[0_10px_24px_rgba(12,18,32,0.35)]"
          />
        </div>
      </div>

      {/* the top 5: gold numbers, white Inter black titles,
          the #1 a step larger than the rest. Hairlines
          between rows, nothing else. */}
      {topFive.length > 0 && (
        <div className="mt-[48px]">
          {topFive.map((song, i) => (
            <div
              key={song.id}
              className={`flex items-start gap-[28px] py-[24px] ${
                i > 0 ? 'border-t border-white/20' : ''
              }`}
            >
              <span
                className="w-[104px] shrink-0 font-black leading-none"
                style={{
                  color: GOLD,
                  fontSize: i === 0 ? 84 : 68,
                }}
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <p
                  className="whitespace-nowrap font-black leading-[1.02] tracking-tight"
                  style={{
                    fontSize: fitSize(
                      song.title,
                      800,
                      0.6,
                      i === 0 ? 80 : 58,
                      30
                    ),
                  }}
                >
                  {song.title}
                </p>
                <p
                  className="mt-[9px] whitespace-nowrap text-[21px] font-bold uppercase leading-none tracking-[0.18em]"
                  style={{ color: TAG_COLOR }}
                >
                  {albumTag(song)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* the split: one bar, the payoff balance bar's math. */}
      {topTen.length > 0 && (
        <div className="mt-[40px]">
          <div className="flex items-baseline justify-between">
            <span
              className="text-[30px] font-black leading-none"
              style={{ color: BLUE_LABEL }}
            >
              Blue {bluePct}%
            </span>
            <span
              className="text-[30px] font-black leading-none"
              style={{ color: PLUM_LABEL }}
            >
              {pinkPct}% Pinkerton
            </span>
          </div>
          <div className="mt-[14px] flex h-[26px] overflow-hidden rounded-full">
            <div
              className="h-full"
              style={{
                width: `${(blueInTopTen / topTen.length) * 100}%`,
                backgroundColor: BLUE_ALBUM_COLOR,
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
        <p className="mt-[32px] text-[26px] font-bold uppercase leading-none tracking-[0.22em] text-white/85">
          {countsLine}
        </p>
      )}

      {/* the foot: one quiet line — the handle if there is
          one, the domain once. */}
      <div className="mt-auto flex items-end justify-between text-[24px] font-semibold leading-none text-white/65">
        <span>{username ? `@${username}` : ''}</span>
        <span>rankingweezer.com</span>
      </div>
    </div>
  );
});
