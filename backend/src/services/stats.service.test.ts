import type { User } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../utils/AppError.js';
import { getCommunityStats, getMyStats } from './stats.service.js';

/**
 * Every branch of the stats service, Prisma mocked — docs/features/analytics.md
 * §7. The same rules are proven against a real database in
 * routes/stats.integration.test.ts.
 */

const { db } = vi.hoisted(() => ({
  db: {
    community: { findUnique: vi.fn() },
    communityMember: { findUnique: vi.fn(), findMany: vi.fn() },
    post: { findMany: vi.fn() },
    rating: { findMany: vi.fn() },
    friend: { findMany: vi.fn() },
  },
}));
vi.mock('../db/prisma.js', () => ({ prisma: db }));

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = { id: ME, displayName: 'Me', preferredService: 'SPOTIFY' } as User;
const NOT_ONBOARDED = { ...USER, displayName: null, preferredService: null } as User;
const COMMUNITY = '22222222-2222-4222-8222-222222222222';

const person = (id: string) => ({ id, displayName: id, profilePictureUrl: null });
const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 12, minute));

let nextPost = 0;
/** A post as the service selects it, with its ratings as `[raterId, score]` pairs. */
function post(
  authorId: string,
  ratings: Array<[string, number]> = [],
  extra: { communityId?: string | null; recipientId?: string | null; createdAt?: Date } = {},
) {
  nextPost += 1;
  return {
    id: `post-${nextPost}`,
    sourceService: 'SPOTIFY',
    linkPlatform: null,
    kind: 'TRACK',
    songTitle: `Song ${nextPost}`,
    songArtist: 'Band',
    songCoverArtUrl: null,
    author: person(authorId),
    communityId: COMMUNITY,
    recipientId: null,
    createdAt: at(nextPost),
    ...extra,
    ratings: ratings.map(([userId, score], index) => ({ userId, score, createdAt: at(index) })),
  };
}

async function expectAppError(promise: Promise<unknown>, statusCode: number) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ statusCode });
}

beforeEach(() => {
  vi.resetAllMocks();
  nextPost = 0;
});

