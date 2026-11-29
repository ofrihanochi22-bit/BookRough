/** Every string the two stats screens show — docs/features/analytics.md §5. */

/** "1 post", "12 posts". */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "8.7 · 4 ratings" — an average always says how many ratings it rests on (§4.1). */
export function averageLine(average: number, ratingCount: number): string {
  return `${average.toFixed(1)} · ${plural(ratingCount, 'rating', 'ratings')}`;
}

/** A summary average, or "None" before any rating. */
export function summaryAverage(average: number | null): string {
  return average === null ? 'None' : average.toFixed(1);
}

export const COMMUNITY_STATS_COPY = {
  topSharers: { title: 'Top sharers', empty: 'No posts yet.' },
  topRaters: { title: 'Top raters', empty: 'No ratings yet.' },
  bestTaste: { title: 'Best taste', empty: "Needs 3 ratings on someone's posts." },
  topRated: { title: 'Top-rated songs', empty: 'Needs a song with 2 ratings.' },
  noPosts: 'Stats appear once people start sharing.',
  loadError: "Couldn't load this community's stats.",
} as const;

export const MY_STATS_COPY = {
  mostActiveIn: { title: 'Most active in', empty: 'Join a community to see this.' },
  sentMostTo: { title: 'You send most to', empty: 'Send a friend a song to see this.' },
  gotMostFrom: { title: 'You get most from', empty: 'No recommendations from friends yet.' },
  tasteYouLove: { title: 'Taste you love', empty: 'Needs 3 ratings for one friend.' },
  biggestFans: { title: 'Your biggest fans', empty: 'Needs 3 ratings from one friend.' },
  yourTopRated: { title: 'Your top-rated songs', empty: 'Needs a song with 2 ratings.' },
  nothingYet: 'Share or rate a song to start your stats.',
  loadError: "Couldn't load your stats.",
  rowLabel: 'Your stats',
} as const;
