'use client';

/**
 * Account scores for Name That Intro (public.songless_scores,
 * migration 20261220_songless_leaderboard.sql).
 *
 * One row per player: their best and worst finished runs
 * (out of 50,000), a running total (average = total / runs),
 * and a count of finished runs — runs are random, so the
 * board shows high, low, and average. A run is submitted
 * when its summary screen lands. The board itself is read
 * through get_songless_leaderboard() — a SECURITY DEFINER
 * function that returns only username + high / low / average
 * for players who have claimed a name, the same posture as
 * the Shack board (get_fanhood_leaderboard). A guest's runs
 * sit on their anonymous account, invisible on the board,
 * until the claim puts a username on that account — nothing
 * migrates.
 *
 * GRACEFUL DEGRADATION IS THE CONTRACT (mirrors fanhoodSync):
 * until the migration is applied (table/function missing),
 * offline, or on any other failure, every function here
 * resolves quietly — [] / null / no-op — and the game behaves
 * exactly as the local-only version. One attempt per trigger,
 * no retries, nothing user-visible.
 */

import { supabase } from '../../utils/supabase';

/**
 * Device-local count of finished runs. The claim card's
 * "finished a game" gate reads the device fanhood record for
 * trivia; this is the songless equivalent (Mark, Dec 20,
 * 2026: the claim counts Name That Intro runs too). It lives
 * on the device because the gate is about THIS device's
 * glory moment — and it works before the migration lands,
 * when the account row doesn't exist yet.
 */
const LOCAL_RUNS_KEY = 'weezer-songless-runs';

export function noteLocalSonglessRun(): void {
  try {
    const raw = window.localStorage.getItem(LOCAL_RUNS_KEY);
    const n = raw ? parseInt(raw, 10) || 0 : 0;
    window.localStorage.setItem(LOCAL_RUNS_KEY, String(n + 1));
  } catch {
    /* private mode — the claim gate just stays trivia-only */
  }
}

