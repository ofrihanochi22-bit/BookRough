import type { User } from '@prisma/client';

import { prisma } from '../db/prisma.js';
import { type MemberUser, memberUserSelect, toMemberUser } from '../utils/communityMember.js';
import {
  type StatsCommunity,
  type StatsPost,
  statsPostSelect,
  toStatsCommunity,
  toStatsPost,
} from '../utils/statsViews.js';
import { AppError } from '../utils/AppError.js';
import { COMMUNITY_NOT_FOUND, requireMember } from './communityAccess.js';
import { requireOnboarded } from './profile.service.js';
import {
  averageOf,
  type CountRow,
  MIN_PERSON_RATINGS,
  MIN_POST_RATINGS,
  rankAverages,
  rankCounts,
  type ScoreRow,
  tallyAverages,
  tallyCounts,
} from './statsRanking.js';

/**
 * Community and personal stats — docs/features/analytics.md (UC-24). Every
 * figure is all-time and computed when read, from narrow selects combined
 * here (§6): a friend group's community or user has hundreds of rows, not
 * millions, so no stored table, cache or raw SQL is needed.
 */

export interface PersonCount {
  user: MemberUser;
  count: number;
  rank: number;
}

export interface PersonAverage {
  user: MemberUser;
  average: number;
  ratingCount: number;
  rank: number;
}

export interface CommunityStats {
  community: StatsCommunity;
  summary: { posts: number; ratings: number; average: number | null };
  topSharers: PersonCount[];
  topRaters: PersonCount[];
  bestTaste: PersonAverage[];
  topRated: StatsPost[];
}

export interface MyStats {
  summary: {
    sent: number;
    rated: number;
    averageGiven: number | null;
    ratingsReceived: number;
    averageReceived: number | null;
  };
  mostActiveIn: { community: StatsCommunity; posts: number; ratings: number; rank: number }[];
  sentMostTo: PersonCount[];
  gotMostFrom: PersonCount[];
  tasteYouLove: PersonAverage[];
  biggestFans: PersonAverage[];
  yourTopRated: StatsPost[];
}

const ratingFields = { userId: true, score: true, createdAt: true } as const;

/** Keeps only rows whose key is in `allowed` — current members, or current friends. */
function within<T extends { key: string }>(rows: readonly T[], allowed: ReadonlySet<string>): T[] {
  return rows.filter((row) => allowed.has(row.key));
}

function personCounts(rows: readonly CountRow[], people: Map<string, MemberUser>): PersonCount[] {
  return rankCounts(tallyCounts(within(rows, new Set(people.keys())))).map((tally) => ({
    user: people.get(tally.key) as MemberUser,
    count: tally.count,
    rank: tally.rank,
  }));
}

function personAverages(
  rows: readonly ScoreRow[],
  people: Map<string, MemberUser>,
): PersonAverage[] {
  const tallies = tallyAverages(within(rows, new Set(people.keys())), MIN_PERSON_RATINGS);
  return rankAverages(tallies).map((tally) => ({
    user: people.get(tally.key) as MemberUser,
    average: tally.average,
    ratingCount: tally.ratingCount,
    rank: tally.rank,
  }));
}

type RatedPost = Parameters<typeof toStatsPost>[0] & {
  ratings: { userId: string; score: number; createdAt: Date }[];
};

/** Posts by their average rating, from two ratings (§4.1). */
function topRatedPosts(posts: readonly RatedPost[]): StatsPost[] {
  const byId = new Map(posts.map((post) => [post.id, post]));
  const rows = posts.flatMap((post) =>
    post.ratings.map((rating) => ({ key: post.id, score: rating.score, at: rating.createdAt })),
  );
  return rankAverages(tallyAverages(rows, MIN_POST_RATINGS)).map((tally) =>
    toStatsPost(byId.get(tally.key) as RatedPost, tally),
  );
}

/** GET /api/communities/:id/stats — any current member (§4.2). */
export async function getCommunityStats(user: User, communityId: string): Promise<CommunityStats> {
  await requireMember(user, communityId);

  const [community, members, posts] = await Promise.all([
    prisma.community.findUnique({
      where: { id: communityId },
      select: { id: true, name: true, photoUpdatedAt: true },
    }),
    prisma.communityMember.findMany({
      where: { communityId },
      select: { user: { select: memberUserSelect } },
    }),
    prisma.post.findMany({
      where: { communityId },
      select: { ...statsPostSelect, createdAt: true, ratings: { select: ratingFields } },
    }),
  ]);

  if (!community) {
    // Deleted between the membership check and this read.
    throw new AppError(COMMUNITY_NOT_FOUND, 404);
  }

  // People lists rank current members only; a leaver's posts still count in
  // the summary and in Top-rated songs, as they still show in the feed (§4.2).
  const people = new Map(members.map(({ user: member }) => [member.id, toMemberUser(member)]));
  const ratings = posts.flatMap((post) =>
    post.ratings.map((rating) => ({ ...rating, authorId: post.author.id })),
  );

  return {
    community: toStatsCommunity(community),
    summary: {
      posts: posts.length,
      ratings: ratings.length,
      average: averageOf(ratings.map((rating) => rating.score)),
    },
    topSharers: personCounts(
      posts.map((post) => ({ key: post.author.id, at: post.createdAt })),
      people,
    ),
    topRaters: personCounts(
      ratings.map((rating) => ({ key: rating.userId, at: rating.createdAt })),
      people,
    ),
    bestTaste: personAverages(
      ratings.map((rating) => ({
        key: rating.authorId,
        score: rating.score,
        at: rating.createdAt,
      })),
      people,
    ),
    topRated: topRatedPosts(posts),
  };
}

