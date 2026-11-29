import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../app.js';
import { prisma } from '../db/prisma.js';
import { resetDatabase } from '../test/db.js';
import { signSessionToken } from '../utils/jwt.js';

/*
 * Community and personal stats — docs/features/analytics.md §7, against a
 * real database.
 */

const app = createApp();

const TRACK = 'https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv';
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

interface Person {
  id: string;
  cookie: string;
}

async function person(name: string, onboarded = true): Promise<Person> {
  const user = await prisma.user.create({
    data: {
      googleSub: `sub-${name}`,
      displayName: onboarded ? name : null,
      displayNameKey: onboarded ? name : null,
      preferredService: onboarded ? 'SPOTIFY' : null,
    },
  });
  return { id: user.id, cookie: `token=${signSessionToken(user.id)}` };
}

async function community(name: string, members: Person[]) {
  return prisma.community.create({
    data: {
      name,
      members: {
        create: members.map((who, index) => ({
          userId: who.id,
          role: index === 0 ? 'OWNER' : index === 1 ? 'ADMIN' : 'MEMBER',
        })),
      },
    },
  });
}

async function post(author: Person, target: { communityId: string } | { recipientId: string }) {
  const created = await prisma.post.create({
    data: {
      authorId: author.id,
      ...target,
      originalUrl: TRACK,
      sourceService: 'SPOTIFY',
      songTitle: 'Song',
    },
  });
  return created.id;
}

async function rate(who: Person, postId: string, score: number) {
  await prisma.rating.create({ data: { userId: who.id, postId, score } });
}

async function befriend(a: Person, b: Person) {
  await prisma.friend.create({
    data: { requesterId: a.id, addresseeId: b.id, status: 'ACCEPTED' },
  });
}

const communityStats = (who: Person | null, id: string) => {
  const call = request(app).get(`/api/communities/${id}/stats`);
  return who ? call.set('Cookie', who.cookie) : call;
};
const myStats = (who: Person | null) => {
  const call = request(app).get('/api/users/me/stats');
  return who ? call.set('Cookie', who.cookie) : call;
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/communities/:id/stats', () => {
  it('answers every member, whatever their role, with the §4.2 shape', async () => {
    // Arrange
    const [owner, admin, member] = await Promise.all([
      person('owner'),
      person('admin'),
      person('member'),
    ]);
    const jazz = await community('Jazz', [owner, admin, member]);
    const song = await post(member, { communityId: jazz.id });
    await post(member, { communityId: jazz.id });
    await post(owner, { communityId: jazz.id });
    await rate(owner, song, 9);
    await rate(admin, song, 8);

    // Act
    const responses = await Promise.all(
      [owner, admin, member].map((who) => communityStats(who, jazz.id)),
    );

    // Assert
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('success');
    }
    const data = responses[2]?.body.data;
    expect(data.community).toEqual({ id: jazz.id, name: 'Jazz', photoUrl: null });
    expect(data.summary).toEqual({ posts: 3, ratings: 2, average: 8.5 });
    expect(
      data.topSharers.map((entry: { user: { displayName: string }; count: number }) => [
        entry.user.displayName,
        entry.count,
      ]),
    ).toEqual([
      ['member', 2],
      ['owner', 1],
    ]);
    expect(data.topRaters).toHaveLength(2);
    expect(data.bestTaste).toEqual([]);
    expect(data.topRated).toHaveLength(1);
    expect(data.topRated[0]).toMatchObject({ id: song, average: 8.5, ratingCount: 2, rank: 1 });
  });

  it('sends only id, displayName and profilePictureUrl for a person', async () => {
    // Arrange
    const dana = await person('dana');
    const jazz = await community('Jazz', [dana]);
    await post(dana, { communityId: jazz.id });

    // Act
    const response = await communityStats(dana, jazz.id);

    // Assert
    expect(Object.keys(response.body.data.topSharers[0].user).sort()).toEqual([
      'displayName',
      'id',
      'profilePictureUrl',
    ]);
  });

  it('answers 401 without a session', async () => {
    // Act
    const response = await communityStats(null, UNKNOWN_UUID);

    // Assert
    expect(response.status).toBe(401);
  });

  it('answers 404 for a malformed id', async () => {
    // Arrange
    const dana = await person('dana');

    // Act
    const response = await communityStats(dana, 'not-a-uuid');

    // Assert
    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Community not found.');
  });

  it('answers 404 for a missing community', async () => {
    // Arrange
    const dana = await person('dana');

    // Act
    const response = await communityStats(dana, UNKNOWN_UUID);

    // Assert
    expect(response.status).toBe(404);
  });

  it('answers 404 to an outsider and to a member who was removed', async () => {
    // Arrange
    const [owner, outsider, removed] = await Promise.all([
      person('owner'),
      person('outsider'),
      person('removed'),
    ]);
    // Third, so they're a plain member: an admin can't be removed.
    const jazz = await community('Jazz', [owner, outsider, removed]);
    await prisma.communityMember.delete({
      where: { userId_communityId: { userId: outsider.id, communityId: jazz.id } },
    });
    const removal = await request(app)
      .delete(`/api/communities/${jazz.id}/members/${removed.id}`)
      .set('Cookie', owner.cookie);
    expect(removal.status).toBe(200);

    // Act
    const [asOutsider, asRemoved] = await Promise.all([
      communityStats(outsider, jazz.id),
      communityStats(removed, jazz.id),
    ]);

    // Assert
    expect(asOutsider.status).toBe(404);
    expect(asRemoved.status).toBe(404);
  });
});