describe('getCommunityStats', () => {
  function arrange(members: string[], posts: ReturnType<typeof post>[]) {
    db.communityMember.findUnique.mockResolvedValue({ role: 'MEMBER' });
    db.community.findUnique.mockResolvedValue({
      id: COMMUNITY,
      name: 'Jazz',
      photoUpdatedAt: null,
    });
    db.communityMember.findMany.mockResolvedValue(members.map((id) => ({ user: person(id) })));
    db.post.findMany.mockResolvedValue(posts);
  }

  it('counts the summary and returns the community for the heading', async () => {
    // Arrange
    arrange(
      [ME, 'dana'],
      [
        post('dana', [
          [ME, 8],
          [ME, 9],
        ]),
        post(ME),
      ],
    );

    // Act
    const stats = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(stats.community).toEqual({ id: COMMUNITY, name: 'Jazz', photoUrl: null });
    expect(stats.summary).toEqual({ posts: 2, ratings: 2, average: 8.5 });
  });

  it('has a null average and empty lists in a community with no posts', async () => {
    // Arrange
    arrange([ME], []);

    // Act
    const stats = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(stats.summary).toEqual({ posts: 0, ratings: 0, average: null });
    expect(stats.topSharers).toEqual([]);
    expect(stats.topRaters).toEqual([]);
    expect(stats.bestTaste).toEqual([]);
    expect(stats.topRated).toEqual([]);
  });

  it('ranks top sharers, at most three, leaving out members with no post', async () => {
    // Arrange
    arrange(
      ['a', 'b', 'c', 'd', 'quiet'],
      [post('a'), post('a'), post('a'), post('b'), post('b'), post('c'), post('d')],
    );

    // Act
    const { topSharers } = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(topSharers.map((entry) => [entry.user.id, entry.count, entry.rank])).toEqual([
      ['a', 3, 1],
      ['b', 2, 2],
      ['c', 1, 3],
    ]);
    expect(topSharers[0]?.user).toEqual({ id: 'a', displayName: 'a', profilePictureUrl: null });
  });

  it('leaves a person who left out of the people lists, but counts their posts in the summary and Top-rated songs', async () => {
    // Arrange: 'gone' is not a member any more.
    arrange(
      [ME, 'dana'],
      [
        post('gone', [
          [ME, 9],
          ['dana', 9],
          [ME, 9],
        ]),
        post('dana'),
      ],
    );

    // Act
    const stats = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(stats.summary.posts).toBe(2);
    expect(stats.topSharers.map((entry) => entry.user.id)).toEqual(['dana']);
    expect(stats.bestTaste).toEqual([]);
    expect(stats.topRated.map((entry) => entry.author.id)).toEqual(['gone']);
  });

  it('ranks top raters by the ratings they gave in this community', async () => {
    // Arrange
    arrange(
      [ME, 'dana', 'noam'],
      [
        post('dana', [
          [ME, 7],
          ['noam', 6],
        ]),
        post('noam', [[ME, 5]]),
      ],
    );

    // Act
    const { topRaters } = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(topRaters.map((entry) => [entry.user.id, entry.count])).toEqual([
      [ME, 2],
      ['noam', 1],
    ]);
  });

  it('needs three ratings for Best taste: two leave a member out, three bring them in', async () => {
    // Arrange
    arrange(
      [ME, 'two', 'three'],
      [
        post('two', [
          [ME, 10],
          [ME, 10],
        ]),
        post('three', [
          [ME, 6],
          [ME, 7],
          [ME, 8],
        ]),
      ],
    );

    // Act
    const { bestTaste } = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(bestTaste).toEqual([{ user: person('three'), average: 7, ratingCount: 3, rank: 1 }]);
  });

  it('needs two ratings for Top-rated songs and shapes each song field by field', async () => {
    // Arrange
    const one = post('dana', [[ME, 10]]);
    const two = post('dana', [
      [ME, 8],
      ['noam', 9],
    ]);
    arrange([ME, 'dana', 'noam'], [one, two]);

    // Act
    const { topRated } = await getCommunityStats(USER, COMMUNITY);

    // Assert
    expect(topRated).toEqual([
      {
        id: two.id,
        author: person('dana'),
        sourceService: 'SPOTIFY',
        platform: null,
        kind: 'TRACK',
        title: two.songTitle,
        artist: 'Band',
        coverArtUrl: null,
        average: 8.5,
        ratingCount: 2,
        rank: 1,
      },
    ]);
  });

  it('throws 404 "Community not found." for a non-member and reads nothing else', async () => {
    // Arrange
    db.communityMember.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expectAppError(getCommunityStats(USER, COMMUNITY), 404);
    expect(db.post.findMany).not.toHaveBeenCalled();
  });

  it('throws 404 when the community is gone by the time it is read', async () => {
    // Arrange
    arrange([ME], []);
    db.community.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expectAppError(getCommunityStats(USER, COMMUNITY), 404);
  });
});