/** The caller's accepted friends, whichever side sent the request. */
async function currentFriends(userId: string): Promise<Map<string, MemberUser>> {
  const rows = await prisma.friend.findMany({
    where: { status: 'ACCEPTED', OR: [{ requesterId: userId }, { addresseeId: userId }] },
    select: {
      requester: { select: memberUserSelect },
      addressee: { select: memberUserSelect },
    },
  });
  return new Map(
    rows.map((row) => {
      const other = row.requester.id === userId ? row.addressee : row.requester;
      return [other.id, toMemberUser(other)];
    }),
  );
}

/** GET /api/users/me/stats — only ever the caller's own (§4.3). */
export async function getMyStats(user: User): Promise<MyStats> {
  requireOnboarded(user);

  const [friends, memberships, myPosts, myRatings, received] = await Promise.all([
    currentFriends(user.id),
    prisma.communityMember.findMany({
      where: { userId: user.id },
      select: { community: { select: { id: true, name: true, photoUpdatedAt: true } } },
    }),
    prisma.post.findMany({
      where: { authorId: user.id },
      select: {
        ...statsPostSelect,
        communityId: true,
        recipientId: true,
        createdAt: true,
        ratings: { select: ratingFields },
      },
    }),
    prisma.rating.findMany({
      where: { userId: user.id },
      select: {
        score: true,
        createdAt: true,
        post: { select: { authorId: true, communityId: true } },
      },
    }),
    prisma.post.findMany({
      where: { recipientId: user.id },
      select: { authorId: true, createdAt: true },
    }),
  ]);

  const ratingsOnMine = myPosts.flatMap((post) => post.ratings);

  return {
    summary: {
      sent: myPosts.length,
      rated: myRatings.length,
      averageGiven: averageOf(myRatings.map((rating) => rating.score)),
      ratingsReceived: ratingsOnMine.length,
      averageReceived: averageOf(ratingsOnMine.map((rating) => rating.score)),
    },
    mostActiveIn: mostActiveIn(memberships, myPosts, myRatings),
    sentMostTo: personCounts(
      myPosts.flatMap((post) =>
        post.recipientId ? [{ key: post.recipientId, at: post.createdAt }] : [],
      ),
      friends,
    ),
    gotMostFrom: personCounts(
      received.map((post) => ({ key: post.authorId, at: post.createdAt })),
      friends,
    ),
    tasteYouLove: personAverages(
      myRatings.map((rating) => ({
        key: rating.post.authorId,
        score: rating.score,
        at: rating.createdAt,
      })),
      friends,
    ),
    biggestFans: personAverages(
      ratingsOnMine.map((rating) => ({
        key: rating.userId,
        score: rating.score,
        at: rating.createdAt,
      })),
      friends,
    ),
    yourTopRated: topRatedPosts(myPosts),
  };
}

/** The caller's posts plus ratings per community they are still in (§4.3). */
function mostActiveIn(
  memberships: { community: { id: string; name: string; photoUpdatedAt: Date | null } }[],
  posts: { communityId: string | null; createdAt: Date }[],
  ratings: { createdAt: Date; post: { communityId: string | null } }[],
): MyStats['mostActiveIn'] {
  const communities = new Map(memberships.map(({ community }) => [community.id, community]));
  const postRows = posts.flatMap((post) =>
    post.communityId ? [{ key: post.communityId, at: post.createdAt }] : [],
  );
  const ratingRows = ratings.flatMap((rating) =>
    rating.post.communityId ? [{ key: rating.post.communityId, at: rating.createdAt }] : [],
  );
  const allowed = new Set(communities.keys());
  const postCounts = new Map(tallyCounts(within(postRows, allowed)).map((t) => [t.key, t.count]));
  const ratingCounts = new Map(
    tallyCounts(within(ratingRows, allowed)).map((t) => [t.key, t.count]),
  );
  return rankCounts(tallyCounts(within([...postRows, ...ratingRows], allowed))).map((tally) => ({
    community: toStatsCommunity(
      communities.get(tally.key) as (typeof memberships)[number]['community'],
    ),
    posts: postCounts.get(tally.key) ?? 0,
    ratings: ratingCounts.get(tally.key) ?? 0,
    rank: tally.rank,
  }));
}
