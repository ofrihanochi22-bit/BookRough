import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';

import { getCommunityStats } from '../api/stats';
import {
  PersonAverageRow,
  PersonCountRow,
  SongRow,
  StatsSection,
  StatsSkeleton,
  StatsSummary,
} from '../components/StatsParts';
import { MIXTAPE_H1 } from '../components/ui/heading';
import { LoadError } from '../components/ui/LoadError';
import { ScreenLayout } from '../components/ui/ScreenLayout';
import { TopBar } from '../components/ui/TopBar';
import { useRequest } from '../hooks/useRequest';
import { COMMUNITY_STATS_COPY as COPY, plural, summaryAverage } from '../lib/statsCopy';
import { NotFound } from './NotFound';

/**
 * A community's stats — docs/features/analytics.md §5.2 (UC-24). Every member
 * sees the same figures. Read fresh on every visit, never from the client
 * cache: any post or rating anywhere in the community changes them.
 */
export function CommunityStats() {
  const { id = '' } = useParams();
  const load = useCallback(() => getCommunityStats(id), [id]);
  const stats = useRequest(load);

  if (
    stats.status === 'error' &&
    isAxiosError(stats.error) &&
    stats.error.response?.status === 404
  ) {
    return <NotFound />;
  }

  const ready = stats.status === 'ready' ? stats.data : null;

  return (
    <ScreenLayout>
      <TopBar back={{ to: `/communities/${encodeURIComponent(id)}`, label: 'Community' }} />

      {stats.status === 'loading' && <StatsSkeleton label="Loading the stats" sections={4} />}

      {stats.status === 'error' && <LoadError message={COPY.loadError} onRetry={stats.reload} />}

      {ready && (
        <article className="flex flex-col gap-6">
          <h1 className={MIXTAPE_H1}>
            <bdi>{ready.community.name}</bdi> stats
          </h1>
          <StatsSummary
            figures={[
              { label: 'Posts', value: String(ready.summary.posts) },
              { label: 'Ratings', value: String(ready.summary.ratings) },
              { label: 'Average rating', value: summaryAverage(ready.summary.average) },
            ]}
          />
          {ready.summary.posts === 0 ? (
            <p className="text-sm text-muted">{COPY.noPosts}</p>
          ) : (
            <>
              <StatsSection {...COPY.topSharers}>
                {ready.topSharers.map((entry) => (
                  <PersonCountRow
                    key={entry.user.id}
                    entry={entry}
                    value={plural(entry.count, 'post', 'posts')}
                  />
                ))}
              </StatsSection>
              <StatsSection {...COPY.topRaters}>
                {ready.topRaters.map((entry) => (
                  <PersonCountRow
                    key={entry.user.id}
                    entry={entry}
                    value={plural(entry.count, 'rating', 'ratings')}
                  />
                ))}
              </StatsSection>
              <StatsSection {...COPY.bestTaste}>
                {ready.bestTaste.map((entry) => (
                  <PersonAverageRow key={entry.user.id} entry={entry} />
                ))}
              </StatsSection>
              <StatsSection {...COPY.topRated}>
                {ready.topRated.map((post) => (
                  <SongRow key={post.id} post={post} />
                ))}
              </StatsSection>
            </>
          )}
        </article>
      )}
    </ScreenLayout>
  );
}
