import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommunityStats as Stats, StatsPost } from '../api/stats';
import { COMMUNITY_STATS_COPY as COPY } from '../lib/statsCopy';
import { useAuthStore } from '../stores/auth';
import { httpError, makeSession, makeUser, networkError, resetAuthStore } from '../test/fixtures';
import { CommunityStats } from './CommunityStats';

/** Community Stats — docs/features/analytics.md §5.2 and §7. */

const { getCommunityStats } = vi.hoisted(() => ({ getCommunityStats: vi.fn() }));
vi.mock('../api/stats', () => ({ getCommunityStats }));

const ID = '0b7f6c2e-9d4a-4c1e-8a35-5f2d9e1b7c40';
const VIEWER = makeUser();
const DANA = {
  id: 'b1d7c2e4-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  displayName: 'Dana',
  profilePictureUrl: null,
};
const NOAM = {
  id: 'c2e8d3f5-2b3c-4d4e-9f0a-1b2c3d4e5f60',
  displayName: 'Noam',
  profilePictureUrl: null,
};

const SONG: StatsPost = {
  id: 'post-1',
  author: DANA,
  sourceService: 'SPOTIFY',
  platform: null,
  kind: 'TRACK',
  title: 'So What',
  artist: 'Miles Davis',
  coverArtUrl: null,
  average: 8.7,
  ratingCount: 4,
  rank: 1,
};

function stats(overrides: Partial<Stats> = {}): Stats {
  return {
    community: { id: ID, name: 'Friday Jazz', photoUrl: null },
    summary: { posts: 5, ratings: 9, average: 8.1 },
    topSharers: [
      { user: DANA, count: 3, rank: 1 },
      { user: NOAM, count: 1, rank: 2 },
    ],
    topRaters: [{ user: NOAM, count: 1, rank: 1 }],
    bestTaste: [{ user: DANA, average: 8.7, ratingCount: 4, rank: 1 }],
    topRated: [SONG],
    ...overrides,
  };
}

function renderStats() {
  return render(
    <MemoryRouter initialEntries={[`/communities/${ID}/stats`]}>
      <Routes>
        <Route path="/communities/:id/stats" element={<CommunityStats />} />
      </Routes>
    </MemoryRouter>,
  );
}

const section = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.getState().setSession(makeSession({ user: VIEWER }));
});

afterEach(() => {
  cleanup();
  resetAuthStore();
});

describe('Community Stats', () => {
  it('shows a skeleton while loading, and asks for the id in the URL', () => {
    // Arrange
    getCommunityStats.mockReturnValue(new Promise(() => {}));

    // Act
    renderStats();

    // Assert
    expect(screen.getByRole('status', { name: 'Loading the stats' })).toBeInTheDocument();
    expect(getCommunityStats).toHaveBeenCalledWith(ID);
  });

  it('renders the heading, the summary and the four sections with ranks and values', async () => {
    // Arrange
    getCommunityStats.mockResolvedValue(stats());

    // Act
    renderStats();

    // Assert
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday Jazz stats' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Posts').nextSibling).toHaveTextContent('5');
    expect(screen.getByText('Average rating').nextSibling).toHaveTextContent('8.1');
    const sharers = within(section(COPY.topSharers.title)).getAllByRole('listitem');
    expect(sharers[0]).toHaveTextContent(/Rank 1.*Dana.*3 posts/);
    expect(sharers[1]).toHaveTextContent(/Rank 2.*Noam.*1 post/);
    expect(within(section(COPY.topRaters.title)).getByText('1 rating')).toBeInTheDocument();
    expect(within(section(COPY.bestTaste.title)).getByText('8.7 · 4 ratings')).toBeInTheDocument();
    const song = within(section(COPY.topRated.title));
    expect(song.getByText('So What')).toBeInTheDocument();
    expect(song.getByText('Miles Davis')).toBeInTheDocument();
  });

  it('links a person to their profile and a song to Post Detail', async () => {
    // Arrange
    getCommunityStats.mockResolvedValue(stats());

    // Act
    renderStats();

    // Assert
    const sharers = within(await screen.findByRole('region', { name: COPY.topSharers.title }));
    expect(sharers.getByRole('link', { name: 'Dana' })).toHaveAttribute(
      'href',
      `/users/${DANA.id}`,
    );
    expect(within(section(COPY.topRated.title)).getByRole('link')).toHaveAttribute(
      'href',
      '/posts/post-1',
    );
  });

  it('shows each empty section its own line', async () => {
    // Arrange
    getCommunityStats.mockResolvedValue(
      stats({ topSharers: [], topRaters: [], bestTaste: [], topRated: [] }),
    );

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText(COPY.topSharers.empty)).toBeInTheDocument();
    expect(screen.getByText(COPY.topRaters.empty)).toBeInTheDocument();
    expect(screen.getByText(COPY.bestTaste.empty)).toBeInTheDocument();
    expect(screen.getByText(COPY.topRated.empty)).toBeInTheDocument();
  });

  it('shows one line instead of the sections in a community with no posts', async () => {
    // Arrange
    getCommunityStats.mockResolvedValue(
      stats({
        summary: { posts: 0, ratings: 0, average: null },
        topSharers: [],
        topRaters: [],
        bestTaste: [],
        topRated: [],
      }),
    );

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText(COPY.noPosts)).toBeInTheDocument();
    expect(screen.getByText('Average rating').nextSibling).toHaveTextContent('None');
    expect(screen.queryByRole('region', { name: COPY.topSharers.title })).not.toBeInTheDocument();
  });

  it('shows "Shared from" for a pending post with no title', async () => {
    // Arrange
    getCommunityStats.mockResolvedValue(
      stats({ topRated: [{ ...SONG, title: null, artist: null }] }),
    );

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText('Shared from Spotify')).toBeInTheDocument();
  });

  it('shows the not-found page on 404', async () => {
    // Arrange
    getCommunityStats.mockRejectedValue(httpError(404, 'Community not found.'));

    // Act
    renderStats();

    // Assert
    expect(
      await screen.findByRole('heading', { name: "This page doesn't exist" }),
    ).toBeInTheDocument();
  });

  it('shows the error state on another failure, and Try again reloads', async () => {
    // Arrange
    getCommunityStats.mockRejectedValueOnce(networkError()).mockResolvedValue(stats());

    // Act
    renderStats();
    expect(await screen.findByText(COPY.loadError)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // Assert
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday Jazz stats' }),
    ).toBeInTheDocument();
    expect(getCommunityStats).toHaveBeenCalledTimes(2);
  });
});