export function localSonglessRuns(): number {
  try {
    const raw = window.localStorage.getItem(LOCAL_RUNS_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export interface SonglessBoardRow {
  username: string;
  bestScore: number;
  lowScore: number | null;
  avgScore: number;
  runs: number;
}

export interface OwnSonglessScore {
  bestScore: number;
  lowScore: number | null;
  avgScore: number | null;
  runs: number;
}

/**
 * Record a finished run against the player's account: best
 * only rises, low only falls, the total and run count always
 * tick. Read-then-upsert — the table is owner-only under RLS,
 * so the read sees exactly the row the write will replace.
 */
export async function submitSonglessRun(
  userId: string,
  score: number
): Promise<void> {
  if (!userId) return;
  try {
    const { data, error } = await supabase
      .from('songless_scores')
      .select('best_score, low_score, total_score, runs')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return;
    const { error: writeError } = await supabase
      .from('songless_scores')
      .upsert(
        {
          user_id: userId,
          best_score: Math.max(data?.best_score ?? 0, score),
          low_score:
            data?.low_score == null
              ? score
              : Math.min(data.low_score, score),
          total_score: (data?.total_score ?? 0) + score,
          runs: (data?.runs ?? 0) + 1,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    if (writeError) {
      /* the run still counted on this device — the summary
         the player is looking at is the record that matters */
    }
  } catch {
    /* silent by contract */
  }
}

/** The worldwide board (top 100 from the function; surfaces
 *  slice their own window). [] on any failure, including the
 *  function not existing yet. */
export async function fetchSonglessBoard(): Promise<SonglessBoardRow[]> {
  try {
    const { data, error } = await supabase.rpc('get_songless_leaderboard');
    if (error || !Array.isArray(data)) return [];
    const rows: SonglessBoardRow[] = [];
    for (const raw of data as Record<string, unknown>[]) {
      const username = raw?.username;
      const best = raw?.best_score;
      const low = raw?.low_score;
      const avg = raw?.avg_score;
      const runs = raw?.runs;
      if (typeof username === 'string' && username.length > 0) {
        rows.push({
          username,
          bestScore: typeof best === 'number' ? best : 0,
          lowScore: typeof low === 'number' ? low : null,
          avgScore: typeof avg === 'number' ? avg : 0,
          runs: typeof runs === 'number' ? runs : 0,
        });
      }
    }
    return rows;
  } catch {
    return [];
  }
}

export interface DailyBoardRow {
  username: string;
  score: number;
}

const LOCAL_DAILY_KEY = 'weezer-songless-daily';

/** Device record of a finished daily (day + score). The
 *  database row is the source of truth; this keeps the start
 *  screen's "done today" state working before the daily
 *  migration lands and for sessions the fetch can't see. */
export function noteLocalDaily(day: string, score: number): void {
  try {
    window.localStorage.setItem(
      LOCAL_DAILY_KEY,
      JSON.stringify({ day, score })
    );
  } catch {
    /* private mode — the daily just offers itself again */
  }
}

export interface DailyProgress {
  day: string;
  roundIdx: number;
  results: {
    songId: string;
    clipLabel: string;
    clipSeconds?: number;
    points: number;
    correct: boolean;
    speed?: number;
  }[];
  wrongTotal: number;
  wrongIds: string[];
  stepIdx: number;
  extraSec: number;
  phase: 'guess' | 'reveal';
}

const LOCAL_DAILY_PROGRESS_KEY = 'weezer-songless-daily-progress';

/** The resume-lock (Mark, Dec 20, 2026): an in-progress
 *  daily is saved on the device as it goes, so leaving —
 *  ✕, refresh, a phone call — resumes the same run where
 *  it stopped instead of offering a fresh one with the
 *  answers already seen. Cleared when the run finishes. */
export function saveDailyProgress(progress: DailyProgress): void {
  try {
    window.localStorage.setItem(
      LOCAL_DAILY_PROGRESS_KEY,
      JSON.stringify(progress)
    );
  } catch {
    /* private mode — the daily just plays unsaved */
  }
}

export function loadDailyProgress(day: string): DailyProgress | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_DAILY_PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailyProgress;
    return parsed.day === day && Array.isArray(parsed.results)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** Forget this device's "daily done" marker (support
 *  resets — e.g. the Dec 24, 2026 silent-switch morning,
 *  where a player's finished daily was played in silence
 *  and support deleted the database row to let them replay;
 *  the device marker would otherwise keep the start screen
 *  showing the run as done). */
export function clearLocalDaily(): void {
  try {
    window.localStorage.removeItem(LOCAL_DAILY_KEY);
  } catch {
    /* private mode — nothing to clear */
  }
}

export function clearDailyProgress(): void {
  try {
    window.localStorage.removeItem(LOCAL_DAILY_PROGRESS_KEY);
  } catch {
    /* nothing to clear */
  }
}

export function localDaily(day: string): number | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_DAILY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { day?: string; score?: number };
    return parsed.day === day && typeof parsed.score === 'number'
      ? parsed.score
      : null;
  } catch {
    return null;
  }
}

/** Post a daily score. One scored attempt per day is the
 *  table's primary key — a repeat insert conflicts and is
 *  ignored here. Silent on any failure, like everything in
 *  this module. */
export async function submitDailyScore(
  userId: string,
  day: string,
  score: number
): Promise<void> {
  if (!userId) return;
  try {
    await supabase
      .from('songless_daily')
      .insert({ user_id: userId, day, score });
  } catch {
    /* silent by contract */
  }
}

/** One day's board (top 100 from the function). [] on any
 *  failure, including the function not existing yet. */
export async function fetchDailyBoard(
  day: string
): Promise<DailyBoardRow[]> {
  try {
    const { data, error } = await supabase.rpc(
      'get_songless_daily_board',
      { p_day: day }
    );
    if (error || !Array.isArray(data)) return [];
    const rows: DailyBoardRow[] = [];
    for (const raw of data as Record<string, unknown>[]) {
      if (
        typeof raw?.username === 'string' &&
        raw.username.length > 0 &&
        typeof raw?.score === 'number'
      ) {
        rows.push({ username: raw.username, score: raw.score });
      }
    }
    return rows;
  } catch {
    return [];
  }
}

/** The player's own score for a day, or null — not played,
 *  or any failure. */
export async function fetchOwnDaily(
  userId: string,
  day: string
): Promise<number | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('songless_daily')
      .select('score')
      .eq('user_id', userId)
      .eq('day', day)
      .maybeSingle();
    if (error || !data) return null;
    return typeof data.score === 'number' ? data.score : null;
  } catch {
    return null;
  }
}

