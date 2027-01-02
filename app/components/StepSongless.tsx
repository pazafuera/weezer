'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useWeezer } from '../context/WeezerContext';
import {
  FULL_SONG_POOL,
  getAlbumTheme,
  type Song,
} from '../data/constants';
import { PREVIEW_MAP } from '../data/previewMap';
import { previewOnset } from '../data/previewOnsets';
import {
  fetchDailyBoard,
  fetchDailyMine,
  fetchDailyWinners,
  fetchOwnDaily,
  fetchOwnSonglessBest,
  fetchSonglessBoard,
  dailyStreak,
  localDaily,
  clearLocalDaily,
  clearDailyProgress,
  loadDailyProgress,
  noteLocalDaily,
  saveDailyProgress,
  noteLocalSonglessRun,
  submitDailyScore,
  submitSonglessRun,
  type DailyMine,
  type DailyWinnerDay,
  type OwnSonglessScore,
  type SonglessBoardRow,
} from '../lib/songlessScores';
import { trackAnalytics } from '../lib/analytics';
import { CARD_GRAY, GhostCover, coverFor } from './SharedUI';
import ShellClaimCard from './ShellClaimCard';
import { getRankedSongs } from '../../utils/rankingUtils';

/**
 * My Name Is ___ (Dec 2026): a Weezer-only take on the
 * Songless format. A run is five songs; each clip opens at
 * 0.1 seconds and the fan unlocks more of it step by step —
 * the less they hear before naming the song, the more it's
 * worth. Wrong guesses cost 500 and never end the song.
 * Rounds escalate by album pool, from the Blue/Pinkerton
 * canon down to the SZNZ EPs, Death to False Metal and the
 * B-sides. No analytics.
 *
 * SCORES + BOARD (Dec 20, 2026): a finished run submits its
 * total to the player's account (public.songless_scores via
 * app/lib/songlessScores.ts) and the board reads through
 * get_songless_leaderboard() — the Shack board's plumbing,
 * its own table (the fanhood board sums its games map, and
 * a 50,000-point run would swamp it). Starting a run ensures
 * the guest session, so even an unclaimed guest's runs have
 * an owner; they surface on the board once a username is
 * claimed, and the summary offers the same ShellClaimCard
 * the trivia game uses. Until Mark runs the migration every
 * score call degrades silently and the game plays exactly
 * as the local-only version.
 */

const CLIP_STEPS: { seconds: number; label: string; points: number }[] = [
  { seconds: 0.1, label: '0.1s', points: 10000 },
  { seconds: 0.5, label: '0.5s', points: 7388 },
  { seconds: 1, label: '1s', points: 6417 },
  { seconds: 3, label: '3s', points: 5093 },
  { seconds: 10, label: '10s', points: 4006 },
  { seconds: 30, label: '30s', points: 3500 },
];

/** Points for any clip length: the ladder's values at the
 *  steps, log-interpolated between them — the +1s extension
 *  (Mark, Dec 20, 2026) prices smoothly instead of jumping
 *  a whole step. */
function pointsForClip(sec: number): number {
  if (sec <= CLIP_STEPS[0].seconds) return CLIP_STEPS[0].points;
  for (let i = 1; i < CLIP_STEPS.length; i++) {
    if (sec <= CLIP_STEPS[i].seconds) {
      const a = CLIP_STEPS[i - 1];
      const b = CLIP_STEPS[i];
      const f =
        Math.log(sec / a.seconds) / Math.log(b.seconds / a.seconds);
      return Math.round(a.points + (b.points - a.points) * f);
    }
  }
  return CLIP_STEPS[CLIP_STEPS.length - 1].points;
}

function fmtClipLen(sec: number): string {
  const v = Math.round(sec * 10) / 10;
  return `${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)}s`;
}

function fmtSeconds(sec: number): string {
  const v = Math.round(sec * 10) / 10;
  const n = Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1);
  return `${n} second${v === 1 ? '' : 's'}`;
}

const WRONG_GUESS_COST = 500;
const MAX_SCORE = 50000;

/** Start-screen wave panel: 64 dense bars whose heights
 *  trace the Flying W (peaks at both edges and the center,
 *  valleys at the quarters) with deterministic audio-style
 *  jitter; each bar paints a blue-to-gold gradient. */
const HEADER_BARS: number[] = [
  8, 13, 19, 24, 27, 21, 15, 10, 14, 20, 25, 28, 22, 16, 11, 15, 20, 13,
];

const GRADIENT_BARS: number[] = (() => {
  const N = 64;
  const frac = (v: number) => v - Math.floor(v);
  return Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1);
    const dp = Math.min(Math.abs(t), Math.abs(t - 0.5), Math.abs(t - 1));
    const env = 1 - Math.min(1, dp / 0.25) * 0.62;
    const jitter = 0.8 + 0.2 * frac(Math.sin(i * 78.233) * 43758.5453);
    return Math.max(8, Math.round(92 * env * jitter));
  });
})();

/** Album pools per round, by the catalog's own album names
 *  (a B-side's album AS STORED is 'B-Sides & Rarities', so
 *  the B-sides sit in round 5 with the EPs and DTFM). The
 *  Gold Album belongs to no pool and never deals. */
const ROUND_POOLS: string[][] = [
  ['The Blue Album', 'Pinkerton'],
  ['Green Album', 'Red Album', 'Maladroit'],
  ['EWBAITE', 'White Album', 'Van Weezer'],
  [
    'Make Believe',
    'Hurley',
    'Raditude',
    'Pacific Daydream',
    'OK Human',
    'Black Album',
  ],
  [
    'SZNZ: Spring',
    'SZNZ: Summer',
    'SZNZ: Autumn',
    'SZNZ: Winter',
    'Death to False Metal',
    'B-Sides & Rarities',
  ],
];

function buildRun(): Song[] {
  const used = new Set<string>();
  return ROUND_POOLS.map((pool) => {
    const candidates = FULL_SONG_POOL.filter(
      (s) => pool.includes(s.album) && PREVIEW_MAP[s.id] && !used.has(s.id)
    );
    const pick =
      candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) used.add(pick.id);
    return pick;
  }).filter((s): s is Song => !!s);
}

/** The player's local calendar day (YYYY-MM-DD) — the daily
 *  challenge rolls over at their midnight, not UTC's. */
