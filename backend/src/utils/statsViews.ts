import type { LinkPlatform, PostKind, StreamingService } from '@prisma/client';

import { communityPhotoUrl } from './communityPhotoUrl.js';
import { type MemberUser, memberUserSelect, toMemberUser } from './communityMember.js';

/**
 * The song a "top-rated" row shows — docs/features/analytics.md §4.1. The
 * fields a post card needs for its title line and cover, named as in
 * `PublicPost`, and nothing else: no links, no comment, no ids of other rows.
 */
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

/** What a stats community row shows: its cover and name. */
export interface StatsCommunity {
  id: string;
  name: string;
  photoUrl: string | null;
}

/** What Prisma must select for `toStatsPost` — and nothing more. */
export const statsPostSelect = {
  id: true,
  sourceService: true,
  linkPlatform: true,
  kind: true,
  songTitle: true,
  songArtist: true,
  songCoverArtUrl: true,
  author: { select: memberUserSelect },
} as const;

interface StatsPostFields {
  id: string;
  sourceService: StreamingService | null;
  linkPlatform: LinkPlatform | null;
  kind: PostKind | null;
  songTitle: string | null;
  songArtist: string | null;
  songCoverArtUrl: string | null;
  author: { id: string; displayName: string | null; profilePictureUrl: string | null };
}

/** Field by field, never a spread, like every serialiser here (CLAUDE.md §5). */
export function toStatsPost(
  post: StatsPostFields,
  place: { average: number; ratingCount: number; rank: number },
): StatsPost {
  return {
    id: post.id,
    author: toMemberUser(post.author),
    sourceService: post.sourceService,
    platform: post.linkPlatform,
    kind: post.kind,
    title: post.songTitle,
    artist: post.songArtist,
    coverArtUrl: post.songCoverArtUrl,
    average: place.average,
    ratingCount: place.ratingCount,
    rank: place.rank,
  };
}

export function toStatsCommunity(community: {
  id: string;
  name: string;
  photoUpdatedAt: Date | null;
}): StatsCommunity {
  return {
    id: community.id,
    name: community.name,
    photoUrl: communityPhotoUrl(community.id, community.photoUpdatedAt),
  };
}
