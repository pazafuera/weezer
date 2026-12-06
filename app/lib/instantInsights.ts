/**
 * Instant Sort insight engine — the witty companion that
 * watches the deck and comments on the fan's emerging taste.
 *
 * Pure and data-driven: a list of detectors, each owning one
 * observation, ordered by priority. The deck component hands
 * in a snapshot of the sorting state (plus the previous check's
 * top list and facts, so movement and milestone flips can be
 * detected, and the set of insight ids already shown this
 * session) and gets back every currently eligible insight,
 * highest priority first. The component owns display, rotation,
 * and dismissal; this module owns what is TRUE and what is
 * worth saying. New insight types slot in as new detectors —
 * the UI never changes.
 *
 * Honesty rules: an insight is only produced when the data
 * supports it. Bucket assignments are not rankings — position
 * claims (#1, top three) read off the ordered master list the
 * deck itself maintains, and taste claims wait for a real
 * sample before they speak.
 */
import { FULL_SONG_POOL } from '../data/constants';
import type { BucketType, Song } from '../data/constants';

export interface Insight {
  /** Stable identity — shown ids are remembered per session,
   *  so an insight never repeats. Movement and per-composition
   *  favorites fold the songs involved into the id, so a NEW
   *  event of the same kind can still speak. */
  id: string;
  emoji: string;
  text: string;
  /** Lower shows first: 1 movement, 2 milestones,
   *  3 taste discoveries, 4 static favorites. */
  priority: number;
  /** Newly triggered by the latest change — the UI jumps
   *  these straight onto the ticker instead of waiting for
   *  the rotation. */
  fresh: boolean;
}

/** The countable facts the detectors read, derived from one
 *  snapshot. The component keeps the previous check's facts
 *  alongside the current ones so a milestone can tell "just
 *  became true" apart from "was already true when we arrived". */
export interface InsightFacts {
  /** Songs in scope with a real bucket (banger…trash). */
  realBucketed: number;
  bangerCount: number;
  /** Songs in scope rated mid, skip, or trash. */
  lowerCount: number;
  /** Blue Album songs dealt any verdict (incl. Don't Know It —
   *  the deck's own notion of dealt, the one the payoff uses). */
  blueDealt: number;
  pinkDealt: number;
  blueTotal: number;
  pinkTotal: number;
  /** Songs dealt any verdict, per album — the widened-phase
   *  detectors read first-verdict transitions off this. */
  albumDealt: Record<string, number>;
}

export interface InsightSnapshot {
  /** The songs the deck is currently dealing (the scope). */
  scopedSongs: Song[];
  triageMap: Record<string, BucketType | 'unknown'>;
  /** The current in-scope ranking, best first — master-list
   *  order, real buckets only. */
  orderedTop: Song[];
  /** The same list as of the previous check; null on the
   *  first look (nothing can have "moved" yet). */
  prevOrderedTop: Song[] | null;
  facts: InsightFacts;
  /** Facts as of the previous check; null on the first look. */
  prevFacts: InsightFacts | null;
  /** Insight ids already shown this session. */
  shownIds: ReadonlySet<string>;
  /** Which deck the snapshot comes from: the opening Blue +
   *  Pinkerton scope, or the widened full catalog. Several
   *  detectors belong to one phase only — album completions
   *  are ticker lines in the duo and milestone cards once
   *  widened; the widened-only voices stay quiet in the duo. */
  phase: 'duo' | 'all';
}

const BLUE_ALBUM = 'The Blue Album';
const PINKERTON = 'Pinkerton';

const REAL_BUCKETS: readonly BucketType[] = [
  'banger',
  'slaps',
  'mid',
  'skip',
  'trash',
];

export function deriveInsightFacts(
  scopedSongs: Song[],
  triageMap: Record<string, BucketType | 'unknown'>
): InsightFacts {
  const facts: InsightFacts = {
    realBucketed: 0,
    bangerCount: 0,
    lowerCount: 0,
    blueDealt: 0,
    pinkDealt: 0,
    blueTotal: 0,
    pinkTotal: 0,
    albumDealt: {},
  };
  for (const song of scopedSongs) {
    if (song.album === BLUE_ALBUM) facts.blueTotal += 1;
    if (song.album === PINKERTON) facts.pinkTotal += 1;
    const bucket = triageMap[song.id];
    if (bucket === undefined) continue;
    facts.albumDealt[song.album] =
      (facts.albumDealt[song.album] ?? 0) + 1;
    if (song.album === BLUE_ALBUM) facts.blueDealt += 1;
    if (song.album === PINKERTON) facts.pinkDealt += 1;
    if (REAL_BUCKETS.indexOf(bucket as BucketType) === -1) continue;
    facts.realBucketed += 1;
    if (bucket === 'banger') facts.bangerCount += 1;
    if (bucket === 'mid' || bucket === 'skip' || bucket === 'trash') {
      facts.lowerCount += 1;
    }
  }
  return facts;
}

/** Album sizes in the full catalog — the album-complete
 *  detectors speak about the two starter albums wherever the
 *  scope currently sits, so their finish line never moves. */