describe('getMyStats', () => {
  interface Arrange {
    friends?: string[];
    memberships?: Array<{ id: string; name: string }>;
    myPosts?: ReturnType<typeof post>[];
    myRatings?: Array<{ score: number; authorId: string; communityId: string | null }>;
    received?: string[];
  }

  function arrange({
    friends = [],
    memberships = [],
    myPosts = [],
    myRatings = [],
    received = [],
  }: Arrange) {
    db.friend.findMany.mockResolvedValue(
      friends.map((id, index) =>
        // Both directions of a friendship read the same.
        index % 2 === 0
          ? { requester: person(ME), addressee: person(id) }
          : { requester: person(id), addressee: person(ME) },
      ),
    );
    db.communityMember.findMany.mockResolvedValue(
      memberships.map((community) => ({ community: { ...community, photoUpdatedAt: null } })),
    );
    db.post.findMany.mockImplementation(({ where }: { where: { authorId?: string } }) =>
      Promise.resolve(
        where.authorId
          ? myPosts
          : received.map((authorId, index) => ({ authorId, createdAt: at(index) })),
      ),
    );
    db.rating.findMany.mockResolvedValue(
      myRatings.map((rating, index) => ({
        score: rating.score,
        createdAt: at(index),
        post: { authorId: rating.authorId, communityId: rating.communityId },
      })),
    );
  }

  it('gives a new user zeros, null averages and six empty lists', async () => {
    // Arrange
    arrange({});

    // Act
    const stats = await getMyStats(USER);

    // Assert
    expect(stats).toEqual({
      summary: { sent: 0, rated: 0, averageGiven: null, ratingsReceived: 0, averageReceived: null },
      mostActiveIn: [],
      sentMostTo: [],
      gotMostFrom: [],
      tasteYouLove: [],
      biggestFans: [],
      yourTopRated: [],
    });
  });

  it('counts community and direct posts as sent, and both averages', async () => {
    // Arrange
    arrange({
      friends: ['dana'],
      myPosts: [
        post(ME, [['dana', 8]]),
        post(ME, [['dana', 6]], { communityId: null, recipientId: 'dana' }),
      ],
      myRatings: [{ score: 9, authorId: 'dana', communityId: COMMUNITY }],
    });

    // Act
    const { summary } = await getMyStats(USER);

    // Assert
    expect(summary).toEqual({
      sent: 2,
      rated: 1,
      averageGiven: 9,
      ratingsReceived: 2,
      averageReceived: 7,
    });
  });

  it('sums posts and ratings per community and leaves out a community the user left', async () => {
    // Arrange
    arrange({
      memberships: [{ id: COMMUNITY, name: 'Jazz' }],
      myPosts: [post(ME), post(ME, [], { communityId: 'left-one' })],
      myRatings: [
        { score: 7, authorId: 'dana', communityId: COMMUNITY },
        { score: 7, authorId: 'dana', communityId: 'left-one' },
        { score: 7, authorId: 'dana', communityId: null },
      ],
    });

    // Act
    const { mostActiveIn } = await getMyStats(USER);

    // Assert
    expect(mostActiveIn).toEqual([
      { community: { id: COMMUNITY, name: 'Jazz', photoUrl: null }, posts: 1, ratings: 1, rank: 1 },
    ]);
  });

  it('counts direct recommendations sent and received per current friend only', async () => {
    // Arrange
    arrange({
      friends: ['dana', 'noam'],
      myPosts: [
        post(ME, [], { communityId: null, recipientId: 'dana' }),
        post(ME, [], { communityId: null, recipientId: 'dana' }),
        post(ME, [], { communityId: null, recipientId: 'ex' }),
        post(ME),
      ],
      received: ['noam', 'ex', 'ex'],
    });

    // Act
    const { sentMostTo, gotMostFrom } = await getMyStats(USER);

    // Assert
    expect(sentMostTo.map((entry) => [entry.user.id, entry.count])).toEqual([['dana', 2]]);
    expect(gotMostFrom.map((entry) => [entry.user.id, entry.count])).toEqual([['noam', 1]]);
  });

  it("averages the user's ratings of a friend's direct and community posts, from three", async () => {
    // Arrange
    arrange({
      friends: ['dana', 'noam'],
      myRatings: [
        { score: 9, authorId: 'dana', communityId: COMMUNITY },
        { score: 8, authorId: 'dana', communityId: null },
        { score: 10, authorId: 'dana', communityId: COMMUNITY },
        { score: 10, authorId: 'noam', communityId: COMMUNITY },
        { score: 10, authorId: 'noam', communityId: COMMUNITY },
        { score: 10, authorId: 'ex', communityId: COMMUNITY },
        { score: 10, authorId: 'ex', communityId: COMMUNITY },
        { score: 10, authorId: 'ex', communityId: COMMUNITY },
      ],
    });

    // Act
    const { tasteYouLove } = await getMyStats(USER);

    // Assert
    expect(tasteYouLove).toEqual([{ user: person('dana'), average: 9, ratingCount: 3, rank: 1 }]);
  });

  it("averages a friend's ratings of the user's posts, from three, leaving out ex-friends", async () => {
    // Arrange
    arrange({
      friends: ['dana'],
      myPosts: [
        post(ME, [
          ['dana', 7],
          ['ex', 10],
        ]),
        post(ME, [
          ['dana', 8],
          ['ex', 10],
        ]),
        post(
          ME,
          [
            ['dana', 9],
            ['ex', 10],
          ],
          { communityId: null, recipientId: 'dana' },
        ),
      ],
    });

    // Act
    const { biggestFans } = await getMyStats(USER);

    // Assert
    expect(biggestFans).toEqual([{ user: person('dana'), average: 8, ratingCount: 3, rank: 1 }]);
  });

  it("ranks the user's own posts from two ratings", async () => {
    // Arrange
    const rated = post(ME, [
      ['dana', 9],
      ['noam', 7],
    ]);
    arrange({ myPosts: [rated, post(ME, [['dana', 10]])] });

    // Act
    const { yourTopRated } = await getMyStats(USER);

    // Assert
    expect(yourTopRated.map((entry) => [entry.id, entry.average, entry.ratingCount])).toEqual([
      [rated.id, 8, 2],
    ]);
  });

  it('throws 403 "Finish your profile first." before onboarding and reads nothing', async () => {
    // Act & Assert
    await expectAppError(getMyStats(NOT_ONBOARDED), 403);
    expect(db.post.findMany).not.toHaveBeenCalled();
  });
});
