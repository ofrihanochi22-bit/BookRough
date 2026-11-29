/**
 * The ranking rules every stats list shares — docs/features/analytics.md §4.1.
 * Pure: no Prisma, so the rules are unit-tested on their own.
 */

/** A ranked list never holds more than this many entries (Q4). */
export const TOP_PLACES = 3;

/** A post enters a "top-rated" list from this many ratings (Q5). */
export const MIN_POST_RATINGS = 2;

/** A person enters an average-based list from this many ratings together (Q5). */
export const MIN_PERSON_RATINGS = 3;

/** One contribution to a count: whose it is, and when it was made. */
export interface CountRow {
  key: string;
  at: Date;
}

/** One score toward an average: whose average it joins, the score, and when it was given. */
export interface ScoreRow extends CountRow {
  score: number;
}

export interface CountTally {
  key: string;
  count: number;
  /** The latest contribution: whoever reached the count first ranks first on a tie. */
  latestAt: Date;
}

export interface AverageTally {
  key: string;
  average: number;
  ratingCount: number;
  latestAt: Date;
}

export type Ranked<T> = T & { rank: number };

/** Rounded once, on the server, to one decimal (§4.1). */
export function roundAverage(sum: number, count: number): number {
  return Math.round((sum / count) * 10) / 10;
}

/** The average of a list of scores, or null when there is none. */
export function averageOf(scores: readonly number[]): number | null {
  if (scores.length === 0) {
    return null;
  }
  return roundAverage(
    scores.reduce((total, score) => total + score, 0),
    scores.length,
  );
}

function later(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

/** Counts rows per key. A key with no row is absent, so a 0 is never ranked. */
export function tallyCounts(rows: readonly CountRow[]): CountTally[] {
  const tallies = new Map<string, CountTally>();
  for (const row of rows) {
    const tally = tallies.get(row.key);
    if (tally) {
      tally.count += 1;
      tally.latestAt = later(tally.latestAt, row.at);
    } else {
      tallies.set(row.key, { key: row.key, count: 1, latestAt: row.at });
    }
  }
  return [...tallies.values()];
}

/** Averages scores per key, keeping only keys with at least `minimum` scores. */
export function tallyAverages(rows: readonly ScoreRow[], minimum: number): AverageTally[] {
  const sums = new Map<string, { sum: number; count: number; latestAt: Date }>();
  for (const row of rows) {
    const entry = sums.get(row.key);
    if (entry) {
      entry.sum += row.score;
      entry.count += 1;
      entry.latestAt = later(entry.latestAt, row.at);
    } else {
      sums.set(row.key, { sum: row.score, count: 1, latestAt: row.at });
    }
  }
  return [...sums.entries()]
    .filter(([, entry]) => entry.count >= minimum)
    .map(([key, entry]) => ({
      key,
      average: roundAverage(entry.sum, entry.count),
      ratingCount: entry.count,
      latestAt: entry.latestAt,
    }));
}

/**
 * Orders by `value` (higher first), then `secondary` (higher first), then the
 * earlier latest contribution, then the key, so the order is always stable.
 * Equal values share a rank (1, 1, 3); the list is cut at three entries even
 * when the fourth ties with the third (§4.1).
 */
function rankBy<T extends { key: string; latestAt: Date }>(
  tallies: readonly T[],
  value: (tally: T) => number,
  secondary: (tally: T) => number,
): Ranked<T>[] {
  const ordered = [...tallies].sort(
    (a, b) =>
      value(b) - value(a) ||
      secondary(b) - secondary(a) ||
      a.latestAt.getTime() - b.latestAt.getTime() ||
      a.key.localeCompare(b.key),
  );
  const ranked: Ranked<T>[] = [];
  ordered.slice(0, TOP_PLACES).forEach((tally, index) => {
    const previous = ranked[index - 1];
    const rank = previous && value(previous) === value(tally) ? previous.rank : index + 1;
    ranked.push({ ...tally, rank });
  });
  return ranked;
}

/** A count list: most first. */
export function rankCounts<T extends CountTally>(tallies: readonly T[]): Ranked<T>[] {
  return rankBy(
    tallies,
    (tally) => tally.count,
    () => 0,
  );
}

/** An average list: highest first, then more ratings first. */
export function rankAverages<T extends AverageTally>(tallies: readonly T[]): Ranked<T>[] {
  return rankBy(
    tallies,
    (tally) => tally.average,
    (tally) => tally.ratingCount,
  );
}