const CATALOG_BLUE_TOTAL = FULL_SONG_POOL.filter(
  (s) => s.album === BLUE_ALBUM
).length;
const CATALOG_PINK_TOTAL = FULL_SONG_POOL.filter(
  (s) => s.album === PINKERTON
).length;

interface Detector {
  key: string;
  priority: number;
  detect: (snap: InsightSnapshot) => Insight | null;
}

/** A widened-phase bucket-count milestone: the Banger pile
 *  reaching a round number. Eligible from the moment the
 *  count reaches the mark (fresh on the crossing check), so
 *  an unshown one can still surface as rhythm filler while
 *  the count sits on the number. */
const bangerCountMilestone = (n: number): Detector => ({
  key: `bangers-${n}`,
  priority: 2,
  detect: (snap) => {
    if (snap.phase !== 'all') return null;
    if (snap.facts.bangerCount < n) return null;
    return {
      id: `ms:bangers:${n}`,
      emoji: '🤘',
      text: `That's ${n} Bangers.`,
      priority: 2,
      fresh:
        snap.prevFacts !== null && snap.prevFacts.bangerCount < n,
    };
  },
});

const DETECTORS: Detector[] = [
  // ── Priority 1: ranking movement ──────────────────────────
  {
    key: 'dethrone',
    priority: 1,
    detect: (snap) => {
      const prev = snap.prevOrderedTop;
      const cur = snap.orderedTop;
      if (!prev || prev.length === 0 || cur.length === 0) return null;
      if (prev[0].id === cur[0].id) return null;
      return {
        id: `move:dethrone:${cur[0].id}`,
        emoji: '👑',
        text: `${cur[0].title} just took the #1 spot from ${prev[0].title}.`,
        priority: 1,
        fresh: true,
      };
    },
  },
  {
    key: 'top-three-entry',
    priority: 1,
    detect: (snap) => {
      const prev = snap.prevOrderedTop;
      const cur = snap.orderedTop;
      // A full previous top three must exist — filling an
      // empty seat is not breaking in.
      if (!prev || prev.length < 3 || cur.length < 3) return null;
      const prevIds = new Set(prev.slice(0, 3).map((s) => s.id));
      const entrant = cur.slice(0, 3).find((s) => !prevIds.has(s.id));
      if (!entrant) return null;
      return {
        id: `move:top3:${entrant.id}`,
        emoji: '📈',
        text: `${entrant.title} just broke into your top three.`,
        priority: 1,
        fresh: true,
      };
    },
  },

  // ── Priority 2: milestones (once each) ────────────────────
  {
    key: 'first-banger',
    priority: 2,
    detect: (snap) => {
      if (snap.facts.bangerCount < 1) return null;
      return {
        id: 'ms:first-banger',
        emoji: '🎸',
        text: 'First Banger. The journey is underway.',
        priority: 2,
        fresh:
          snap.prevFacts !== null && snap.prevFacts.bangerCount === 0,
      };
    },
  },
  {
    key: 'blue-complete',
    priority: 2,
    detect: (snap) => {
      // Duo phase only — once widened, an album completion
      // is a milestone card in the deck, not a ticker line.
      if (snap.phase === 'all') return null;
      if (
        CATALOG_BLUE_TOTAL === 0 ||
        snap.facts.blueDealt < CATALOG_BLUE_TOTAL
      ) {
        return null;
      }
      return {
        id: 'ms:blue-complete',
        emoji: '🔵',
        text: "That's every Blue Album song rated.",
        priority: 2,
        fresh:
          snap.prevFacts !== null &&
          snap.prevFacts.blueDealt < CATALOG_BLUE_TOTAL,
      };
    },
  },
  {
    key: 'pinkerton-complete',
    priority: 2,
    detect: (snap) => {
      if (snap.phase === 'all') return null;
      if (
        CATALOG_PINK_TOTAL === 0 ||
        snap.facts.pinkDealt < CATALOG_PINK_TOTAL
      ) {
        return null;
      }
      return {
        id: 'ms:pinkerton-complete',
        emoji: '💗',
        text: "That's every Pinkerton song rated.",
        priority: 2,
        fresh:
          snap.prevFacts !== null &&
          snap.prevFacts.pinkDealt < CATALOG_PINK_TOTAL,
      };
    },
  },

  // Widened-phase Banger counts, biggest first so the
  // largest reached mark wins a same-priority tie.
  bangerCountMilestone(50),
  bangerCountMilestone(25),
  bangerCountMilestone(10),
  {
    // Widened phase only, and eligible only on the check
    // right after the verdict lands (the previous facts
    // advance every check, so the transition can be seen
    // exactly once) — a "first song on the board" line
    // served twenty songs late would be stale.
    key: 'first-album-song',
    priority: 2,
    detect: (snap) => {
      if (snap.phase !== 'all' || !snap.prevFacts) return null;
      const prevDealt = snap.prevFacts.albumDealt;
      const song = snap.scopedSongs.find(
        (s) =>
          snap.triageMap[s.id] !== undefined &&
          (prevDealt[s.album] ?? 0) === 0 &&
          snap.facts.albumDealt[s.album] === 1
      );
      if (!song) return null;
      return {
        id: `disc:first-album:${song.album}`,
        emoji: '💿',
        text: `First ${song.album} song on the board: ${song.title}.`,
        priority: 2,
        fresh: true,
      };
    },
  },

  // ── Priority 3: taste discoveries ─────────────────────────
  {
    key: 'pinkerton-top-three',
    priority: 3,
    detect: (snap) => {
      const top3 = snap.orderedTop.slice(0, 3);
      if (
        top3.length < 3 ||
        !top3.every((s) => s.album === PINKERTON)
      ) {
        return null;
      }
      return {
        id: 'taste:pinkerton-top-three',
        emoji: '💗',
        text: 'Pinkerton owns your top three.',
        priority: 3,
        fresh: false,
      };
    },
  },
  {
    key: 'blue-top-three',
    priority: 3,
    detect: (snap) => {
      const top3 = snap.orderedTop.slice(0, 3);
      if (
        top3.length < 3 ||
        !top3.every((s) => s.album === BLUE_ALBUM)
      ) {
        return null;
      }
      return {
        id: 'taste:blue-top-three',
        emoji: '🔵',
        text: 'Your top three is all Blue Album.',
        priority: 3,
        fresh: false,
      };
    },
  },
  {
    key: 'nothing-below-slaps',
    priority: 3,
    detect: (snap) => {
      if (snap.facts.realBucketed < 8 || snap.facts.lowerCount > 0) {
        return null;
      }
      return {
        id: 'taste:nothing-below-slaps',
        emoji: '🔥',
        text: 'Nothing below Slaps yet. Tough crowd to disappoint.',
        priority: 3,
        fresh: false,
      };
    },
  },
  {
    key: 'no-bangers-yet',
    priority: 3,
    detect: (snap) => {
      if (snap.facts.realBucketed < 10 || snap.facts.bangerCount > 0) {
        return null;
      }
      return {
        id: 'taste:no-bangers',
        emoji: '🧊',
        text: 'No Bangers yet. Saving them for something special?',
        priority: 3,
        fresh: false,
      };
    },
  },

  // ── Priority 4: static favorites (filler) ─────────────────
  // The top-so-far card is gone, so the current state of the
  // crown still gets a voice — but only when nothing fresher
  // has something to say. Ids are per song / per composition,
  // so a changed ranking can speak again and an unchanged one
  // never repeats.
  {
    key: 'current-number-one',
    priority: 4,
    detect: (snap) => {
      const top = snap.orderedTop[0];
      if (!top) return null;
      return {
        id: `fav:one:${top.id}`,
        emoji: '👀',
        text: `${top.title} is your current #1.`,
        priority: 4,
        fresh: false,
      };
    },
  },
  {
    key: 'top-three-snapshot',
    priority: 4,
    detect: (snap) => {
      const top3 = snap.orderedTop.slice(0, 3);
      if (top3.length < 3) return null;
      return {
        id: `fav:top3:${top3.map((s) => s.id).join('|')}`,
        emoji: '🎵',
        text: `Your top three: ${top3.map((s) => s.title).join(', ')}.`,
        priority: 4,
        fresh: false,
      };
    },
  },
  {
    // Widened phase only: the state of the top 10, named by
    // its first three. The id folds in the top-three
    // composition, so a reshuffled crown can speak again and
    // an unchanged one never repeats.
    key: 'top-ten-snapshot',
    priority: 4,
    detect: (snap) => {
      if (snap.phase !== 'all') return null;
      const top10 = snap.orderedTop.slice(0, 10);
      if (top10.length < 10) return null;
      const top3 = top10.slice(0, 3);
      return {
        id: `fav:top10:${top3.map((s) => s.id).join('|')}`,
        emoji: '🏆',
        text: `Your top 10 right now: ${top3
          .map((s) => s.title)
          .join(', ')}…`,
        priority: 4,
        fresh: false,
      };
    },
  },
];

/**
 * Every insight the data currently supports, highest priority
 * first (detector order breaks ties), minus anything already
 * shown this session. Empty when nothing is worth saying —
 * the ticker renders nothing then.
 */
export function getEligibleInsights(
  snap: InsightSnapshot
): Insight[] {
  const eligible: Insight[] = [];
  for (const detector of DETECTORS) {
    const insight = detector.detect(snap);
    if (insight && !snap.shownIds.has(insight.id)) {
      eligible.push(insight);
    }
  }
  return eligible.sort((a, b) => a.priority - b.priority);
}

/**
 * True for the static favorites that simply enumerate the
 * fan's top songs — the top-three composition line and the
 * top-10 snapshot. A surface that already SHOWS the ranking
 * (the milestone cards carrying the top-10 drag list)
 * filters these out of the line it adopts: the list says
 * it, so the line must not say it again. The ticker's own
 * rotation is unaffected — this only governs adoption onto
 * a list-bearing card.
 */
export function isTopSongsSnapshot(insight: Insight): boolean {
  return (
    insight.id.startsWith('fav:top3:') ||
    insight.id.startsWith('fav:top10:')
  );
}
