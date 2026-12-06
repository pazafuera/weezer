'use client';

import { forwardRef } from 'react';
import { ALBUMS_BY_ID, getAlbumThemeByName } from '../../data/constants';
import { resolveAlbumId } from './ShareCardShell';
import type { ShareSong } from './Top10Card';

/** The Instant Sort payoff card: the first tranche of the sort
 *  (Blue Album + Pinkerton, 20 songs) as a shareable poster.
 *
 *  Design (Dec 5, 2026 — Mark picked the "Clean type" mock and
 *  asked for the display font gone; revised the same day):
 *  flat brand-blue field, no panels, no halftone, no ink
 *  frames, no footer stack. The two album covers sit small
 *  in the header, the top 5 runs big in the site's own Inter
 *  at black weight with gold rank numbers, then one plain
 *  split bar (a tug-of-war concept was tried and passed on;
 *  a replacement split is being mocked separately), and one
 *  centered connect footer at the bottom. The rendered card
 *  is the export — the payoff renders this one visual
 *  full-size off-screen and exports it as-is.
 *
 *  Everything on the card derives from the payoff's own data:
 *  the ordered in-scope list (real buckets only, master
 *  order) and the same top-10 split math the payoff's
 *  balance bar uses. A guest with no username gets no connect
 *  line — the card never invents one. */

export const PAYOFF_SHARE_FILENAME = 'my-weezer-blue-vs-pinkerton.png';

const BRAND_BLUE = '#0072CE';
const GOLD = '#FFC72C';
const BLUE_ALBUM = 'The Blue Album';
/** Pinkerton's indigo lifted for label text on the blue field. */
const INDIGO_LABEL = '#A3B4E0';
/** Blue Album blue lifted for label text on the blue field. */
const BLUE_LABEL = '#6EBEF0';
/** Pale blue for the small album tags. */
const TAG_COLOR = '#BDDFF8';
/** The split bar carries the albums' canonical colors —
 *  the palette's own entries (Pinkerton is its indigo,
 *  never the plum an earlier build invented), so the card
 *  and the payoff's balance bar always agree. */
const BLUE_ALBUM_COLOR = getAlbumThemeByName('The Blue Album').bg;
const PINKERTON_COLOR = getAlbumThemeByName('Pinkerton').bg;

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
    username?: string;
  }
>(function PayoffShareCardVisual({ songs, username }, ref) {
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
  return (
    <div
      ref={ref}
      className="relative flex h-[1350px] w-[1080px] flex-col overflow-hidden px-[72px] pb-[52px] pt-[64px] text-white"
      style={{ backgroundColor: BRAND_BLUE }}
    >
      {/* header: the frame on the left, the two covers small
          at the top right. */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[84px] font-black leading-none tracking-tight">
            My Top 5
          </p>
          <p className="mt-[20px] text-[25px] font-bold uppercase leading-none tracking-[0.34em] text-white/70">
            Blue vs Pinkerton
          </p>
        </div>
        <div className="flex shrink-0 gap-[16px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/albums/blue.jpg"
            alt=""
            draggable={false}
            className="h-[168px] w-[168px] rounded-[12px] shadow-[0_10px_24px_rgba(12,18,32,0.35)]"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/albums/pinkerton.jpg"
            alt=""
            draggable={false}
            className="h-[168px] w-[168px] rounded-[12px] shadow-[0_10px_24px_rgba(12,18,32,0.35)]"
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

      {/* the split: one plain bar, the payoff balance bar's
          math — labels in lifted tints so they read on the
          field, the bar itself in the albums' true colors. */}
      {topTen.length > 0 && (
        <div className="mt-[44px]">
          <div className="flex items-baseline justify-between">
            <span
              className="text-[30px] font-black leading-none"
              style={{ color: BLUE_LABEL }}
            >
              Blue {bluePct}%
            </span>
            <span
              className="text-[30px] font-black leading-none"
              style={{ color: INDIGO_LABEL }}
            >
              {pinkPct}% Pinkerton
            </span>
          </div>
          <div className="mt-[16px] flex h-[28px] overflow-hidden rounded-full">
            <div
              style={{
                width: `${bluePct}%`,
                backgroundColor: BLUE_ALBUM_COLOR,
              }}
            />
            <div
              style={{
                width: `${pinkPct}%`,
                backgroundColor: PINKERTON_COLOR,
              }}
            />
          </div>
        </div>
      )}

      {/* the foot: one centered connect block — the handle
          big when there is one; the domain appears exactly
          once on the card, here. */}
      <div className="mt-auto text-center">
        {username ? (
          <>
            <p className="text-[25px] font-bold uppercase leading-none tracking-[0.34em] text-white/70">
              Connect with me
            </p>
            <p className="mt-[18px] text-[40px] font-black leading-none tracking-tight">
              @{username}
              <span style={{ color: GOLD }}> · </span>
              rankingweezer.com
            </p>
          </>
        ) : (
          <p className="text-[40px] font-black leading-none tracking-tight">
            rankingweezer.com
          </p>
        )}
      </div>
    </div>
  );
});
