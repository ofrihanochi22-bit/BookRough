import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MyStats as Stats } from '../api/stats';
import { MY_STATS_COPY as COPY } from '../lib/statsCopy';
import { useAuthStore } from '../stores/auth';
import { makeSession, makeUser, networkError, resetAuthStore } from '../test/fixtures';
import { MyStats } from './MyStats';

/** Your Stats — docs/features/analytics.md §5.4 and §7. */

const { getMyStats } = vi.hoisted(() => ({ getMyStats: vi.fn() }));
vi.mock('../api/stats', () => ({ getMyStats }));

const DANA = {
  id: 'b1d7c2e4-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  displayName: 'Dana',
  profilePictureUrl: null,
};
const JAZZ = { id: '0b7f6c2e-9d4a-4c1e-8a35-5f2d9e1b7c40', name: 'Friday Jazz', photoUrl: null };

const EMPTY: Stats = {
  summary: { sent: 0, rated: 0, averageGiven: null, ratingsReceived: 0, averageReceived: null },
  mostActiveIn: [],
  sentMostTo: [],
  gotMostFrom: [],
  tasteYouLove: [],
  biggestFans: [],
  yourTopRated: [],
};

function stats(overrides: Partial<Stats> = {}): Stats {
  return {
    summary: { sent: 6, rated: 12, averageGiven: 7.4, ratingsReceived: 9, averageReceived: 8.2 },
    mostActiveIn: [{ community: JAZZ, posts: 5, ratings: 12, rank: 1 }],
    sentMostTo: [{ user: DANA, count: 4, rank: 1 }],
    gotMostFrom: [{ user: DANA, count: 1, rank: 1 }],
    tasteYouLove: [{ user: DANA, average: 9, ratingCount: 3, rank: 1 }],
    biggestFans: [{ user: DANA, average: 8.5, ratingCount: 4, rank: 1 }],
    yourTopRated: [
      {
        id: 'post-1',
        author: { id: 'me', displayName: 'Me', profilePictureUrl: null },
        sourceService: 'SPOTIFY',
        platform: null,
        kind: 'TRACK',
        title: 'Blue in Green',
        artist: 'Miles Davis',
        coverArtUrl: null,
        average: 9.5,
        ratingCount: 2,
        rank: 1,
      },
    ],
    ...overrides,
  };
}

function renderStats() {
  return render(
    <MemoryRouter>
      <MyStats />
    </MemoryRouter>,
  );
}

const section = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.getState().setSession(makeSession({ user: makeUser() }));
});

afterEach(() => {
  cleanup();
  resetAuthStore();
});

describe('Your Stats', () => {
  it('shows a skeleton while loading', () => {
    // Arrange
    getMyStats.mockReturnValue(new Promise(() => {}));

    // Act
    renderStats();

    // Assert
    expect(screen.getByRole('status', { name: 'Loading your stats' })).toBeInTheDocument();
  });

  it('renders the summary and the six sections', async () => {
    // Arrange
    getMyStats.mockResolvedValue(stats());

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText('Average you get')).toBeInTheDocument();
    expect(screen.getByText('Sent').nextSibling).toHaveTextContent('6');
    expect(screen.getByText('Average you give').nextSibling).toHaveTextContent('7.4');
    const community = within(section(COPY.mostActiveIn.title));
    expect(community.getByText('5 posts · 12 ratings')).toBeInTheDocument();
    expect(community.getByRole('link')).toHaveAttribute('href', `/communities/${JAZZ.id}`);
    expect(within(section(COPY.sentMostTo.title)).getByText('4 songs')).toBeInTheDocument();
    expect(within(section(COPY.gotMostFrom.title)).getByText('1 song')).toBeInTheDocument();
    expect(
      within(section(COPY.tasteYouLove.title)).getByText('9.0 · 3 ratings'),
    ).toBeInTheDocument();
    expect(
      within(section(COPY.biggestFans.title)).getByRole('link', { name: 'Dana' }),
    ).toHaveAttribute('href', `/users/${DANA.id}`);
    expect(within(section(COPY.yourTopRated.title)).getByText('Blue in Green')).toBeInTheDocument();
  });

  it('shows each empty section its own line', async () => {
    // Arrange
    getMyStats.mockResolvedValue({ ...EMPTY, summary: { ...EMPTY.summary, sent: 1 } });

    // Act
    renderStats();

    // Assert
    for (const key of [
      'mostActiveIn',
      'sentMostTo',
      'gotMostFrom',
      'tasteYouLove',
      'biggestFans',
      'yourTopRated',
    ] as const) {
      expect(await screen.findByText(COPY[key].empty)).toBeInTheDocument();
    }
  });

  it('shows one line for a new user', async () => {
    // Arrange
    getMyStats.mockResolvedValue(EMPTY);

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText(COPY.nothingYet)).toBeInTheDocument();
    expect(screen.getByText('Average you give').nextSibling).toHaveTextContent('None');
    expect(screen.queryByRole('region', { name: COPY.mostActiveIn.title })).not.toBeInTheDocument();
  });

  it('keeps the sections for a user who has only received recommendations', async () => {
    // Arrange
    getMyStats.mockResolvedValue({ ...EMPTY, gotMostFrom: [{ user: DANA, count: 2, rank: 1 }] });

    // Act
    renderStats();

    // Assert
    expect(await screen.findByText('2 songs')).toBeInTheDocument();
    expect(screen.queryByText(COPY.nothingYet)).not.toBeInTheDocument();
  });

  it('shows the error state, and Try again reloads', async () => {
    // Arrange
    getMyStats.mockRejectedValueOnce(networkError()).mockResolvedValue(stats());

    // Act
    renderStats();
    expect(await screen.findByText(COPY.loadError)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // Assert
    expect(await screen.findByText('Blue in Green')).toBeInTheDocument();
    expect(getMyStats).toHaveBeenCalledTimes(2);
  });
});