function localDay(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const DAILY_EPOCH = '2026-12-20';
function dailyEdition(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const [ey, em, ed] = DAILY_EPOCH.split('-').map(Number);
  return (
    Math.round(
      (Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / 86400000
    ) + 1
  );
}
const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
function dailyDateLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${MONTH_SHORT[m - 1]} ${d}`;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The daily deal: same five songs for every player on a
 *  day, one per round pool, picked by a PRNG seeded with the
 *  date — deterministic on every device, nothing stored. */
function buildDailyRun(day: string): Song[] {
  const rand = mulberry32(hashSeed(`weezer-daily-${day}`));
  const used = new Set<string>();
  return ROUND_POOLS.map((pool) => {
    const candidates = FULL_SONG_POOL.filter(
      (s) => pool.includes(s.album) && PREVIEW_MAP[s.id] && !used.has(s.id)
    );
    const pick =
      candidates[Math.floor(rand() * candidates.length)];
    if (pick) used.add(pick.id);
    return pick;
  }).filter((s): s is Song => !!s);
}

interface RoundResult {
  song: Song;
  clipLabel: string;
  // The clip length (seconds of actual music) at the moment
  // this song was guessed or skipped. Summed on the summary
  // when all five were named: "Named all 5 in X seconds".
  clipSeconds?: number;
  points: number;
  correct: boolean;
  leftMidSong?: boolean;
  // Fractional speed bonus (Mark, Dec 24, 2026): up to 4
  // points a song for a fast correct guess, measured from
  // the round's first play press and gone by 20 seconds.
  // Never shown during play; the rounded run total appears
  // as one line on the summary. Its real job is breaking
  // ties between identical runs.
  speed?: number;
}

// Anti-cheat (Mark, Dec 21, 2026): the device remembers
// that the mid-song-leaving warning has been shown.
const LEAVE_WARN_KEY = 'weezer-songless-leave-warned';

const CARD_SHADOW = 'shadow-[0_14px_30px_rgba(12,18,32,0.08)]';

const BUCKET_SHORT_LABEL: Record<string, string> = {
  banger: 'Banger',
  slaps: 'Slaps',
  mid: 'Mid',
  skip: 'Skip',
  trash: 'Trash',
};

// FREE-PLAY CHALLENGE LINKS (Mark, Dec 20, 2026): any
// finished run can be shared as a link carrying its exact
// five songs plus the challenger's score and name. Opening
// the link offers that identical run. The payload is
// display-grade (a friend could edit it — it's a friendly
// challenge, not a verified score).
interface RunChallenge {
  songs: string[];
  score: number;
  name: string;
}

function encodeRunChallenge(c: RunChallenge): string {
  const json = JSON.stringify({ s: c.songs, sc: c.score, n: c.name });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeRunChallenge(raw: string): RunChallenge | null {
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const o = JSON.parse(new TextDecoder().decode(bytes)) as {
      s?: unknown;
      sc?: unknown;
      n?: unknown;
    };
    if (!Array.isArray(o.s) || o.s.length !== 5) return null;
    const ids = o.s.map((x) => String(x));
    if (!ids.every((id) => FULL_SONG_POOL.some((x) => x.id === id)))
      return null;
    return {
      songs: ids,
      score: Math.max(0, Math.floor(Number(o.sc) || 0)),
      name: String(o.n || 'A friend').slice(0, 40),
    };
  } catch {
    return null;
  }
}

function CrownIcon() {
  return (
    <svg
      width="18"
      height="14"
      viewBox="0 0 24 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M2 15 L1 4.5 L6.8 8.6 L12 2.5 L17.2 8.6 L23 4.5 L22 15 Z"
        fill="#FFC72C"
      />
      <rect x="2" y="15.8" width="20" height="1.8" rx="0.9" fill="#FFC72C" />
    </svg>
  );
}

export default function StepSongless() {
  const {
    navigateTo,
    userId,
    userProfile,
    ensureGuestSession,
    triageMap,
    masterList,
  } = useWeezer();

  const [runSongs, setRunSongs] = useState<Song[]>(() => buildRun());
  const [roundIdx, setRoundIdx] = useState(0);
  const [phase, setPhase] = useState<
    'start' | 'guess' | 'reveal' | 'summary' | 'board'
  >('start');
  const [ownScore, setOwnScore] = useState<OwnSonglessScore | null>(
    null
  );
  const [boardRows, setBoardRows] = useState<SonglessBoardRow[] | null>(
    null
  );
  const [boardReturn, setBoardReturn] = useState<'start' | 'summary'>(
    'start'
  );
  const [playPressed, setPlayPressed] = useState(false);
  const [mode, setMode] = useState<'free' | 'daily' | 'challenge'>(
    'free'
  );
  // The challenge this device was sent (from a ?challenge=
  // link) and the one a challenge run is playing against.
  const [incomingChallenge, setIncomingChallenge] =
    useState<RunChallenge | null>(null);
  const [activeChallenge, setActiveChallenge] =
    useState<RunChallenge | null>(null);
  const [runDay, setRunDay] = useState('');
  const [ownDaily, setOwnDaily] = useState<number | null>(null);
  // Today's daily-challenge high score (Mark, Dec 20, 2026):
  // shown on the start screen and throughout gameplay as the
  // number to beat.
  const [dailyTop, setDailyTop] = useState<{
    username: string;
    score: number;
  } | null>(null);
  const [dailyRank, setDailyRank] = useState<number | null>(null);
  const [confirmBail, setConfirmBail] = useState(false);
  const [leaveWarn, setLeaveWarn] = useState(false);
  const leaveWarnedRef = useRef(false);
  const leftMidSongRef = useRef(false);
  const [resumableDaily, setResumableDaily] = useState(false);
  const [eliteTop, setEliteTop] = useState<
    { username: string; best: number }[]
  >([]);
  // Daily history (Mark, Dec 21, 2026): past winners for the
  // board, and the player's own days + win tally for the
  // start-screen streak and wins stats. Both fail silent
  // until the 20261221 migration runs.
  const [pastWinners, setPastWinners] = useState<DailyWinnerDay[]>(
    []
  );
  const [dailyMine, setDailyMine] = useState<DailyMine | null>(
    null
  );
  const [dailyRows, setDailyRows] = useState<SonglessBoardRow[] | null>(
    null
  );
  const [boardView, setBoardView] = useState<'today' | 'alltime'>(
    'today'
  );
  const [winnersExpanded, setWinnersExpanded] = useState(false);
  // The Daily board's countdown to the midnight close —
  // ticks only while the board is open on the Daily view.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'board' || boardView !== 'today') return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [phase, boardView]);
  const closesLabel = (() => {
    const end = new Date();
    end.setHours(24, 0, 0, 0);
    const secs = Math.max(
      0,
      Math.floor((end.getTime() - nowTick) / 1000)
    );
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  })();
  const [submitted, setSubmitted] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [extraSec, setExtraSec] = useState(0);
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [wrongTotal, setWrongTotal] = useState(0);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [query, setQuery] = useState('');
  const [copiedShare, setCopiedShare] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [revealPlaying, setRevealPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  // Where this song's sound actually starts in its preview
  // file (app/data/previewOnsets.ts): playback starts there,
  // so every step is that much actual audio — a few previews
  // open with dead air (Memories: 2.42s of it).
  const [clipStart, setClipStart] = useState(0);

  const song = runSongs[roundIdx] as Song | undefined;
  const step = CLIP_STEPS[stepIdx];
  const clipLen = Math.min(30, step.seconds + extraSec);
  const currentPoints = pointsForClip(clipLen);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const playSeqRef = useRef(0);
  const revealAudioRef = useRef<HTMLAudioElement | null>(null);
  const revealSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const revealSeqRef = useRef(0);
  const capRef = useRef(clipLen);
  capRef.current = clipLen;
  const clipStartRef = useRef(0);
  const capTimerRef = useRef<number | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const firstPlayAtRef = useRef<number | null>(null);

  const speedBonus = Math.round(
    results.reduce((sum, r) => sum + (r.speed ?? 0), 0)
  );
  // The brag stat (Mark, Jan 1, 2027): total seconds of music
  // it took to name all five. Only for a clean sweep — every
  // song correct, and every result carrying its clip length
  // (a daily resumed from a pre-stat save just skips the line).
  const allNamed =
    results.length === 5 && results.every((r) => r.correct);
  const hasClipSeconds = results.every(
    (r) => typeof r.clipSeconds === 'number'
  );
  const totalClipSeconds = results.reduce(
    (sum, r) => sum + (r.clipSeconds ?? 0),
    0
  );
  const score = Math.max(
    0,
    results.reduce((sum, r) => sum + r.points, 0) -
      WRONG_GUESS_COST * wrongTotal +
      speedBonus
  );

  const ownUsername = userProfile?.username ?? null;
  // The player's board card: when it sits below the fold,
  // the board opens with it centered (Mark, Dec 21, 2026).
  const ownCardRef = useRef<HTMLDivElement | null>(null);
  const boardCenterKeyRef = useRef('');
  useEffect(() => {
    if (phase !== 'board') return;
    const rows = boardView === 'today' ? dailyRows : boardRows;
    if (!rows || rows.length === 0 || ownUsername === null) return;
    const idx = rows.findIndex((r) => r.username === ownUsername);
    if (idx < 0) return;
    const key = `${boardView}:${idx}:${rows.length}`;
    if (boardCenterKeyRef.current === key) return;
    boardCenterKeyRef.current = key;
    const t = window.setTimeout(() => {
      const el = ownCardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight * 0.45) {
        el.scrollIntoView({ block: 'center' });
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [phase, boardView, dailyRows, boardRows, ownUsername]);

  // A challenge link lands here: ?step=songless&challenge=…
  useEffect(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get(
        'challenge'
      );
      if (raw) {
        const decoded = decodeRunChallenge(raw);
        if (decoded) setIncomingChallenge(decoded);
      }
    } catch {
      /* no link — nothing to offer */
    }
  }, []);

  // The player's own best, fetched when the session lands
  // (a guest session ensured at run start arrives async).
  // Silent null until the migration exists — the start
  // screen just doesn't show the line.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const own = await fetchOwnSonglessBest(userId);
      if (!cancelled && own) setOwnScore(own);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // A finished run submits ONCE, when its summary lands.
  // The owner is the context session; the getSession fallback
  // covers a guest session that landed during the run without
  // a context re-render in between. No owner, no submit —
  // the summary on screen is still the player's record.
  useEffect(() => {
    if (phase !== 'summary' || submitted) return;
    setSubmitted(true);
    // The device marker the claim card's gate reads — a
    // finished run counts toward the claim even when there
    // is no session to submit the score to.
    noteLocalSonglessRun();
    if (mode === 'daily' && runDay) {
      noteLocalDaily(runDay, score);
      setOwnDaily(score);
      const myName = userProfile?.username;
      if (myName && score > (dailyTop?.score ?? 0)) {
        setDailyTop({ username: myName, score });
      }
    }
    void (async () => {
      let uid = userId;
      if (!uid) {
        try {
          const { data } = await supabase.auth.getSession();
          uid = data.session?.user.id ?? null;
        } catch {
          uid = null;
        }
      }
      if (!uid) return;
      await submitSonglessRun(uid, score);
      if (mode === 'daily' && runDay) {
        await submitDailyScore(uid, runDay, score);
      }
      const own = await fetchOwnSonglessBest(uid);
      if (own) setOwnScore(own);
    })();
  }, [phase, submitted, userId, score, mode, runDay]);

  // The resume-lock: save the daily run as it goes, and
  // know on the start screen whether one is waiting.
  useEffect(() => {
    if (mode !== 'daily') return;
    if (phase === 'guess' || phase === 'reveal') {
      saveDailyProgress({
        day: runDay ?? localDay(),
        roundIdx,
        results: results.map((r) => ({
          songId: r.song.id,
          clipLabel: r.clipLabel,
          clipSeconds: r.clipSeconds,
          points: r.points,
          correct: r.correct,
          speed: r.speed,
        })),
        wrongTotal,
        wrongIds,
        stepIdx,
        extraSec,
        phase,
      });
    } else if (phase === 'summary') {
      clearDailyProgress();
    }
  }, [
    mode,
    phase,
    runDay,
    roundIdx,
    results,
    wrongTotal,
    wrongIds,
    stepIdx,
    extraSec,
  ]);

  useEffect(() => {
    if (phase === 'start') {
      setResumableDaily(loadDailyProgress(localDay()) !== null);
    }
  }, [phase]);

  // Today's high score, refreshed whenever the start screen
  // shows (first open, and again after a finished run lands
  // back there through Play Again / Back to Game).
  useEffect(() => {
    if (phase !== 'start') return;
    let cancelled = false;
    void (async () => {
      const rows = await fetchDailyBoard(localDay());
      if (!cancelled) {
        setDailyTop(
          rows.length
            ? { username: rows[0].username, score: rows[0].score }
            : null
        );
      }
      if (userId) {
        const own = await fetchOwnDaily(userId, localDay());
        if (!cancelled) {
          setDailyRank(
            own !== null
              ? rows.filter((r) => r.score > own).length + 1
              : null
          );
        }
      }
      const board = await fetchSonglessBoard();
      if (!cancelled) {
        setEliteTop(
          board.slice(0, 3).map((r) => ({
            username: r.username,
            best: r.bestScore,
          }))
        );
      }
      if (userId) {
        const mine = await fetchDailyMine(userId, localDay());
        if (!cancelled) setDailyMine(mine);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, userId]);

  // The board fetches fresh each time it opens — both views.
  useEffect(() => {
    if (phase !== 'board') return;
    let cancelled = false;
    setBoardRows(null);
    setDailyRows(null);
    void (async () => {
      const [rows, daily, winners] = await Promise.all([
        fetchSonglessBoard(),
        fetchDailyBoard(localDay()),
        fetchDailyWinners(localDay()),
      ]);
      if (!cancelled) setPastWinners(winners);
      if (cancelled) return;
      setBoardRows(rows.slice(0, 20));
      setDailyRows(
        daily.slice(0, 20).map((r) => ({
          username: r.username,
          bestScore: r.score,
          lowScore: null,
          avgScore: r.score,
          runs: 0,
        }))
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [phase]);

  // Support reset link (?resetdaily=1): clears this
  // device's daily-done marker and any in-progress save, so
  // a player whose database row support deleted can play
  // today's daily again. Declared before the played-check
  // below so the marker is gone before it is read.
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('resetdaily')) {
        clearLocalDaily();
        clearDailyProgress();
        setOwnDaily(null);
        setResumableDaily(false);
      }
    } catch {
      /* no-op */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Has today's daily been played? The database row is the
  // truth; the device marker covers the pre-migration window
  // and sessions the fetch can't see yet.
  useEffect(() => {
    const day = localDay();
    const local = localDaily(day);
    if (local !== null) setOwnDaily(local);
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const db = await fetchOwnDaily(userId, day);
      if (!cancelled && db !== null) setOwnDaily(db);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const stopAudio = () => {
    playSeqRef.current++;
    if (capTimerRef.current !== null) {
      window.clearTimeout(capTimerRef.current);
      capTimerRef.current = null;
    }
    if (watchdogRef.current !== null) {
      window.clearInterval(watchdogRef.current);
      watchdogRef.current = null;
    }
    stopClipSource();
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    stopRevealAudio();
  };

  // Reveal playback (Mark, Dec 20, 2026 — Songless plays the
  // song on its results page): once the song is revealed, the
  // full preview plays from where the sound starts. Its own
  // element and sequence guard, same conventions as the clip
  // player; the reveal card's button pauses/resumes it.
  const stopRevealAudio = () => {
    revealSeqRef.current++;
    const rs = revealSourceRef.current;
    revealSourceRef.current = null;
    if (rs) {
      try {
        rs.onended = null;
        rs.stop();
      } catch {
        /* already stopped */
      }
      try {
        rs.disconnect();
      } catch {
        /* noop */
      }
    }
    // A reveal paused via ctx.suspend() must not leave the
    // shared context frozen for whatever plays next.
    const ctx = ctxRef.current;
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    if (revealAudioRef.current && !revealAudioRef.current.paused) {
      revealAudioRef.current.pause();
    }
    setRevealPlaying(false);
  };

  const playReveal = (target: Song) => {
    const preview = PREVIEW_MAP[target.id];
    if (!preview?.previewUrl) return;
    window.dispatchEvent(new Event('kill-all-audio'));
    const seq = ++revealSeqRef.current;
    void (async () => {
      // Web Audio first (Mark, Dec 24, 2026): an <audio>
      // element obeys the iPhone silent switch, so with the
      // ringer off the reveal played in silence — the game's
      // most common "no sound" complaint. Web Audio output
      // ignores the switch. The buffer is normally already
      // decoded from the guess phase, so this starts at
      // once; the element below survives as the fallback
      // for when no buffer or context is available.
      const buffer = await ensureBuffer(target);
      if (revealSeqRef.current !== seq) return;
      if (buffer) {
        if (
          ctxRef.current &&
          (ctxRef.current.state as string) === 'interrupted'
        ) {
          ctxRef.current = null;
        }
        const ctx = getCtx();
        if (ctx) {
          if (ctx.state !== 'running') {
            try {
              await Promise.race([
                ctx.resume(),
                new Promise((r) => window.setTimeout(r, 350)),
              ]);
            } catch {
              /* resume is best-effort */
            }
          }
          if (revealSeqRef.current !== seq) return;
          if (ctx.state === 'running') {
            const srcNode = ctx.createBufferSource();
            srcNode.buffer = buffer;
            srcNode.connect(ctx.destination);
            srcNode.onended = () => {
              if (revealSeqRef.current === seq) {
                if (revealSourceRef.current === srcNode) {
                  revealSourceRef.current = null;
                }
                setRevealPlaying(false);
              }
            };
            const startAt = Math.min(
              previewOnset(target.id),
              Math.max(0, buffer.duration - 0.05)
            );
            try {
              srcNode.start(0, startAt);
              revealSourceRef.current = srcNode;
              setRevealPlaying(true);
              return;
            } catch {
              /* fall through to the element player */
            }
          }
        }
      }
      if (revealSeqRef.current !== seq) return;
      const audio = new Audio(preview.previewUrl);
      revealAudioRef.current = audio;
      const startAt = previewOnset(target.id);
      const seek = () => {
        try {
          audio.currentTime = startAt;
        } catch {
          /* metadata not ready — the listener below retries */
        }
      };
      seek();
      audio.addEventListener('loadedmetadata', seek);
      audio.addEventListener('ended', () => {
        if (revealSeqRef.current === seq) setRevealPlaying(false);
      });
      try {
        await audio.play();
        if (revealSeqRef.current === seq) setRevealPlaying(true);
      } catch {
        /* autoplay refused — the reveal button plays it */
      }
    })();
  };

  const toggleReveal = () => {
    // Web Audio reveal: buffer sources can't pause, so
    // pause = freeze the context clock, resume = restart
    // it. Nothing else is playing during the reveal.
    const ctx = ctxRef.current;
    if (revealSourceRef.current && ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume();
        setRevealPlaying(true);
      } else {
        void ctx.suspend();
        setRevealPlaying(false);
      }
      return;
    }
    const audio = revealAudioRef.current;
    if (!audio || !lastResult) {
      if (lastResult) playReveal(lastResult.song);
      return;
    }
    if (!audio.paused) {
      audio.pause();
      setRevealPlaying(false);
    } else {
      void (async () => {
        try {
          await audio.play();
          setRevealPlaying(true);
        } catch {
          /* stay silent */
        }
      })();
    }
  };

  // The global kill switch: another preview starting anywhere
  // in the app stops this one (and this game's play stops
  // every other preview first, per the app convention).
  useEffect(() => {
    const handleKillAudio = () => stopAudio();
    window.addEventListener('kill-all-audio', handleKillAudio);
    return () => window.removeEventListener('kill-all-audio', handleKillAudio);
  }, []);

  // iOS treats page audio as ringer-class sound unless the
  // page declares itself media playback — the silent switch
  // then mutes even the element fallback. Where the
  // AudioSession API exists (Safari 17+), declare playback;
  // everywhere else the Web Audio paths already ignore the
  // switch (Mark, Dec 24, 2026).
  useEffect(() => {
    try {
      const nav = navigator as unknown as {
        audioSession?: { type: string };
      };
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {
      /* unsupported — Web Audio still covers it */
    }
  }, []);

  // Unmount cleanup — BOTH players. The reveal player was
  // added after this cleanup was written and wasn't in it:
  // leaving the game (e.g. the reveal card's rank link) left
  // the revealed song playing over the next page (Mark,
  // Dec 20, 2026).
  useEffect(() => {
    return () => {
      playSeqRef.current++;
      revealSeqRef.current++;
      if (capTimerRef.current !== null) {
        window.clearTimeout(capTimerRef.current);
        capTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (revealAudioRef.current) {
        revealAudioRef.current.pause();
        revealAudioRef.current = null;
      }
      if (revealSourceRef.current) {
        try {
          revealSourceRef.current.onended = null;
          revealSourceRef.current.stop();
        } catch {
          /* noop */
        }
        revealSourceRef.current = null;
      }
      if (sourceRef.current) {
        try {
          sourceRef.current.onended = null;
          sourceRef.current.stop();
        } catch {
          /* noop */
        }
        sourceRef.current = null;
      }
      sessionRef.current = null;
    };
  }, []);

  // While playing, hold the playhead and stop the clip at the
  // unlocked cap. The cap is read from a ref, so unlocking
  // more mid-play extends the same play instead of cutting it.
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const session = sessionRef.current;
      const ctx = ctxRef.current;
      if (session && ctx) {
        const pos =
          session.offset + (ctx.currentTime - session.startedAt);
        const endPos = session.clipStart + session.capTotal;
        setPlayhead(Math.min(pos, endPos));
        // Unlocking more mid-play: a running source can't
        // grow, so respawn it at the current position with
        // the new remaining length.
        if (
          capRef.current !== session.capTotal &&
          song &&
          session.songId === song.id
        ) {
          const buffer = bufferCacheRef.current.get(
            session.songId
          );
          if (buffer) {
            if (pos - session.clipStart >= capRef.current) {
              stopAudio();
            } else {
              spawnSource(buffer, pos, capRef.current);
            }
          }
        }
        return;
      }
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.currentTime < clipStart - 0.05) {
        try {
          audio.currentTime = clipStart;
        } catch {
          /* seek not ready yet — the next tick retries */
        }
      }
      setPlayhead(audio.currentTime);
      const capAt = clipStart + capRef.current;
      if (audio.currentTime >= capAt) {
        audio.pause();
        setPlayhead(capAt);
        setIsPlaying(false);
      }
    }, 40);
    return () => window.clearInterval(timer);
  }, [isPlaying, clipStart]);

  // ── Web Audio clip engine (Dec 21, 2026) ──────────────
  // The guess clip used to play through an <audio> element
  // stopped by main-thread timers. iOS keeps rendering
  // buffered audio past a pause() and timers jitter under
  // load, so a 0.1s clip audibly overran — a fairness bug
  // (Mark: "it's critical we fix this"). The clip now plays
  // from a decoded buffer: the source starts with an
  // explicit duration and the AUDIO CLOCK stops it — no
  // timer takes part in the stop, so the cap is exact. The
  // element path (playViaElement) survives as a fallback
  // for when a buffer can't be fetched or decoded.
  const ctxRef = useRef<AudioContext | null>(null);
  const bufferCacheRef = useRef<Map<string, AudioBuffer>>(
    new Map()
  );
  const bufferLoadsRef = useRef<
    Map<string, Promise<AudioBuffer | null>>
  >(new Map());
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const sessionRef = useRef<{
    songId: string;
    clipStart: number;
    startedAt: number;
    offset: number;
    capTotal: number;
  } | null>(null);

  const getCtx = (): AudioContext | null => {
    if (ctxRef.current) return ctxRef.current;
    try {
      const AC =
        window.AudioContext ??
        (
          window as unknown as {
            webkitAudioContext?: typeof AudioContext;
          }
        ).webkitAudioContext;
      if (!AC) return null;
      ctxRef.current = new AC();
      return ctxRef.current;
    } catch {
      return null;
    }
  };

  // Decode WITHOUT the playback context. A real AudioContext
  // created before a user gesture starts suspended on iOS,
  // and its clock may never advance even after resume() —
  // every press then waited out the stall watchdog and fell
  // back to the slow element player (~2s hang before the
  // song started, Dec 22, 2026). An OfflineAudioContext
  // decodes under no gesture rules, and its buffers play
  // fine in a regular context created later, inside a press.
  const decodeBytes = (
    bytes: ArrayBuffer
  ): Promise<AudioBuffer | null> => {
    const Offline =
      window.OfflineAudioContext ??
      (
        window as unknown as {
          webkitOfflineAudioContext?: typeof OfflineAudioContext;
        }
      ).webkitOfflineAudioContext;
    if (Offline) {
      try {
        return new Offline(1, 1, 44100)
          .decodeAudioData(bytes)
          .catch(() => null);
      } catch {
        /* fall through to the context decode */
      }
    }
    const ctx = getCtx();
    if (!ctx) return Promise.resolve(null);
    return new Promise<AudioBuffer | null>((resolve) => {
      try {
        const pr = ctx.decodeAudioData(
          bytes.slice(0),
          (b) => resolve(b),
          () => resolve(null)
        );
        if (pr && typeof pr.catch === 'function') {
          pr.catch(() => resolve(null));
        }
      } catch {
        resolve(null);
      }
    });
  };

  const ensureBuffer = (
    target: Song
  ): Promise<AudioBuffer | null> => {
    const cached = bufferCacheRef.current.get(target.id);
    if (cached) return Promise.resolve(cached);
    const inflight = bufferLoadsRef.current.get(target.id);
    if (inflight) return inflight;
    const url = PREVIEW_MAP[target.id]?.previewUrl;
    if (!url) return Promise.resolve(null);
    const load = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const bytes = await res.arrayBuffer();
        const buffer = await decodeBytes(bytes);
        if (buffer) {
          bufferCacheRef.current.set(target.id, buffer);
          // A decoded preview is ~10MB — keep the cache small.
          while (bufferCacheRef.current.size > 8) {
            const oldest = bufferCacheRef.current
              .keys()
              .next().value;
            if (oldest === undefined) break;
            bufferCacheRef.current.delete(oldest);
          }
        }
        return buffer;
      } catch {
        return null;
      } finally {
        bufferLoadsRef.current.delete(target.id);
      }
    })();
    bufferLoadsRef.current.set(target.id, load);
    return load;
  };

  // Preload the round's clip so the first press is instant.
  useEffect(() => {
    if (song && phase === 'guess') void ensureBuffer(song);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song, phase]);

  const stopClipSource = () => {
    const s = sourceRef.current;
    sourceRef.current = null;
    sessionRef.current = null;
    if (s) {
      try {
        s.onended = null;
        s.stop();
      } catch {
        /* already stopped */
      }
      try {
        s.disconnect();
      } catch {
        /* noop */
      }
    }
  };

  const spawnSource = (
    buffer: AudioBuffer,
    fromPos: number,
    capTotal: number
  ) => {
    const ctx = ctxRef.current;
    if (!ctx || !song) return;
    stopClipSource();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const clipStartPos = clipStartRef.current;
    const endPos = clipStartPos + capTotal;
    source.onended = () => {
      if (sourceRef.current === source) {
        sourceRef.current = null;
        sessionRef.current = null;
        setPlayhead(endPos);
        setIsPlaying(false);
      }
    };
    sourceRef.current = source;
    sessionRef.current = {
      songId: song.id,
      clipStart: clipStartPos,
      startedAt: ctx.currentTime,
      offset: fromPos,
      capTotal,
    };
    source.start(0, fromPos, Math.max(0.01, endPos - fromPos));
  };

  const startWebClip = (buffer: AudioBuffer) => {
    if (!song) return;
    if (audioRef.current) audioRef.current.pause();
    const startAt = Math.max(0, previewOnset(song.id) - 0.02);
    setClipStart(startAt);
    clipStartRef.current = startAt;
    setPlayhead(startAt);
    spawnSource(buffer, startAt, capRef.current);
    setIsPlaying(true);
    // Stall watchdog (Mark hit this in the Weezer game too,
    // Dec 21, 2026): the context is created when the round is
    // dealt — outside a press — and can sit suspended, so the
    // source schedules on a clock that never advances and the
    // song is silent, +1s extensions included. If the clock
    // hasn't moved shortly after starting, retry resume once,
    // then fall back to the element player for this press.
    const session = sessionRef.current;
    const wctx = ctxRef.current;
    if (session && wctx) {
      const t0 = wctx.currentTime;
      window.setTimeout(() => {
        if (sessionRef.current !== session) return;
        const c = ctxRef.current;
        if (!c) return;
        if (c.state === 'running' && c.currentTime > t0 + 0.03)
          return;
        try {
          const r = c.resume() as unknown as
            | Promise<void>
            | undefined;
          if (r) r.catch(() => undefined);
        } catch {
          /* resume is best-effort */
        }
        window.setTimeout(() => {
          if (sessionRef.current !== session) return;
          const c2 = ctxRef.current;
          if (!c2) return;
          if (c2.state === 'running' && c2.currentTime > t0 + 0.03)
            return;
          stopClipSource();
          setIsPlaying(false);
          void playViaElement();
        }, 250);
      }, 300);
    }
  };

  const togglePlay = async () => {
    if (!song) return;
    if (isPlaying) {
      stopAudio();
      return;
    }
    if (firstPlayAtRef.current === null) {
      firstPlayAtRef.current = Date.now();
    }
    window.dispatchEvent(new Event('kill-all-audio'));
    const seq = ++playSeqRef.current;
    // An "interrupted" context (iOS: calls, Siri, switching
    // apps) never recovers in place — drop it so this press
    // builds a fresh one.
    if (
      ctxRef.current &&
      (ctxRef.current.state as string) === 'interrupted'
    ) {
      stopClipSource();
      ctxRef.current = null;
    }
    const ctx = getCtx();
    if (ctx) {
      // The playback context is first created here, inside
      // the press, so it starts running. If it still isn't,
      // give the resume a brief moment before scheduling.
      if (ctx.state !== 'running') {
        try {
          await Promise.race([
            ctx.resume(),
            new Promise((r) => window.setTimeout(r, 350)),
          ]);
        } catch {
          /* resume is best-effort */
        }
      }
      const buffer = await ensureBuffer(song);
      // Stopped or superseded while the buffer loaded.
      if (playSeqRef.current !== seq) return;
      if (buffer) {
        startWebClip(buffer);
        return;
      }
    }
    await playViaElement();
  };

  const playViaElement = async () => {
    if (!song) return;
    const url = PREVIEW_MAP[song.id]?.previewUrl;
    if (!url) return;
    window.dispatchEvent(new Event('kill-all-audio'));
    // Fresh element on every press: a replayed element keeps its old
    // playhead until the rewind seek lands, so the cap check would kill
    // the replay instantly. A new element always starts at 0.
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audioUrlRef.current = url;
    const seq = ++playSeqRef.current;
    // Watchdog (Dec 21, 2026): bound to THIS element from the
    // moment it exists. Mashing play could orphan an element —
    // a superseded element whose play() promise resolved late
    // started audible with nothing watching it, and could run
    // past the cap or even to the end of the preview. The
    // watchdog pauses any element that is no longer current,
    // and hard-caps the current one off its own clock.
    if (watchdogRef.current !== null) {
      window.clearInterval(watchdogRef.current);
    }
    const wid = window.setInterval(() => {
      if (audioRef.current !== audio) {
        if (!audio.paused) audio.pause();
        window.clearInterval(wid);
        if (watchdogRef.current === wid) watchdogRef.current = null;
        return;
      }
      if (audio.ended) {
        window.clearInterval(wid);
        if (watchdogRef.current === wid) watchdogRef.current = null;
        return;
      }
      if (
        !audio.paused &&
        audio.currentTime >= clipStartRef.current + capRef.current
      ) {
        audio.pause();
        setPlayhead(clipStartRef.current + capRef.current);
        setIsPlaying(false);
        window.clearInterval(wid);
        if (watchdogRef.current === wid) watchdogRef.current = null;
      }
    }, 25);
    watchdogRef.current = wid;
    audio.onended = () => {
      if (audioRef.current === audio) setIsPlaying(false);
    };
    // Start where the sound starts (20ms of pad so the attack
    // isn't clipped), never at the file's dead air.
    const startAt = Math.max(0, previewOnset(song.id) - 0.02);
    setClipStart(startAt);
    clipStartRef.current = startAt;
    const seekToStart = () => {
      try {
        audio.currentTime = startAt;
      } catch {
        /* metadata not ready — the listener below retries */
      }
    };
    audio.addEventListener('loadedmetadata', seekToStart, {
      once: true,
    });
    seekToStart();
    setPlayhead(startAt);
    try {
      await audio.play();
      if (playSeqRef.current !== seq || audioRef.current !== audio) {
        // Superseded while play() was in flight: this element
        // may still start audibly — kill it ourselves.
        try {
          audio.pause();
        } catch {
          /* noop */
        }
      }
      if (playSeqRef.current === seq && audioRef.current === audio) {
        setIsPlaying(true);
        // Precise cap stop (Mark, Dec 20, 2026): the 40ms
        // polling interval alone let the FIRST play of a
        // clip overrun — it only starts once React commits
        // the playing state, and it quantizes to 40ms on a
        // 100ms clip. This timer is anchored to the audio
        // clock the moment playback starts, and re-checks
        // the CURRENT cap when it fires, so unlocking more
        // mid-play still extends instead of cutting.
        const tick = () => {
          if (audioRef.current !== audio || audio.paused) return;
          const capAt = clipStartRef.current + capRef.current;
          const remainingMs = (capAt - audio.currentTime) * 1000;
          if (remainingMs <= 4) {
            audio.pause();
            setPlayhead(capAt);
            setIsPlaying(false);
            capTimerRef.current = null;
          } else {
            capTimerRef.current = window.setTimeout(
              tick,
              remainingMs
            );
          }
        };
        if (capTimerRef.current !== null) {
          window.clearTimeout(capTimerRef.current);
        }
        const firstMs = Math.max(
          0,
          (clipStartRef.current +
            capRef.current -
            audio.currentTime) *
            1000
        );
        capTimerRef.current = window.setTimeout(tick, firstMs);
      }
    } catch {
      /* preview failed to load — stay silent */
    }
  };

  const unlockStep = (idx: number) => {
    if (idx <= stepIdx) return;
    setStepIdx(idx);
    setExtraSec(0);
  };

  const extendClip = () => {
    setExtraSec((prev) => Math.min(30 - step.seconds, prev + 1));
  };

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return FULL_SONG_POOL.filter((s) =>
      s.title.toLowerCase().includes(q)
    )
      .sort((a, b) => a.title.localeCompare(b.title))
      .slice(0, 10);
  }, [query]);

  const handleGuess = (guess: Song) => {
    if (!song || phase !== 'guess') return;
    if (wrongIds.includes(guess.id)) return;
    if (guess.id === song.id) {
      stopAudio();
      playReveal(song);
      const speed =
        firstPlayAtRef.current === null
          ? 0
          : Math.max(
              0,
              4 * (1 - (Date.now() - firstPlayAtRef.current) / 20000)
            );
      setResults((prev) => [
        ...prev,
        {
          song,
          clipLabel: fmtClipLen(clipLen),
          clipSeconds: clipLen,
          points: currentPoints,
          correct: true,
          speed,
        },
      ]);
      setPhase('reveal');
    } else {
      setWrongIds((prev) => [...prev, guess.id]);
      setWrongTotal((prev) => prev + 1);
    }
  };

  const handleSkip = () => {
    if (!song || phase !== 'guess') return;
    stopAudio();
    playReveal(song);
    setResults((prev) => [
      ...prev,
      {
        song,
        clipLabel: fmtClipLen(clipLen),
        clipSeconds: clipLen,
        points: 0,
        correct: false,
      },
    ]);
    setPhase('reveal');
  };

  // Leaving the game mid-song (app switch, tab switch —
  // the Spotify lookup trip): the clip stops. On return,
  // the first time is a warning; after that the song is
  // voided as a skip. Leaving during the reveal costs
  // nothing — the song is already scored.
  useEffect(() => {
    try {
      leaveWarnedRef.current =
        window.localStorage.getItem(LEAVE_WARN_KEY) === '1';
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (phaseRef.current === 'guess') {
          leftMidSongRef.current = true;
          stopAudio();
        }
        return;
      }
      if (!leftMidSongRef.current) return;
      leftMidSongRef.current = false;
      if (phaseRef.current !== 'guess' || !song) return;
      if (!leaveWarnedRef.current) {
        leaveWarnedRef.current = true;
        try {
          window.localStorage.setItem(LEAVE_WARN_KEY, '1');
        } catch {
          /* storage unavailable */
        }
        setLeaveWarn(true);
        return;
      }
      stopAudio();
      playReveal(song);
      setResults((prev) => [
        ...prev,
        {
          song,
          clipLabel: fmtClipLen(clipLen),
          clipSeconds: clipLen,
          points: 0,
          correct: false,
          leftMidSong: true,
        },
      ]);
      setPhase('reveal');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () =>
      document.removeEventListener('visibilitychange', onVisibility);
  });

  const handleNext = () => {
    stopAudio();
    firstPlayAtRef.current = null;
    setQuery('');
    setWrongIds([]);
    setStepIdx(0);
    setExtraSec(0);
    setPlayhead(0);
    if (roundIdx >= runSongs.length - 1) {
      setPhase('summary');
    } else {
      setRoundIdx((prev) => prev + 1);
      setPhase('guess');
    }
  };

  const startRun = (
    nextMode: 'free' | 'daily' | 'challenge',
    challengeSongs?: Song[]
  ) => {
    if (phase === 'start') pushSubEntry();
    stopAudio();
    requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ block: 'start' });
      window.scrollTo({ top: 0 });
    });
    const day = localDay();
    setMode(nextMode);
    setRunDay(day);
    setActiveChallenge(
      nextMode === 'challenge' ? incomingChallenge : null
    );
    if (nextMode === 'daily') {
      const saved = loadDailyProgress(day);
      if (saved) {
        setRunSongs(buildDailyRun(day));
        setRoundIdx(saved.roundIdx);
        setResults(
          saved.results.flatMap((r) => {
            const s = FULL_SONG_POOL.find((x) => x.id === r.songId);
            return s
              ? [
                  {
                    song: s,
                    clipLabel: r.clipLabel,
                    clipSeconds: r.clipSeconds,
                    points: r.points,
                    correct: r.correct,
                    speed: r.speed,
                  },
                ]
              : [];
          })
        );
        setWrongTotal(saved.wrongTotal);
        setWrongIds(saved.wrongIds);
        setStepIdx(saved.stepIdx);
        setExtraSec(saved.extraSec);
        setQuery('');
        setPlayhead(0);
        setSubmitted(false);
        setPhase(saved.phase);
        return;
      }
    }
    firstPlayAtRef.current = null;
    setRunSongs(
      nextMode === 'daily'
        ? buildDailyRun(day)
        : nextMode === 'challenge' && challengeSongs
          ? challengeSongs
          : buildRun()
    );
    setRoundIdx(0);
    setResults([]);
    setWrongTotal(0);
    setWrongIds([]);
    setStepIdx(0);
    setExtraSec(0);
    setQuery('');
    setPlayhead(0);
    setSubmitted(false);
    setPhase('guess');
  };

  const pressPlay = (
    nextMode: 'free' | 'daily' | 'challenge',
    challengeSongs?: Song[]
  ) => {
    setPlayPressed(true);
    window.setTimeout(() => setPlayPressed(false), 420);
    // Scores need an account owner from the first song —
    // the same invisible guest session the sort mints on its
    // first edit. One attempt per page load, silent on failure.
    ensureGuestSession();
    startRun(nextMode, challengeSongs);
  };

  const handleStart = () => pressPlay('free');
  const handleStartDaily = () => pressPlay('daily');
  const handleStartChallenge = () => {
    if (!incomingChallenge) return;
    const songs = incomingChallenge.songs.flatMap((id) => {
      const s = FULL_SONG_POOL.find((x) => x.id === id);
      return s ? [s] : [];
    });
    if (songs.length !== 5) return;
    pressPlay('challenge', songs);
  };

  const handlePlayAgain = () => {
    startRun('free');
  };

  const openBoard = (from: 'start' | 'summary') => {
    if (phase === 'start') pushSubEntry();
    stopAudio();
    setBoardReturn(from);
    setBoardView(
      from === 'summary' && mode !== 'daily' ? 'alltime' : 'today'
    );
    setPhase('board');
  };

  const exit = () => {
    stopAudio();
    navigateTo('dashboard');
  };

  // The in-game ✕ goes back to the game's start screen, not
  // out of the game (Mark, Dec 20, 2026). startRun resets
  // every run state when a new game is pressed, so landing
  // on 'start' is the whole reset.
  // SUB-HISTORY (Mark, Dec 20, 2026): the app's history stack
  // knows steps, not the game's screens, so one back-swipe
  // from a run or the results left the game entirely. The
  // game now pushes ONE entry of its own when a run or the
  // board opens from the start screen; a back press inside
  // the game consumes it and lands on the start screen, and
  // the next back leaves the game through the app's stack —
  // one page at a time. The app's popstate listener ignores
  // the foreign marker; this listener ignores everything
  // while no sub-entry is live.
  const subEntryRef = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const boardReturnRef = useRef(boardReturn);
  boardReturnRef.current = boardReturn;
  const pushSubEntry = () => {
    if (subEntryRef.current) return;
    try {
      window.history.pushState(
        { songlessSub: true },
        '',
        window.location.href
      );
      subEntryRef.current = true;
    } catch {
      /* history unavailable — back just leaves, as before */
    }
  };
  useEffect(() => {
    const onPopState = () => {
      if (!subEntryRef.current) return;
      const ph = phaseRef.current;
      if (ph === 'guess' || ph === 'reveal' || ph === 'summary') {
        subEntryRef.current = false;
        stopAudio();
        setQuery('');
        setPhase('start');
      } else if (ph === 'board') {
        const back = boardReturnRef.current;
        setPhase(back);
        if (back === 'start') subEntryRef.current = false;
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exitToStart = () => {
    // Bailing mid-run counts (Mark, Dec 21, 2026): once a
    // song is scored, leaving a free-play or challenge run
    // records the score so far — but the player is warned
    // and confirms first. The Daily is exempt: leaving just
    // parks the attempt, resumable, nothing recorded.
    if (
      (phase === 'guess' || phase === 'reveal') &&
      mode !== 'daily' &&
      results.length > 0 &&
      !submitted
    ) {
      setConfirmBail(true);
      return;
    }
    exitToStartNow();
  };

  const exitToStartNow = () => {
    // When the game owns the top history entry, leaving via
    // the ✕ consumes it through history.back() so the stack
    // and the screen never disagree; the popstate listener
    // performs the landing.
    if (subEntryRef.current) {
      window.history.back();
      return;
    }
    stopAudio();
    setQuery('');
    setPhase('start');
  };

  // The confirmed bail: submit the partial run exactly like
  // a finished one (all-time aggregates — best, low, average),
  // then leave.
  const confirmBailEnd = () => {
    setConfirmBail(false);
    setSubmitted(true);
    noteLocalSonglessRun();
    void (async () => {
      let uid = userId;
      if (!uid) {
        try {
          const { data } = await supabase.auth.getSession();
          uid = data.session?.user.id ?? null;
        } catch {
          uid = null;
        }
      }
      if (!uid) return;
      await submitSonglessRun(uid, score);
      const own = await fetchOwnSonglessBest(uid);
      if (own) setOwnScore(own);
    })();
    exitToStartNow();
  };

  // The board's exits: back to the summary keeps the run's
  // sub-entry (the run is still the page below); back to the
  // start screen goes through exitToStart.
  const leaveBoard = () => {
    if (boardReturn === 'summary') {
      setPhase('summary');
    } else {
      exitToStart();
    }
  };

  // Sharing (Mark, Dec 20, 2026): the game, today's
  // challenge, and a finished score all share the game's
  // deep link — the app's ?step= handling lands a visitor
  // straight on the game. Native share sheet where the
  // device offers one; clipboard with a "Link copied"
  // confirmation everywhere else.
  const shareOut = async (
    key: string,
    card:
      | 'songless_game'
      | 'songless_daily'
      | 'songless_score'
      | 'songless_challenge',
    text: string,
    url = 'https://rankingweezer.com/mynameis'
  ) => {
    trackAnalytics('share_initiated', { card });
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ text, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopiedShare(key);
      window.setTimeout(
        () => setCopiedShare((c) => (c === key ? null : c)),
        2500
      );
    } catch {
      /* clipboard unavailable — nothing more to do */
    }
  };

  // Keep the search field visible above the keyboard
  // (Mark, Dec 20, 2026): once the keyboard's animation
  // settles, center the field in what's left of the screen.
  const handleSearchFocus = () => {
    const settle = () =>
      searchRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'end',
      });
    window.setTimeout(settle, 350);
    window.setTimeout(settle, 750);
  };

  const lastResult = results[results.length - 1];

  // The reveal card's reminder of the player's own ranking of
  // the song just played (Mark, Dec 20, 2026): their overall
  // position in getRankedSongs — the same ordering the rest of
  // the app counts by — plus the bucket. Unranked (including
  // Don't Know It, which getRankedSongs excludes) returns
  // ranked: false and the card turns it into a sorting prompt.
  const revealRank = useMemo(() => {
    if (!lastResult) return null;
    const ranked = getRankedSongs(masterList, triageMap);
    const idx = ranked.findIndex((s) => s.id === lastResult.song.id);
    if (idx < 0) return { ranked: false as const };
    return {
      ranked: true as const,
      position: idx + 1,
      bucket: triageMap[lastResult.song.id] as string,
    };
  }, [lastResult, masterList, triageMap]);

  return (
    <div
      ref={rootRef}
      className="-mx-6 -my-4 sm:-mx-6 sm:-my-6 lg:-mx-8 lg:-my-8"
    >
      <div
        className="min-h-full px-6 pb-24 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8"
        style={{
          backgroundColor: '#E9F4FC',
          backgroundImage:
            'radial-gradient(rgba(0,114,206,0.08) 1.2px, transparent 1.3px)',
          backgroundSize: '22px 22px',
        }}
      >
        {/* Game masthead (Mark, Dec 21, 2026 — picked from
            stills): a delineated ink band on every game
            screen. The back chevron lives inside it; the
            start screen is the game's home, so no chevron
            there. The name keeps its blank — a gold line
            where the name goes (Mark, Dec 21, 2026: the
            game is called My Name Is ___, not Jonas). */}
        <div className="-mx-6 -mt-4 mb-4 bg-[#0C1220] sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8">
          <div className="flex items-center gap-3 px-6 py-3 sm:px-6 lg:px-8">
            {phase !== 'start' && (
              <button
                type="button"
                aria-label="Back"
                onClick={
                  phase === 'board' ? leaveBoard : exitToStart
                }
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 active:scale-[0.98]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden
                >
                  <path d="M14.5 5.5 8 12l6.5 6.5" />
                </svg>
              </button>
            )}
            <p className="shrink-0 whitespace-nowrap text-[21px] font-black leading-none tracking-tight text-white">
              My Name Is{' '}
              <span className="relative inline-block pb-[6px]">
                <span className="sr-only">___</span>
                <span className="inline-block w-[64px]" aria-hidden />
                <span
                  className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#FFC72C]"
                  aria-hidden
                />
              </span>
            </p>
            <div
              className="ml-auto flex h-7 min-w-0 flex-1 items-end justify-end gap-[2px] overflow-hidden"
              aria-hidden
            >
              {HEADER_BARS.map((h, i) => (
                <span
                  key={i}
                  className="w-[3px] rounded-full"
                  style={{
                    height: `${h}px`,
                    background:
                      'linear-gradient(to top, #FFAA28, #35B6FF)',
                  }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="mx-auto w-full max-w-xl space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {(phase === 'guess' || phase === 'reveal') && (
            <div className="flex justify-center">
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest ${
                  mode === 'daily'
                    ? 'bg-[#FFC72C] text-[#0C1220]'
                    : mode === 'challenge'
                      ? 'bg-[#0072CE] text-white'
                      : 'bg-white text-[#3D4A63] shadow-[0_2px_8px_rgba(12,18,32,0.08)]'
                }`}
              >
                {mode === 'daily'
                  ? `Daily Challenge #${dailyEdition(runDay)} · ${dailyDateLabel(runDay)}`
                  : mode === 'challenge'
                    ? 'Challenge'
                    : 'Free Play'}
              </span>
            </div>
          )}

          {confirmBail && (
            <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-4 pb-10 sm:items-center">
              <div
                className={`w-full max-w-sm rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
              >
                <p className="text-[19px] font-black text-[#0C1220]">
                  End this run?
                </p>
                <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-[#3D4A63]">
                  Your score so far is{' '}
                  <span className="font-black tabular-nums text-[#0C1220]">
                    {score.toLocaleString()}
                  </span>{' '}
                  — it&rsquo;ll count on the leaderboard, just like
                  a finished run.
                </p>
                <div className="mt-4 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmBail(false)}
                    className="flex-1 cursor-pointer rounded-full border-[1.5px] border-slate-200 bg-white px-4 py-3 text-[15px] font-black text-[#0C1220] transition hover:bg-slate-50 active:scale-[0.98]"
                  >
                    Keep playing
                  </button>
                  <button
                    type="button"
                    onClick={confirmBailEnd}
                    className="flex-1 cursor-pointer rounded-full bg-[#FFC72C] px-4 py-3 text-[15px] font-black text-[#0C1220] transition hover:-translate-y-0.5 active:translate-y-0"
                  >
                    End run
                  </button>
                </div>
              </div>
            </div>
          )}
          {leaveWarn && (
            <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-4 pb-10 sm:items-center">
              <div
                className={`w-full max-w-sm rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
              >
                <p className="text-[19px] font-black text-[#0C1220]">
                  No looking it up
                </p>
                <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-[#3D4A63]">
                  You left the game mid-song. This one&rsquo;s a
                  warning — leave mid-song again and that song
                  counts as a skip.
                </p>
                <button
                  type="button"
                  onClick={() => setLeaveWarn(false)}
                  className="mt-4 w-full cursor-pointer rounded-full bg-[#FFC72C] px-4 py-3 text-[15px] font-black text-[#0C1220] transition hover:-translate-y-0.5 active:translate-y-0"
                >
                  Got it
                </button>
              </div>
            </div>
          )}
          {phase === 'start' && (
            <div className="space-y-4">
              <div
                className={`rounded-2xl bg-[#0C1220] p-5 ${CARD_SHADOW}`}
              >
                <p className="text-center text-[13px] font-black uppercase tracking-[0.14em] text-[#FFC72C]">
                  How well do you know Weezer?
                </p>
                <p className="mt-2 text-center text-[15px] font-bold text-[#94B2CD]">
                  Five songs a play. The less you hear, the more
                  it&rsquo;s worth.
                </p>
                {/* The wave panel: dense gradient bars whose
                    heights trace the Flying W. They grow in on
                    mount; the panel pulses when Play is hit. */}
                <div
                  className={`mt-5 flex h-28 items-center gap-[2px] rounded-[14px] bg-[#131830] px-4 transition-transform duration-300 ${
                    playPressed ? 'scale-[1.03]' : ''
                  }`}
                  aria-hidden
                >
                  {GRADIENT_BARS.map((h, i) => (
                    <span
                      key={i}
                      className="songless-wave-bar flex-1 rounded-full"
                      style={{
                        height: `${h}px`,
                        background:
                          'linear-gradient(to top, #FFAA28, #35B6FF)',
                        animationDelay: `${-((i * 137) % 1500)}ms`,
                        animationDuration: `${1.25 + (i % 5) * 0.14}s`,
                      }}
                    />
                  ))}
                </div>
                <div className="mt-5 text-center text-[29px] font-black leading-none text-white">
                  0.1 SECONDS
                </div>
                <p className="mt-1.5 text-center text-[15px] font-bold text-[#94B2CD]">
                  That&rsquo;s all you get to start.
                </p>
                {ownScore !== null && ownScore.bestScore > 0 && (
                  <div className="mt-5 border-t border-white/10 pt-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-[11px] font-black uppercase tracking-widest text-[#94B2CD]">
                          Personal best
                        </div>
                        <div className="mt-1 text-[30px] font-black leading-none tabular-nums text-white">
                          {ownScore.bestScore.toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-black uppercase tracking-widest text-[#94B2CD]">
                          Games played
                        </div>
                        <div className="mt-1 text-[30px] font-black leading-none tabular-nums text-white">
                          {ownScore.runs}
                        </div>
                      </div>
                    </div>
                    {dailyMine !== null &&
                      dailyMine.days.length > 0 && (
                        <div className="mt-4 grid grid-cols-3">
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-widest text-[#94B2CD]">
                              Daily wins
                            </div>
                            <div className="mt-1 text-2xl font-black leading-none tabular-nums text-white">
                              {dailyMine.wins}
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-[10px] font-black uppercase tracking-widest text-[#94B2CD]">
                              Avg finish
                            </div>
                            <div className="mt-1 text-2xl font-black leading-none tabular-nums text-white">
                              {dailyMine.avgRank !== null
                                ? dailyMine.avgRank.toFixed(1)
                                : '—'}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] font-black uppercase tracking-widest text-[#94B2CD]">
                              Day streak
                            </div>
                            <div className="mt-1 text-2xl font-black leading-none tabular-nums text-white">
                              {dailyStreak(
                                dailyMine.days,
                                localDay()
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </div>
              {incomingChallenge && (
                <div
                  className={`w-full rounded-2xl bg-white p-4 ${CARD_SHADOW}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-[17px] font-black text-[#0C1220]">
                      {incomingChallenge.name} challenged you
                    </span>
                    <span className="shrink-0 text-[17px] font-black tabular-nums text-[#0072CE]">
                      {incomingChallenge.score.toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-[#3D4A63]">
                    The same five songs they played. Beat their
                    score.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartChallenge}
                    className="mt-3 w-full cursor-pointer rounded-full bg-[#0072CE] px-6 py-3 text-base font-black text-white transition hover:bg-blue-600 active:scale-[0.98]"
                  >
                    Play the challenge
                  </button>
                </div>
              )}
              <div
                className={`rounded-2xl bg-white p-5 ${CARD_SHADOW} space-y-4`}
              >
                <p className="text-center text-[11px] font-black uppercase tracking-[0.18em] text-[#3D4A63]">
                  Daily Challenge #{dailyEdition(localDay())} ·{' '}
                  {dailyDateLabel(localDay())}
                </p>
              {ownDaily === null ? (
                <button
                  type="button"
                  onClick={handleStartDaily}
                  className="w-full cursor-pointer whitespace-nowrap rounded-full bg-[#FFC72C] px-6 py-4 text-xl font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
                >
                  {resumableDaily
                    ? 'RESUME DAILY CHALLENGE'
                    : 'PLAY DAILY CHALLENGE'}
                </button>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0072CE] text-[15px] font-black text-white">
                        ✓
                      </span>
                      <span className="text-[17px] font-black text-[#0C1220]">
                        Daily Challenge
                      </span>
                    </span>
                    <span className="shrink-0 text-[17px] font-black tabular-nums text-[#0072CE]">
                      {ownDaily.toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 pl-[38px] text-[13px] font-medium text-[#3D4A63]">
                    {dailyRank === 1 ? (
                      <span className="font-black text-[#0C1220]">
                        You&rsquo;re leading today.
                      </span>
                    ) : dailyRank !== null && dailyRank > 1 ? (
                      <>You&rsquo;re #{dailyRank} today.</>
                    ) : (
                      'Done for today.'
                    )}
                  </p>
                </div>
              )}
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-3.5">
                {dailyTop &&
                !(
                  ownDaily !== null && ownDaily >= dailyTop.score
                ) ? (
                  <p className="whitespace-nowrap text-[13px] font-medium text-[#3D4A63]">
                    Today&rsquo;s high score:{' '}
                    <span className="font-black tabular-nums text-[#0C1220]">
                      {dailyTop.score.toLocaleString()}
                    </span>
                  </p>
                ) : (
                  <span aria-hidden />
                )}
                <button
                  type="button"
                  onClick={() =>
                    void shareOut(
                      'daily',
                      'songless_daily',
                      ownDaily !== null
                        ? `I scored ${ownDaily.toLocaleString()} on Daily Challenge #${dailyEdition(localDay())} · ${dailyDateLabel(localDay())} of My Name Is ___. Think you can beat it?`
                        : `Daily Challenge #${dailyEdition(localDay())} · ${dailyDateLabel(localDay())} is up on My Name Is ___ — same five songs for everyone. How many can you name?`
                    )
                  }
                  className="shrink-0 cursor-pointer whitespace-nowrap py-1 text-[13px] font-black text-[#0072CE] transition hover:text-[#0C1220] active:scale-[0.98]"
                >
                  {copiedShare === 'daily'
                    ? 'Link copied'
                    : 'Challenge a friend →'}
                </button>
              </div>
                {ownDaily === null ? (
                  <button
                    type="button"
                    onClick={handleStart}
                    className="w-full cursor-pointer rounded-full border-[1.5px] border-slate-200 bg-white px-6 py-3.5 text-base font-black text-[#0C1220] transition hover:bg-slate-50 active:scale-[0.98]"
                  >
                    Play a Random Game
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStart}
                    className="w-full cursor-pointer rounded-full bg-[#FFC72C] px-6 py-4 text-xl font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
                  >
                    PLAY A RANDOM GAME
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => openBoard('start')}
                className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 text-left ${CARD_SHADOW} transition hover:bg-slate-50 active:scale-[0.98]`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-[17px] font-black text-[#0C1220]">
                      Leaderboard
                    </span>
                    <span className="shrink-0 rounded-full bg-[#E9F4FC] px-2 py-1 text-[10px] font-black uppercase tracking-widest text-[#0072CE]">
                      All-Time High Scores
                    </span>
                  </span>
                  {eliteTop.length > 0 && (
                    <span className="mt-3 block border-t border-slate-100">
                      {eliteTop.map((row, i) => (
                        <span
                          key={row.username}
                          className="flex items-center justify-between gap-3 pt-2.5"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="w-6 shrink-0 text-center text-[15px] font-bold tabular-nums text-[#3D4A63]">
                              {i + 1}
                            </span>
                            <span className="truncate text-[15px] font-semibold text-[#0C1220]">
                              @{row.username}
                            </span>
                          </span>
                          <span className="shrink-0 text-[15px] font-bold tabular-nums text-[#0C1220]">
                            {row.best.toLocaleString()}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </button>
            </div>
          )}

          {(phase === 'guess' || phase === 'reveal') && song && (
            <>
              {/* Round progress */}
              <div>
                <p className="text-center text-[13px] font-bold uppercase tracking-[0.18em] text-[#3D4A63]">
                  Song {roundIdx + 1} of {runSongs.length}
                </p>
                <div className="mt-2.5 flex gap-2">
                  {runSongs.map((s, i) => (
                    <span
                      key={s.id}
                      className={`h-3 flex-1 rounded-full ${
                        i < roundIdx
                          ? 'bg-[#0072CE]'
                          : i === roundIdx
                            ? 'bg-[#FFC72C]'
                            : 'bg-slate-300'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-baseline justify-between text-[13px] font-medium text-[#3D4A63]">
                <span>
                  Your score •{' '}
                  <span className="font-bold tabular-nums text-[#0C1220]">
                    {score.toLocaleString()}
                  </span>
                </span>
                {mode === 'challenge' && activeChallenge ? (
                  <span>
                    To beat •{' '}
                    <span className="font-bold tabular-nums text-[#0C1220]">
                      {activeChallenge.score.toLocaleString()}
                    </span>
                  </span>
                ) : (
                  dailyTop && (
                    <span>
                      Today&rsquo;s high score •{' '}
                      <span className="font-bold tabular-nums text-[#0C1220]">
                        {dailyTop.score.toLocaleString()}
                      </span>
                    </span>
                  )
                )}
              </div>

              {phase === 'guess' && (
                <div
                  className={`rounded-2xl bg-[#0C1220] p-5 ${CARD_SHADOW} space-y-5`}
                >
                  {/* Play row: a wide pill that names the clip
                      length, plus the +1s extension (Mark, Dec
                      20, 2026, from the Songless layout). */}
                  <div className="flex items-stretch gap-2.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={
                        isPlaying
                          ? 'Pause clip'
                          : `Play ${fmtClipLen(clipLen)} clip`
                      }
                      className={`flex h-14 flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-full text-lg font-black transition-all active:scale-[0.98] ${
                        isPlaying
                          ? 'bg-[#FFC72C] text-[#0C1220]'
                          : 'bg-[#0072CE] text-white'
                      } ${CARD_SHADOW}`}
                    >
                      {isPlaying ? (
                        <svg
                          viewBox="0 0 24 24"
                          className="h-6 w-6"
                          fill="currentColor"
                          aria-hidden
                        >
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg
                          viewBox="0 0 24 24"
                          className="h-6 w-6"
                          fill="currentColor"
                          aria-hidden
                        >
                          <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                        </svg>
                      )}
                      {isPlaying ? 'Playing' : `Play ${fmtClipLen(clipLen)}`}
                    </button>
                    <button
                      type="button"
                      onClick={extendClip}
                      disabled={clipLen >= 30}
                      aria-label="Hear one more second"
                      className="h-14 shrink-0 cursor-pointer rounded-full border-2 border-white/20 px-5 text-base font-black text-white transition hover:bg-white/10 active:scale-[0.98] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      + 1s
                    </button>
                  </div>
                  <div>
                    <div className="text-[26px] font-black leading-none tabular-nums text-white">
                      {currentPoints.toLocaleString()}
                      <span className="ml-1.5 text-sm font-black text-[#94B2CD]">
                        pts
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-[width] duration-100"
                        style={{
                          background:
                            'linear-gradient(90deg, #FFAA28, #35B6FF)',
                          width: `${Math.min(
                            100,
                            (Math.max(0, playhead - clipStart) / 30) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] font-bold tabular-nums text-[#94B2CD]">
                      <span>
                        {Math.max(0, playhead - clipStart).toFixed(1)}s
                      </span>
                      <span>30s</span>
                    </div>
                  </div>

                  {/* Unlock steps */}
                  <div className="grid grid-cols-6 gap-1.5">
                    {CLIP_STEPS.map((s, i) => {
                      const unlocked = i <= stepIdx;
                      const current = i === stepIdx;
                      return (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => unlockStep(i)}
                          disabled={unlocked}
                          className={`rounded-xl px-1 py-2 text-center transition-all ${
                            current
                              ? 'bg-[#0072CE] text-white'
                              : unlocked
                                ? 'bg-white/15 text-white'
                                : 'cursor-pointer bg-white/5 text-[#94B2CD] hover:bg-white/10 active:scale-[0.98]'
                          }`}
                        >
                          <span className="block text-[13px] font-black tabular-nums leading-tight">
                            {s.label}
                          </span>
                          <span
                            className={`block text-[10px] font-bold tabular-nums leading-tight ${
                              current
                                ? 'text-[#D6EBFA]'
                                : 'text-[#94B2CD]'
                            }`}
                          >
                            {s.points.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Guess search — the matches float above
                      the field, bottom-anchored, so the
                      on-screen keyboard can never cover them
                      (Mark, Dec 20, 2026: the type-ahead sat
                      under the keyboard). */}
                  <div className="space-y-2">
                    <div className="relative">
                      <input
                        ref={searchRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onFocus={handleSearchFocus}
                        placeholder="Search the song title…"
                        aria-label="Search the song title"
                        className="w-full rounded-xl bg-white/10 py-3 pl-4 pr-11 text-base font-semibold text-white outline-none placeholder:text-[#94B2CD]/70 focus:ring-2 focus:ring-[#0072CE]"
                      />
                      {query && (
                        <button
                          type="button"
                          aria-label="Clear search"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setQuery('');
                            searchRef.current?.focus();
                          }}
                          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-sm font-bold text-white transition hover:bg-white/20 active:scale-[0.95]"
                        >
                          ✕
                        </button>
                      )}
                      {matches.length > 0 && (
                        <div className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#131830] shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
                          {matches.map((m) => {
                            const wrong = wrongIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                disabled={wrong}
                                onClick={() => handleGuess(m)}
                                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[15px] font-semibold transition ${
                                  wrong
                                    ? 'bg-rose-500/10 text-rose-300 line-through'
                                    : 'cursor-pointer text-white hover:bg-white/10 active:bg-white/10'
                                }`}
                              >
                                <span className="min-w-0">{m.title}</span>
                                <span className="shrink-0 text-xs font-bold text-[#94B2CD]">
                                  {m.album}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {wrongTotal > 0 && (
                      <div className="text-right text-xs font-black tabular-nums text-rose-400">
                        Wrong guesses −
                        {(WRONG_GUESS_COST * wrongIds.length).toLocaleString()}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSkip}
                    className="w-full cursor-pointer rounded-xl bg-white/5 py-3 text-sm font-black text-[#94B2CD] transition hover:bg-white/10 active:scale-[0.98]"
                  >
                    Skip
                  </button>
                </div>
              )}

              {phase === 'reveal' && lastResult && (
                <div
                  className={`rounded-2xl bg-white p-5 ${CARD_SHADOW} space-y-4`}
                >
                  <div className="flex items-center gap-4">
                    {coverFor(lastResult.song) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverFor(lastResult.song) ?? ''}
                        alt=""
                        className="h-20 w-20 shrink-0 rounded-2xl object-cover shadow-[0_14px_30px_rgba(12,18,32,0.08)]"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-lg font-black leading-tight text-[#0C1220]">
                        {lastResult.song.title}
                      </div>
                      <span
                        className="mt-1.5 inline-block rounded-full px-2.5 py-1 text-[11px] font-black"
                        style={{
                          backgroundColor: getAlbumTheme(lastResult.song).bg,
                          color: getAlbumTheme(lastResult.song).text,
                        }}
                      >
                        {lastResult.song.album}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={toggleReveal}
                      aria-label={
                        revealPlaying ? 'Pause the song' : 'Play the song'
                      }
                      className={`ml-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all active:scale-[0.95] ${
                        revealPlaying
                          ? 'bg-[#FFC72C] text-[#0C1220]'
                          : 'bg-[#0072CE] text-white'
                      } ${CARD_SHADOW}`}
                    >
                      {revealPlaying ? (
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5"
                          fill="currentColor"
                          aria-hidden
                        >
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5 translate-x-[1px]"
                          fill="currentColor"
                          aria-hidden
                        >
                          <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black tabular-nums text-[#3D4A63]">
                      {lastResult.correct
                        ? `${lastResult.clipLabel} clip`
                        : lastResult.leftMidSong
                          ? 'Left mid-song — skipped'
                          : 'Skipped'}
                    </span>
                    <span
                      className={`text-[22px] font-black tabular-nums ${
                        lastResult.correct
                          ? 'text-[#0072CE]'
                          : 'text-[#3D4A63]'
                      }`}
                    >
                      {lastResult.correct
                        ? `+${lastResult.points.toLocaleString()}`
                        : '0'}
                    </span>
                  </div>
                  {revealRank ? (
                    <div
                      className="relative overflow-hidden rounded-2xl"
                      style={{ backgroundColor: CARD_GRAY }}
                    >
                      <GhostCover cover={coverFor(lastResult.song)} />
                      {revealRank.ranked ? (
                        <div className="relative flex items-center gap-4 px-5 py-4">
                          <span className="text-[56px] font-black leading-none text-white">
                            #{revealRank.position}
                          </span>
                          <div>
                            <div className="text-lg font-black leading-tight text-white">
                              on your list
                            </div>
                            <span className="mt-1.5 inline-block rounded-full bg-[#FFC72C] px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-[#0C1220]">
                              {BUCKET_SHORT_LABEL[revealRank.bucket] ??
                                revealRank.bucket}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="relative flex items-center justify-between gap-3 px-5 py-5">
                          <span className="text-lg font-black leading-tight text-white">
                            Not on your list yet.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              stopAudio();
                              navigateTo('orientation');
                            }}
                            className="shrink-0 cursor-pointer rounded-full bg-[#FFC72C] px-4 py-2.5 text-sm font-black text-[#0C1220] transition active:scale-[0.98]"
                          >
                            Rank your songs →
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleNext}
                    className="w-full cursor-pointer rounded-full bg-[#FFC72C] px-6 py-3 text-base font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
                  >
                    {roundIdx >= runSongs.length - 1
                      ? 'See results'
                      : 'Next song →'}
                  </button>
                </div>
              )}
            </>
          )}

          {phase === 'summary' && (
            <>
            <div
              className={`rounded-2xl bg-white p-5 ${CARD_SHADOW} space-y-5`}
            >
              <div className="text-center">
                {mode === 'daily' && (
                  <span className="mb-2 inline-block rounded-full bg-[#E9F4FC] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#0072CE]">
                    Daily Challenge #{dailyEdition(runDay)}
                  </span>
                )}
                {mode === 'challenge' && (
                  <span className="mb-2 inline-block rounded-full bg-[#E9F4FC] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#0072CE]">
                    Challenge
                  </span>
                )}
                <div className="text-[13px] font-black uppercase tracking-widest text-[#3D4A63]">
                  Final score
                </div>
                <div className="mt-1 text-[40px] font-black leading-none tabular-nums text-[#0C1220]">
                  {score.toLocaleString()}
                  <span className="ml-2 text-base font-black text-[#3D4A63]">
                    / {MAX_SCORE.toLocaleString()}
                  </span>
                </div>
                {allNamed && hasClipSeconds && (
                  <div className="mt-3">
                    <span className="inline-block rounded-full bg-[#FFC72C] px-3.5 py-1.5 text-xs font-black tabular-nums text-[#0C1220]">
                      Named all 5 in {fmtSeconds(totalClipSeconds)} of
                      music
                    </span>
                  </div>
                )}
                {mode === 'challenge' && activeChallenge && (
                  <p className="mt-2 text-sm font-medium text-[#3D4A63]">
                    {activeChallenge.name} scored{' '}
                    <span className="font-black tabular-nums text-[#0C1220]">
                      {activeChallenge.score.toLocaleString()}
                    </span>
                    {' — '}
                    {score > activeChallenge.score ? (
                      <span className="font-black text-[#0072CE]">
                        you win by{' '}
                        {(
                          score - activeChallenge.score
                        ).toLocaleString()}
                        .
                      </span>
                    ) : score < activeChallenge.score ? (
                      <span className="font-black text-[#0C1220]">
                        they hold on by{' '}
                        {(
                          activeChallenge.score - score
                        ).toLocaleString()}
                        .
                      </span>
                    ) : (
                      <span className="font-black text-[#0C1220]">
                        dead even.
                      </span>
                    )}
                  </p>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {results.map((r) => (
                  <div
                    key={r.song.id}
                    className="flex items-center gap-3 py-2.5"
                  >
                    {coverFor(r.song) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverFor(r.song) ?? ''}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-bold text-[#0C1220]">
                        {r.song.title}
                      </div>
                      <div className="text-xs font-semibold text-[#3D4A63]">
                        {r.song.album}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-black tabular-nums text-[#0C1220]">
                        {r.correct ? r.points.toLocaleString() : '0'}
                      </div>
                      <div className="text-[11px] font-bold tabular-nums text-[#3D4A63]">
                        {r.correct ? `${r.clipLabel} clip` : 'Skipped'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {wrongTotal > 0 && (
                <div className="flex items-center justify-between text-sm font-black tabular-nums">
                  <span className="text-[#3D4A63]">
                    Wrong guesses × {wrongTotal}
                  </span>
                  <span className="text-rose-500">
                    −{(WRONG_GUESS_COST * wrongTotal).toLocaleString()}
                  </span>
                </div>
              )}
              {speedBonus > 0 && (
                <div className="flex items-center justify-between text-sm font-black tabular-nums">
                  <span className="text-[#3D4A63]">Speed bonus</span>
                  <span className="text-[#0072CE]">
                    +{speedBonus.toLocaleString()}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  void shareOut(
                    'score',
                    'songless_score',
                    mode === 'daily'
                      ? `I scored ${score.toLocaleString()} on Daily Challenge #${dailyEdition(runDay)} · ${dailyDateLabel(runDay)} of My Name Is ___. Think you can beat it?`
                      : speedBonus > 0
                        ? `I scored ${score.toLocaleString()} on My Name Is ___. Think you can beat it?`
                        : `I scored ${score.toLocaleString()} out of ${MAX_SCORE.toLocaleString()} on My Name Is ___. Think you can beat it?`
                  )
                }
                className="w-full cursor-pointer rounded-full bg-[#FFC72C] px-6 py-3 text-base font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                {copiedShare === 'score'
                  ? 'Link copied'
                  : 'Share your score'}
              </button>
              {mode !== 'daily' && (
                <button
                  type="button"
                  onClick={() => {
                    const name = userProfile?.username
                      ? `@${userProfile.username}`
                      : userProfile?.displayName || 'A friend';
                    const link = `https://rankingweezer.com/mynameis?challenge=${encodeRunChallenge(
                      {
                        songs: runSongs.map((s) => s.id),
                        score,
                        name,
                      }
                    )}`;
                    void shareOut(
                      'run',
                      'songless_challenge',
                      `I scored ${score.toLocaleString()} on My Name Is ___ — same five songs, same order. Beat it.`,
                      link
                    );
                  }}
                  className="w-full cursor-pointer rounded-full bg-[#0C1220] px-6 py-3 text-base font-black text-white shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
                >
                  {copiedShare === 'run'
                    ? 'Link copied'
                    : 'Challenge a friend to this run'}
                </button>
              )}
              <button
                type="button"
                onClick={handlePlayAgain}
                className="w-full cursor-pointer rounded-full bg-[#0072CE] px-6 py-3 text-base font-black text-white shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                Play again
              </button>
              <button
                type="button"
                onClick={() => openBoard('summary')}
                className="w-full cursor-pointer rounded-xl bg-slate-100 py-3 text-sm font-black text-[#3D4A63] transition hover:bg-slate-200 active:scale-[0.98]"
              >
                Leaderboard
              </button>
            </div>
            {/* The claim, at the score — the same card the
                trivia game mounts on its results screen, for
                a player with no username yet. It self-detects
                everyone else away. */}
            {!ownUsername && <ShellClaimCard />}
            </>
          )}

          {phase === 'board' && (
            <div className="space-y-3">
              <h2 className="px-1 text-2xl font-black text-[#0C1220]">
                Leaderboard
              </h2>
              <div className="flex rounded-full bg-slate-200/70 p-1">
                {(['today', 'alltime'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setBoardView(v)}
                    className={`flex-1 cursor-pointer rounded-full py-2 text-sm font-black transition ${
                      boardView === v
                        ? 'bg-white text-[#0C1220] shadow-[0_2px_8px_rgba(12,18,32,0.10)]'
                        : 'text-[#3D4A63]'
                    }`}
                  >
                    {v === 'today' ? 'Daily Challenge' : 'All-Time'}
                  </button>
                ))}
              </div>
              {(() => {
                const isToday = boardView === 'today';
                const viewRows = isToday ? dailyRows : boardRows;
                if (viewRows === null) {
                  return (
                    <div
                      className={`rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
                    >
                      <p className="text-sm font-bold text-[#3D4A63]">
                        Loading…
                      </p>
                    </div>
                  );
                }
                if (viewRows.length === 0) {
                  return (
                    <div
                      className={`rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
                    >
                      <p className="text-sm font-medium text-[#3D4A63]">
                        {isToday
                          ? 'No scores yet today.'
                          : 'No scores on the board yet.'}
                      </p>
                    </div>
                  );
                }
                const ownIdx =
                  ownUsername !== null
                    ? viewRows.findIndex(
                        (r) => r.username === ownUsername
                      )
                    : -1;
                const ownRow = ownIdx >= 0 ? viewRows[ownIdx] : null;
                // The player's card wears the haze of their
                // own #1 song — the reveal card's treatment.
                // No ranked songs yet -> plain ink.
                let topCover: string | null = null;
                if (ownRow) {
                  try {
                    const ranked = getRankedSongs(
                      masterList,
                      triageMap
                    );
                    if (ranked.length > 0)
                      topCover = coverFor(ranked[0]);
                  } catch {
                    topCover = null;
                  }
                }
                let prevPlain = false;
                return (
                  <>
                    {!ownRow && (
                      <div
                        className={`rounded-2xl bg-[#0C1220] p-5 ${CARD_SHADOW}`}
                      >
                        <div className="text-xl font-black text-white">
                          {isToday
                            ? "You haven't played today"
                            : "You haven't played yet"}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            isToday
                              ? startRun('daily')
                              : handleStart()
                          }
                          className="mt-3 cursor-pointer rounded-full bg-[#FFC72C] px-5 py-2.5 text-[15px] font-black text-[#0C1220] transition active:scale-[0.98]"
                        >
                          {isToday
                            ? 'Play the Daily Challenge'
                            : 'Play a Random Game'}
                        </button>
                        {isToday && (
                          <div className="mt-3 text-[13px] font-bold tabular-nums text-[#94B2CD]">
                            Closes in {closesLabel}
                          </div>
                        )}
                      </div>
                    )}
                    <div
                      className={`rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
                    >
                      {isToday && (
                        <div className="border-b border-slate-100 px-1 pb-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[17px] font-black text-[#0C1220]">
                              Daily Challenge #
                              {dailyEdition(localDay())}
                            </span>
                            <span className="shrink-0 text-sm font-bold text-[#3D4A63]">
                              {dailyDateLabel(localDay())}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[13px] font-bold text-[#3D4A63]">
                            {viewRows.length} played today
                          </div>
                        </div>
                      )}
                      <div>
                        {viewRows.map((row, i) => {
                          const rank = i + 1;
                          const isYou =
                            ownUsername !== null &&
                            row.username === ownUsername;
                          if (isYou) {
                            prevPlain = false;
                            return (
                              <div
                                key={row.username}
                                ref={ownCardRef}
                                className="relative my-2 overflow-hidden rounded-xl"
                                style={{
                                  backgroundColor: topCover
                                    ? CARD_GRAY
                                    : '#0C1220',
                                }}
                              >
                                {topCover && (
                                  <GhostCover cover={topCover} />
                                )}
                                <div className="relative flex items-center gap-4 px-4 py-4">
                                  <span className="w-14 shrink-0 text-center text-[64px] font-black leading-none text-white">
                                    {rank}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-black uppercase tracking-widest text-[#FFC72C]">
                                      You&rsquo;re #{rank}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-lg font-black leading-tight text-white">
                                      <span className="truncate">
                                        @{row.username}
                                      </span>
                                      {rank === 1 && <CrownIcon />}
                                    </div>
                                    <div className="text-[28px] font-black leading-tight tabular-nums text-[#FFC72C]">
                                      {row.bestScore.toLocaleString()}
                                    </div>
                                  </div>
                                </div>
                                {!isToday && (
                                  <div className="relative grid grid-cols-3 border-t border-white/15 px-4 py-3">
                                    <div>
                                      <div className="text-[9px] font-black uppercase tracking-widest text-[#94B2CD]">
                                        Lowest
                                      </div>
                                      <div className="mt-0.5 text-[15px] font-black tabular-nums text-white">
                                        {row.lowScore?.toLocaleString() ??
                                          '—'}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[9px] font-black uppercase tracking-widest text-[#94B2CD]">
                                        Average
                                      </div>
                                      <div className="mt-0.5 text-[15px] font-black tabular-nums text-white">
                                        {row.avgScore.toLocaleString()}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[9px] font-black uppercase tracking-widest text-[#94B2CD]">
                                        Plays
                                      </div>
                                      <div className="mt-0.5 text-[15px] font-black tabular-nums text-white">
                                        {row.runs}
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          }
                          const hairline = prevPlain;
                          prevPlain = true;
                          return (
                            <div
                              key={row.username}
                              className={`px-1 py-2.5 ${
                                hairline
                                  ? 'border-t border-slate-100'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <span className="w-11 shrink-0 text-center text-[22px] font-black leading-none tabular-nums text-[#0C1220]">
                                  {rank}
                                </span>
                                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-bold text-[#0C1220]">
                                  <span className="truncate">
                                    @{row.username}
                                  </span>
                                  {rank === 1 && <CrownIcon />}
                                </span>
                                <span className="shrink-0 text-[15px] font-black tabular-nums text-[#0072CE]">
                                  {row.bestScore.toLocaleString()}
                                </span>
                              </div>
                              {!isToday && (
                                <p className="mt-0.5 pl-14 text-xs font-medium tabular-nums text-[#3D4A63]">
                                  Low{' '}
                                  {row.lowScore?.toLocaleString() ??
                                    '—'}{' '}
                                  · Avg {row.avgScore.toLocaleString()}{' '}
                                  · {row.runs}{' '}
                                  {row.runs === 1 ? 'play' : 'plays'}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {ownRow && (
                      <>
                        {ownIdx > 0 && (
                          <p className="pt-1 text-center text-[15px] font-bold text-[#3D4A63]">
                            Think you can take the top spot?
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={handleStart}
                          className="w-full cursor-pointer rounded-full bg-[#FFC72C] px-6 py-3.5 text-lg font-black text-[#0C1220] shadow-[0_14px_30px_rgba(12,18,32,0.08)] transition-all hover:-translate-y-0.5 active:translate-y-0"
                        >
                          {boardReturn === 'summary'
                            ? 'Play Again'
                            : 'Play a Random Game'}
                        </button>
                      </>
                    )}
                  </>
                );
              })()}
              {boardView === 'today' && pastWinners.length > 0 && (
                <div
                  className={`rounded-2xl bg-white p-5 ${CARD_SHADOW}`}
                >
                  <div className="text-[11px] font-black uppercase tracking-widest text-[#3D4A63]">
                    Past winners
                  </div>
                  <div className="mt-1">
                    {(winnersExpanded
                      ? pastWinners
                      : pastWinners.slice(0, 5)
                    ).map((w, i) => (
                      <div
                        key={w.day}
                        className={`flex items-baseline justify-between gap-3 py-2 ${
                          i > 0 ? 'border-t border-slate-100' : ''
                        }`}
                      >
                        <span className="shrink-0 text-sm font-bold text-[#0C1220]">
                          #{dailyEdition(w.day)} ·{' '}
                          {dailyDateLabel(w.day)}
                        </span>
                        <span className="min-w-0 truncate text-right text-sm font-bold text-[#3D4A63]">
                          {w.winners
                            .map((x) => `@${x.username}`)
                            .join(' + ')}{' '}
                          ·{' '}
                          <span className="font-black tabular-nums text-[#0072CE]">
                            {w.winners[0].score.toLocaleString()}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                  {pastWinners.length > 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        setWinnersExpanded((v) => !v)
                      }
                      className="mt-1 w-full cursor-pointer py-1 text-center text-[13px] font-black text-[#0072CE]"
                    >
                      {winnersExpanded ? 'Show less' : 'Show all'}
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={leaveBoard}
                className="w-full cursor-pointer py-1 text-sm font-black text-[#3D4A63] transition hover:text-[#0C1220]"
              >
                Back to Game
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
