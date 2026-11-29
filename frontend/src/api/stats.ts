import type { StreamingService } from '../stores/auth';
import { api, type SuccessBody } from './client';
import type { MemberUser } from './membership';
import type { LinkPlatform, PostKind } from './posts';

/** Mirrors the backend's StatsPost: a song row on a stats screen (analytics.md §4.1). */
export interface StatsPost {
  id: string;
  author: MemberUser;
  sourceService: StreamingService | null;
  platform: LinkPlatform | null;
  kind: PostKind | null;
  title: string | null;
  artist: string | null;
  coverArtUrl: string | null;
  average: number;
  ratingCount: number;
  rank: number;
}

export interface StatsCommunity {
  id: string;
  name: string;
  photoUrl: string | null;
}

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

/** Mirrors GET /api/communities/:id/stats (analytics.md §4.2). */
export interface CommunityStats {
  community: StatsCommunity;
  summary: { posts: number; ratings: number; average: number | null };
  topSharers: PersonCount[];
  topRaters: PersonCount[];
  bestTaste: PersonAverage[];
  topRated: StatsPost[];
}

export interface ActiveCommunity {
  community: StatsCommunity;
  posts: number;
  ratings: number;
  rank: number;
}

/** Mirrors GET /api/users/me/stats (analytics.md §4.3). */
export interface MyStats {
  summary: {
    sent: number;
    rated: number;
    averageGiven: number | null;
    ratingsReceived: number;
    averageReceived: number | null;
  };
  mostActiveIn: ActiveCommunity[];
  sentMostTo: PersonCount[];
  gotMostFrom: PersonCount[];
  tasteYouLove: PersonAverage[];
  biggestFans: PersonAverage[];
  yourTopRated: StatsPost[];
}

/** The screen shows its own error state, so no toast. */
export async function getCommunityStats(communityId: string): Promise<CommunityStats> {
  const response = await api.get<SuccessBody<CommunityStats>>(
    `/communities/${encodeURIComponent(communityId)}/stats`,
    { skipErrorToast: true },
  );
  return response.data.data;
}

export async function getMyStats(): Promise<MyStats> {
  const response = await api.get<SuccessBody<MyStats>>('/users/me/stats', {
    skipErrorToast: true,
  });
  return response.data.data;
}
