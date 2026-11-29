import { getMyStats } from '../api/stats';
import {
  CommunityRow,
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
import { MY_STATS_COPY as COPY, plural, summaryAverage } from '../lib/statsCopy';

/**
 * Your stats — docs/features/analytics.md §5.4 (UC-24). Only ever the caller's
 * own. Read fresh on every visit, like Community Stats.
 */
export function MyStats() {
  const stats = useRequest(getMyStats);
  const ready = stats.status === 'ready' ? stats.data : null;
  // Nothing sent, rated or received: one line instead of six empty sections.
  const nothingYet =
    ready !== null &&
    ready.summary.sent === 0 &&
    ready.summary.rated === 0 &&
    ready.gotMostFrom.length === 0;

  return (
    <ScreenLayout>
      <TopBar back={{ to: '/profile', label: 'Profile' }} />
      <h1 className={`mb-6 ${MIXTAPE_H1}`}>{COPY.rowLabel}</h1>

      {stats.status === 'loading' && <StatsSkeleton label="Loading your stats" sections={6} />}

      {stats.status === 'error' && <LoadError message={COPY.loadError} onRetry={stats.reload} />}

      {ready && (
        <article className="flex flex-col gap-6">
          <StatsSummary
            figures={[
              { label: 'Sent', value: String(ready.summary.sent) },
              { label: 'Rated', value: String(ready.summary.rated) },
              { label: 'Average you give', value: summaryAverage(ready.summary.averageGiven) },
              { label: 'Average you get', value: summaryAverage(ready.summary.averageReceived) },
            ]}
          />
          {nothingYet ? (
            <p className="text-sm text-muted">{COPY.nothingYet}</p>
          ) : (
            <>
              <StatsSection {...COPY.mostActiveIn}>
                {ready.mostActiveIn.map((entry) => (
                  <CommunityRow
                    key={entry.community.id}
                    rank={entry.rank}
                    community={entry.community}
                    value={`${plural(entry.posts, 'post', 'posts')} · ${plural(entry.ratings, 'rating', 'ratings')}`}
                  />
                ))}
              </StatsSection>
              <StatsSection {...COPY.sentMostTo}>
                {ready.sentMostTo.map((entry) => (
                  <PersonCountRow
                    key={entry.user.id}
                    entry={entry}
                    value={plural(entry.count, 'song', 'songs')}
                  />
                ))}
              </StatsSection>
              <StatsSection {...COPY.gotMostFrom}>
                {ready.gotMostFrom.map((entry) => (
                  <PersonCountRow
                    key={entry.user.id}
                    entry={entry}
                    value={plural(entry.count, 'song', 'songs')}
                  />
                ))}
              </StatsSection>
              <StatsSection {...COPY.tasteYouLove}>
                {ready.tasteYouLove.map((entry) => (
                  <PersonAverageRow key={entry.user.id} entry={entry} />
                ))}
              </StatsSection>
              <StatsSection {...COPY.biggestFans}>
                {ready.biggestFans.map((entry) => (
                  <PersonAverageRow key={entry.user.id} entry={entry} />
                ))}
              </StatsSection>
              <StatsSection {...COPY.yourTopRated}>
                {ready.yourTopRated.map((post) => (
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