/** The signed-in player's own row, or null — no row yet, a
 *  guest the board can't see, or any failure. */
export async function fetchOwnSonglessBest(
  userId: string
): Promise<OwnSonglessScore | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('songless_scores')
      .select('best_score, low_score, total_score, runs')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return null;
    const runs = data.runs ?? 0;
    return {
      bestScore: data.best_score ?? 0,
      lowScore: data.low_score ?? null,
      avgScore:
        runs > 0 ? Math.round((data.total_score ?? 0) / runs) : null,
      runs,
    };
  } catch {
    return null;
  }
}

export interface DailyWinnerDay {
  day: string;
  winners: { username: string; score: number }[];
}

/** Past daily winners (Mark, Dec 21, 2026): for each completed
 *  day before `today`, the named player(s) at the day's top
 *  score — ties share the day. Most recent first, capped by
 *  the function's day limit. [] on any failure, including the
 *  function not existing yet. */
export async function fetchDailyWinners(
  today: string
): Promise<DailyWinnerDay[]> {
  try {
    const { data, error } = await supabase.rpc(
      'get_songless_daily_winners',
      { p_today: today, p_limit: 30 }
    );
    if (error || !Array.isArray(data)) return [];
    const out: DailyWinnerDay[] = [];
    for (const raw of data as Record<string, unknown>[]) {
      const day = raw?.day;
      const username = raw?.username;
      const score = raw?.score;
      if (
        typeof day !== 'string' ||
        typeof username !== 'string' ||
        typeof score !== 'number'
      ) {
        continue;
      }
      const last = out[out.length - 1];
      if (last && last.day === day) {
        last.winners.push({ username, score });
      } else {
        out.push({ day, winners: [{ username, score }] });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface DailyMine {
  days: string[];
  wins: number;
  avgRank: number | null;
}

/** The signed-in player's daily footprint: every day they
 *  have a daily score, and how many completed days they won.
 *  null on any failure (including the function not existing
 *  yet, or a guest session the function can't see). */
export async function fetchDailyMine(
  userId: string,
  today: string
): Promise<DailyMine | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase.rpc(
      'get_songless_daily_mine',
      { p_today: today }
    );
    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }
    const row = data[0] as Record<string, unknown>;
    const days = Array.isArray(row?.played_days)
      ? (row.played_days as unknown[]).filter(
          (d): d is string => typeof d === 'string'
        )
      : [];
    const wins = typeof row?.wins === 'number' ? row.wins : 0;
    const rawAvg = row?.avg_rank;
    const avgRank =
      typeof rawAvg === 'number'
        ? rawAvg
        : typeof rawAvg === 'string'
          ? parseFloat(rawAvg)
          : null;
    return {
      days,
      wins,
      avgRank:
        avgRank !== null && Number.isFinite(avgRank) ? avgRank : null,
    };
  } catch {
    return null;
  }
}

/** Current daily streak: consecutive played days ending
 *  today — or yesterday, when today hasn't been played yet
 *  (the streak is still alive). 0 when neither is played. */
export function dailyStreak(days: string[], today: string): number {
  const played = new Set(days);
  const cursor = new Date(`${today}T00:00:00Z`);
  if (!played.has(today)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  let streak = 0;
  for (;;) {
    const key = cursor.toISOString().slice(0, 10);
    if (!played.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