describe('GET /api/users/me/stats', () => {
  it('returns the §4.3 shape from direct and community activity', async () => {
    // Arrange
    const [me, dana, stranger] = await Promise.all([
      person('me'),
      person('dana'),
      person('stranger'),
    ]);
    await befriend(me, dana);
    const jazz = await community('Jazz', [me, dana, stranger]);
    const mine = await post(me, { communityId: jazz.id });
    await post(me, { recipientId: dana.id });
    await post(dana, { recipientId: me.id });
    const danas = await Promise.all([1, 2, 3].map(() => post(dana, { communityId: jazz.id })));
    for (const id of danas) {
      await rate(me, id, 9);
    }
    await rate(dana, mine, 8);
    await rate(stranger, mine, 6);

    // Act
    const response = await myStats(me);

    // Assert
    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.summary).toEqual({
      sent: 2,
      rated: 3,
      averageGiven: 9,
      ratingsReceived: 2,
      averageReceived: 7,
    });
    expect(data.mostActiveIn).toEqual([
      { community: { id: jazz.id, name: 'Jazz', photoUrl: null }, posts: 1, ratings: 3, rank: 1 },
    ]);
    expect(data.sentMostTo).toEqual([
      { user: { id: dana.id, displayName: 'dana', profilePictureUrl: null }, count: 1, rank: 1 },
    ]);
    expect(data.gotMostFrom).toHaveLength(1);
    expect(data.tasteYouLove).toEqual([
      {
        user: { id: dana.id, displayName: 'dana', profilePictureUrl: null },
        average: 9,
        ratingCount: 3,
        rank: 1,
      },
    ]);
    expect(data.biggestFans).toEqual([]);
    expect(data.yourTopRated).toEqual([
      expect.objectContaining({ id: mine, average: 7, ratingCount: 2 }),
    ]);
  });

  it('leaves a friend out once unfriended', async () => {
    // Arrange
    const [me, dana] = await Promise.all([person('me'), person('dana')]);
    await befriend(me, dana);
    await post(me, { recipientId: dana.id });
    await prisma.friend.deleteMany({});

    // Act
    const response = await myStats(me);

    // Assert
    expect(response.status).toBe(200);
    expect(response.body.data.summary.sent).toBe(1);
    expect(response.body.data.sentMostTo).toEqual([]);
  });

  it('gives a new user zeros and empty lists', async () => {
    // Arrange
    const me = await person('me');

    // Act
    const response = await myStats(me);

    // Assert
    expect(response.status).toBe(200);
    expect(response.body.data.summary).toEqual({
      sent: 0,
      rated: 0,
      averageGiven: null,
      ratingsReceived: 0,
      averageReceived: null,
    });
    expect(response.body.data.mostActiveIn).toEqual([]);
  });

  it('answers 401 without a session', async () => {
    // Act
    const response = await myStats(null);

    // Assert
    expect(response.status).toBe(401);
  });

  it('answers 403 before onboarding', async () => {
    // Arrange
    const me = await person('me', false);

    // Act
    const response = await myStats(me);

    // Assert
    expect(response.status).toBe(403);
    expect(response.body.message).toBe('Finish your profile first.');
  });
});
