import { describe, expect, it } from 'vitest';

import {
  averageOf,
  rankAverages,
  rankCounts,
  roundAverage,
  tallyAverages,
  tallyCounts,
} from './statsRanking.js';

/** The shared ranking rules — docs/features/analytics.md §4.1 and §7. */

const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 12, minute));

describe('tallyCounts', () => {
  it('counts rows per key and keeps the latest time', () => {
    // Arrange
    const rows = [
      { key: 'a', at: at(1) },
      { key: 'b', at: at(2) },
      { key: 'a', at: at(5) },
    ];

    // Act
    const tallies = tallyCounts(rows);

    // Assert
    expect(tallies).toEqual([
      { key: 'a', count: 2, latestAt: at(5) },
      { key: 'b', count: 1, latestAt: at(2) },
    ]);
  });

  it('has no entry for a key without rows, so a 0 is never ranked', () => {
    // Act & Assert
    expect(tallyCounts([])).toEqual([]);
  });
});

describe('tallyAverages', () => {
  it('averages per key, rounded to one decimal', () => {
    // Arrange
    const rows = [
      { key: 'a', score: 9, at: at(1) },
      { key: 'a', score: 8, at: at(2) },
      { key: 'a', score: 8, at: at(3) },
    ];

    // Act
    const [tally] = tallyAverages(rows, 3);

    // Assert
    expect(tally).toEqual({ key: 'a', average: 8.3, ratingCount: 3, latestAt: at(3) });
  });

  it('leaves out a key below the minimum and keeps one exactly at it', () => {
    // Arrange
    const rows = [
      { key: 'two', score: 10, at: at(1) },
      { key: 'two', score: 10, at: at(2) },
      { key: 'three', score: 5, at: at(1) },
      { key: 'three', score: 5, at: at(2) },
      { key: 'three', score: 5, at: at(3) },
    ];

    // Act
    const keys = tallyAverages(rows, 3).map((tally) => tally.key);

    // Assert
    expect(keys).toEqual(['three']);
  });
});

describe('averageOf and roundAverage', () => {
  it('is null with no scores', () => {
    expect(averageOf([])).toBeNull();
  });

  it('rounds to one decimal', () => {
    expect(averageOf([7, 8, 8])).toBe(7.7);
    expect(roundAverage(26, 3)).toBe(8.7);
  });
});

describe('rankCounts', () => {
  it('orders most first and cuts the list at three', () => {
    // Arrange
    const tallies = [
      { key: 'a', count: 1, latestAt: at(1) },
      { key: 'b', count: 4, latestAt: at(1) },
      { key: 'c', count: 3, latestAt: at(1) },
      { key: 'd', count: 2, latestAt: at(1) },
    ];

    // Act
    const ranked = rankCounts(tallies);

    // Assert
    expect(ranked.map((entry) => [entry.key, entry.rank])).toEqual([
      ['b', 1],
      ['c', 2],
      ['d', 3],
    ]);
  });

  it('shares a rank on a tie and puts whoever reached the count first ahead', () => {
    // Arrange
    const tallies = [
      { key: 'late', count: 3, latestAt: at(9) },
      { key: 'early', count: 3, latestAt: at(2) },
      { key: 'third', count: 1, latestAt: at(1) },
    ];

    // Act
    const ranked = rankCounts(tallies);

    // Assert
    expect(ranked.map((entry) => [entry.key, entry.rank])).toEqual([
      ['early', 1],
      ['late', 1],
      ['third', 3],
    ]);
  });

  it('cuts at three even when the fourth ties with the third', () => {
    // Arrange
    const tallies = ['a', 'b', 'c', 'd'].map((key) => ({ key, count: 2, latestAt: at(1) }));

    // Act
    const ranked = rankCounts(tallies);

    // Assert: equal times fall back to the key, so the order is stable.
    expect(ranked.map((entry) => [entry.key, entry.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 1],
    ]);
  });
});

describe('rankAverages', () => {
  it('orders the highest average first, and more ratings first on an equal average', () => {
    // Arrange
    const tallies = [
      { key: 'few', average: 9, ratingCount: 3, latestAt: at(1) },
      { key: 'many', average: 9, ratingCount: 6, latestAt: at(9) },
      { key: 'top', average: 9.5, ratingCount: 3, latestAt: at(1) },
    ];

    // Act
    const ranked = rankAverages(tallies);

    // Assert
    expect(ranked.map((entry) => [entry.key, entry.rank])).toEqual([
      ['top', 1],
      ['many', 2],
      ['few', 2],
    ]);
  });
});
