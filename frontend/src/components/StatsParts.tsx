import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { PersonAverage, PersonCount, StatsCommunity, StatsPost } from '../api/stats';
import { displayTitle, pendingTitle } from '../lib/postLinks';
import { averageLine } from '../lib/statsCopy';
import { PersonLink } from './PersonLink';
import { CommunityCover } from './ui/CommunityCover';
import { CoverArt } from './ui/CoverArt';
import { Skeleton } from './ui/Skeleton';

/**
 * The pieces both stats screens are built from — docs/features/analytics.md §5.
 * Existing styles only: the `surface` card, list rows, avatars and covers.
 */

/** The row of headline figures at the top of a stats screen. */
export function StatsSummary({ figures }: { figures: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {figures.map((figure) => (
        <div key={figure.label} className="flex flex-col gap-1 rounded-[22px] bg-surface px-4 py-3">
          <dt className="text-xs text-muted">{figure.label}</dt>
          <dd className="font-display text-2xl font-bold">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface StatsSectionProps {
  title: string;
  /** The quiet line shown when the list is empty. */
  empty: string;
  children: ReactNode[];
}

/** A titled list of up to three ranked rows, or its one-line empty state. */
export function StatsSection({ title, empty, children }: StatsSectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {children.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-1 rounded-[22px] bg-surface px-3 py-1">{children}</ol>
      )}
    </section>
  );
}

/** One ranked row: the place, what is ranked, and its value when it sits on the right. */
function RankRow({ rank, children, value }: { rank: number; children: ReactNode; value?: string }) {
  return (
    <li className="flex min-h-11 items-center gap-3">
      <span className="w-5 shrink-0 text-center text-sm font-bold text-muted">
        <span className="sr-only">Rank </span>
        {rank}
      </span>
      {children}
      {value && <span className="shrink-0 text-sm text-muted">{value}</span>}
    </li>
  );
}

/** A person and a count: "12 posts". The name opens their profile. */
export function PersonCountRow({ entry, value }: { entry: PersonCount; value: string }) {
  return (
    <RankRow rank={entry.rank} value={value}>
      <PersonLink user={entry.user} />
    </RankRow>
  );
}

/** A person and an average: "8.7 · 4 ratings". */
export function PersonAverageRow({ entry }: { entry: PersonAverage }) {
  return (
    <RankRow rank={entry.rank} value={averageLine(entry.average, entry.ratingCount)}>
      <PersonLink user={entry.user} />
    </RankRow>
  );
}

/** A song and its average. Opens Post Detail. */
export function SongRow({ post }: { post: StatsPost }) {
  const title = displayTitle(post) || pendingTitle(post);
  return (
    // The average sits under the artist: on one line with a cover it would leave the
    // title no room at 375px.
    <RankRow rank={post.rank}>
      <Link
        to={`/posts/${encodeURIComponent(post.id)}`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1"
      >
        <CoverArt url={post.coverArtUrl} size={64} />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate text-sm font-semibold">
            {title}
          </span>
          {post.artist && (
            <span dir="auto" className="truncate text-xs text-muted">
              {post.artist}
            </span>
          )}
          <span className="text-xs text-muted">{averageLine(post.average, post.ratingCount)}</span>
        </span>
      </Link>
    </RankRow>
  );
}

/** A community and the caller's activity in it. Opens the Community Feed. */
export function CommunityRow({
  rank,
  community,
  value,
}: {
  rank: number;
  community: StatsCommunity;
  value: string;
}) {
  return (
    // The caption sits under the name, like a song's average: beside it, it
    // truncated the name at 375px.
    <RankRow rank={rank}>
      <Link
        to={`/communities/${encodeURIComponent(community.id)}`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1"
      >
        <span className="w-16 shrink-0">
          <CommunityCover
            id={community.id}
            name={community.name}
            variant="thumb"
            photoUrl={community.photoUrl}
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <bdi className="truncate text-sm font-semibold">{community.name}</bdi>
          <span className="text-xs text-muted">{value}</span>
        </span>
      </Link>
    </RankRow>
  );
}

/** The loading state: the summary row and `sections` short lists. */
export function StatsSkeleton({ label, sections }: { label: string; sections: number }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-[76px]" />
        ))}
      </div>
      {Array.from({ length: sections }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-28" />
        </div>
      ))}
    </div>
  );
}
