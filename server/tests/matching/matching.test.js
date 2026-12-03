import { describe, it, expect } from 'vitest';

import {
  jaccardSimilarity,
  availabilityOverlap,
  computeExperienceScore,
  computeProximity,
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
  buildRolePreferenceProfile,
  computeFeedbackBoost,
} from '../../src/modules/matching/score.js';
import {
  MatchingDeckCache,
  buildDeckCacheKey,
} from '../../src/modules/matching/deck.cache.js';
import {
  getDeck,
  isSwipeStillBlocking,
  invalidateOnSwipe,
  invalidateOnProfileChange,
  invalidateOnBlock,
  invalidateOnEventParticipationChange,
  invalidateOnTeamChange,
} from '../../src/modules/matching/deck.service.js';
import { createDeckController } from '../../src/modules/matching/deck.controller.js';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const ONE_HOUR_AGO = new Date(NOW.getTime() - 60 * 60 * 1000);
const TEN_DAYS_AGO = new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000);
const TWO_DAYS_AGO = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000);

function makeQueryMock(rows) {
  return {
    populate: () => makeQueryMock(rows),
    lean: async () => rows,
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
  };
}

function createInMemoryModels(data) {
  const matchIdList = (queryIds, value) => {
    if (!queryIds || !queryIds.$in) return true;
    return queryIds.$in.map(String).includes(String(value));
  };

  return {
    User: {
      findById: (id) => makeQueryMock(data.users.find((u) => String(u._id) === String(id)) || null),
      find: (filter = {}) =>
        makeQueryMock(data.users.filter((u) => matchIdList(filter._id, u._id))),
    },
    Event: {
      findById: (id) => makeQueryMock(data.events.find((e) => String(e._id) === String(id)) || null),
    },
    EventParticipant: {
      findOne: (filter) =>
        makeQueryMock(
          data.participants.find(
            (p) =>
              String(p.eventId) === String(filter.eventId) &&
              String(p.userId) === String(filter.userId)
          ) || null
        ),
      find: (filter) =>
        makeQueryMock(
          data.participants.filter(
            (p) =>
              String(p.eventId) === String(filter.eventId) &&
              (!filter.status || p.status === filter.status)
          )
        ),
    },
    Swipe: {
      find: (filter) =>
        makeQueryMock(
          (data.swipes || []).filter(
            (s) =>
              String(s.eventId) === String(filter.eventId) &&
              String(s.fromUser) === String(filter.fromUser)
          )
        ),
    },
    Match: {
      find: (filter) =>
        makeQueryMock(
          (data.matches || []).filter(
            (m) =>
              String(m.eventId) === String(filter.eventId) &&
              m.users.map(String).includes(String(filter.users))
          )
        ),
    },
    Team: {
      find: (filter) =>
        makeQueryMock(
          (data.teams || []).filter((t) => String(t.eventId) === String(filter.eventId))
        ),
    },
    TeamMembership: {
      find: (filter) =>
        makeQueryMock(
          (data.teamMemberships || []).filter(
            (tm) => String(tm.eventId) === String(filter.eventId)
          )
        ),
    },
    Block: {
      find: (filter) =>
        makeQueryMock(
          (data.blocks || []).filter((b) =>
            (filter.$or || []).some(
              (cond) =>
                (cond.blockerId && String(b.blockerId) === String(cond.blockerId)) ||
                (cond.blockedId && String(b.blockedId) === String(cond.blockedId))
            )
          )
        ),
    },
  };
}

describe('score.js (PS10 exact specification + Member 2 schemas)', () => {
  it('matches the PS10 Aman -> Sara worked example with Member 2 availability object (score = 64)', () => {
    const aman = {
      skills: [{ skillId: { name: 'React' }, level: 4 }],
      roles: ['FRONTEND'],
      lookingForRoles: ['BACKEND', 'DESIGN'],
      interests: ['AI', 'EdTech'],
      availability: { slots: ['evenings', 'weekends'], mode: 'FLEXIBLE' },
      experienceLevel: 2,
      college: 'IIT Delhi',
    };
    const sara = {
      skills: [{ skillId: { name: 'Node.js' }, level: 4 }],
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI', 'HealthTech'],
      availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
      experienceLevel: 3,
      college: 'IIT Delhi',
    };

    const result = computeIndividualCompatibility(aman, sara);
    expect(result.score).toBe(64);
    expect(result.compatibilityScore).toBe(64);
    expect(result.why.complementarity).toBe(30.0);
    expect(result.why.interests).toBe(6.7);
    expect(result.why.availability).toBe(10.0);
    expect(result.why.experience).toBe(7.5);
    expect(result.why.proximity).toBe(10.0);
    expect(result.why.reasons.some((r) => r.includes('BACKEND'))).toBe(true);
    expect(result.why.reasons.some((r) => r.includes('FRONTEND'))).toBe(true);
  });

  it('returns 0 similarity safely for empty interest and availability sets', () => {
    expect(jaccardSimilarity([], ['AI', 'FinTech'])).toBe(0);
    expect(jaccardSimilarity(['AI'], [])).toBe(0);
    expect(availabilityOverlap({ slots: [] }, { slots: ['evenings'] })).toBe(0);
    expect(availabilityOverlap({ slots: ['evenings'] }, { slots: [] })).toBe(0);
    expect(availabilityOverlap(null, undefined)).toBe(0);
  });

  it('uses PS10 experience formula 1 - |A.level - B.level| / 4 and proximity tiers', () => {
    expect(computeExperienceScore(2, 3)).toBe(0.75);
    expect(computeExperienceScore(1, 4)).toBe(0.25);
    expect(computeExperienceScore(null, 3)).toBe(0.5);

    expect(computeProximity({ college: 'IIT Delhi' }, { college: 'IIT Delhi' }).score).toBe(1.0);
    expect(computeProximity({ city: 'New Delhi' }, { city: 'New Delhi' }).score).toBe(0.6);
    expect(computeProximity({ city: 'New Delhi' }, { city: 'Pune' }).score).toBe(0.3);
  });

  it('keeps compatibilityScore and why isolated from ranking boosts and penalties', () => {
    const aman = {
      roles: ['FRONTEND'],
      lookingForRoles: ['BACKEND'],
      interests: ['AI'],
      availability: { slots: [] },
      experienceLevel: 2,
      college: 'IIT Delhi',
    };
    const bob = {
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI'],
      availability: { slots: [] },
      experienceLevel: 2,
      college: 'IIT Delhi',
    };

    const base = computeIndividualCompatibility(aman, bob);
    const snapshot = structuredClone(base);

    const ranked = computeRankingScore(base.rawScore, {
      lastActiveAt: ONE_HOUR_AGO,
      viewCount: 5,
      availabilityRatio: base.breakdown.availability,
      now: NOW,
    });

    expect(base).toEqual(snapshot);
    expect(ranked.adjustments.activityBoost).toBe(3);
    expect(ranked.adjustments.repeatedViewPenalty).toBe(8);
    expect(ranked.adjustments.noAvailabilityPenalty).toBe(5);
    expect(ranked.rankingScore).toBe(Number((base.rawScore + 3 - 8 - 5).toFixed(2)));
  });

  it('evaluates all existing team members and open roles for team recommendations', () => {
    const nidhi = {
      roles: ['DESIGN'],
      skills: [{ skillId: { name: 'Figma' }, level: 5 }],
      interests: ['AI', 'HealthTech'],
      availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
      experienceLevel: 3,
      college: 'IIT Delhi',
    };
    const team = { openRoles: ['DESIGN'] };

    const alignedMembers = [
      {
        interests: ['AI', 'EdTech'],
        availability: { slots: ['evenings', 'weekends'] },
        experienceLevel: 2,
        college: 'IIT Delhi',
      },
      {
        interests: ['AI', 'HealthTech'],
        availability: { slots: ['evenings'] },
        experienceLevel: 3,
        college: 'IIT Delhi',
      },
    ];

    const unalignedMembers = [
      alignedMembers[0],
      {
        interests: ['Gaming'],
        availability: { slots: ['nights'] },
        experienceLevel: 1,
        city: 'Mumbai',
      },
    ];

    const scoreAligned = computeTeamCompatibility(nidhi, team, alignedMembers);
    const scoreUnaligned = computeTeamCompatibility(nidhi, team, unalignedMembers);

    expect(scoreAligned.score).toBe(87);
    expect(scoreAligned.compatibilityScore).toBeGreaterThan(scoreUnaligned.compatibilityScore);
    expect(scoreAligned.why.complementarity).toBe(40.0);
  });

  it('LEARN-1: boosts rankingScore for repeatedly liked roles without altering compatibilityScore', async () => {
    const profile = buildRolePreferenceProfile([
      { roles: ['DESIGN'] },
      { roles: ['DESIGN'] },
      { roles: ['DESIGN'] },
      { roles: ['BACKEND'] },
    ]);
    expect(computeFeedbackBoost(['DESIGN'], profile)).toBe(4);
    expect(computeFeedbackBoost(['BACKEND'], profile)).toBe(0);

    const models = createInMemoryModels({
      events: [{ _id: 'e1', name: 'HackFest' }],
      users: [
        { _id: 'u1', name: 'Aman', roles: ['FRONTEND'], lookingForRoles: ['DESIGN', 'BACKEND'], experienceLevel: 2 },
        { _id: 'liked1', name: 'D1', roles: ['DESIGN'], experienceLevel: 2 },
        { _id: 'liked2', name: 'D2', roles: ['DESIGN'], experienceLevel: 2 },
        { _id: 'cand_design', name: 'New Designer', roles: ['DESIGN'], lookingForRoles: ['FRONTEND'], experienceLevel: 2 },
      ],
      participants: ['u1', 'cand_design'].map((uid) => ({ eventId: 'e1', userId: uid, status: 'ACTIVE' })),
      swipes: [
        { eventId: 'e1', fromUser: 'u1', targetType: 'USER', targetId: 'liked1', action: 'LIKE' },
        { eventId: 'e1', fromUser: 'u1', targetType: 'USER', targetId: 'liked2', action: 'LIKE' },
      ],
    });

    const deck = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });

    expect(deck.items.length).toBe(1);
    expect(deck.items[0].adjustments.feedbackBoost).toBe(2);
    expect(deck.items[0].rankingScore).toBeGreaterThan(deck.items[0].compatibilityScore - 5);
  });
});

describe('deck.cache & swipe lifecycle', () => {
  it('builds canonical cache keys and exposes Member 2 invalidation hooks', () => {
    const k1 = buildDeckCacheKey({
      userId: 'u1',
      eventId: 'e1',
      filters: { skills: ['Node', 'React'], role: 'BACKEND', page: 1, limit: 20 },
    });
    const k2 = buildDeckCacheKey({
      userId: 'u1',
      eventId: 'e1',
      filters: { limit: 20, page: 1, role: 'backend', skills: ['react', 'node'] },
    });
    expect(k1).toBe(k2);

    const cache = new MatchingDeckCache({ ttlMs: 60_000 });
    cache.set(k1, { items: [], meta: {}, candidateIds: ['u2'] }, { userId: 'u1', eventId: 'e1' });
    expect(cache.get(k1)).toBeTruthy();
    cache.invalidateUserDecks('u2');
    expect(cache.get(k1)).toBeNull();

    expect(typeof invalidateOnSwipe).toBe('function');
    expect(typeof invalidateOnProfileChange).toBe('function');
    expect(typeof invalidateOnBlock).toBe('function');
    expect(typeof invalidateOnEventParticipationChange).toBe('function');
    expect(typeof invalidateOnTeamChange).toBe('function');
    invalidateOnSwipe('u1', 'e1', 'u2');
    invalidateOnProfileChange('u1', ['e1']);
    invalidateOnBlock('u1', 'u2');
    invalidateOnEventParticipationChange('u1', 'e1');
    invalidateOnTeamChange('e1');
  });

  it('re-enables PASS swipes after 7 days using Member 2 lastActionAt', () => {
    expect(isSwipeStillBlocking({ action: 'LIKE', lastActionAt: TEN_DAYS_AGO }, NOW)).toBe(true);
    expect(isSwipeStillBlocking({ action: 'SUPER', lastActionAt: TEN_DAYS_AGO }, NOW)).toBe(true);
    expect(isSwipeStillBlocking({ action: 'PASS', lastActionAt: TWO_DAYS_AGO }, NOW)).toBe(true);
    expect(isSwipeStillBlocking({ action: 'PASS', lastActionAt: TEN_DAYS_AGO }, NOW)).toBe(false);
    expect(isSwipeStillBlocking({ action: 'UNDONE', lastActionAt: ONE_HOUR_AGO }, NOW)).toBe(false);
  });
});

describe('deck.service getDeck (Member 2 schema compatible)', () => {
  it('supports ACTIVE participants, strips User.links, and paginates deterministically', async () => {
    const models = createInMemoryModels({
      events: [{ _id: 'e1', name: 'HackFest', participants: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'] }],
      users: [
        {
          _id: 'u1',
          name: 'Aman',
          roles: ['FRONTEND'],
          lookingForRoles: ['BACKEND', 'DESIGN'],
          interests: ['AI', 'EdTech'],
          availability: { slots: ['evenings', 'weekends'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
          links: { github: 'https://github.com/aman' },
        },
        {
          _id: 'u2',
          name: 'Sara',
          roles: ['BACKEND'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ skillId: { name: 'Node.js' }, level: 4 }],
          interests: ['AI', 'HealthTech'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 3,
          college: 'IIT Delhi',
          lastActiveAt: ONE_HOUR_AGO,
          links: { github: 'https://github.com/sara', linkedin: 'https://linkedin.com/in/sara' },
          passwordHash: 'secret',
        },
        {
          _id: 'u3',
          name: 'Expired Pass Builder',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ skillId: { name: 'Figma' }, level: 3 }],
          interests: [],
          availability: { slots: [], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          lastActiveAt: TEN_DAYS_AGO,
          links: { portfolio: 'https://u3.dev' },
        },
        { _id: 'u4', name: 'Blocked User', roles: ['BACKEND'], experienceLevel: 2 },
        { _id: 'u5', name: 'Matched User', roles: ['BACKEND'], experienceLevel: 2 },
        { _id: 'u6', name: 'Recent Pass', roles: ['BACKEND'], experienceLevel: 2 },
        { _id: 'u7', name: 'Banned User', roles: ['BACKEND'], experienceLevel: 2, isBanned: true },
      ],
      participants: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'].map((uid) => ({
        eventId: 'e1',
        userId: uid,
        status: 'ACTIVE',
      })),
      blocks: [{ blockerId: 'u4', blockedId: 'u1' }],
      matches: [{ eventId: 'e1', users: ['u1', 'u5'], isBlocked: false }],
      swipes: [
        { eventId: 'e1', fromUser: 'u1', targetType: 'USER', targetId: 'u6', action: 'PASS', lastActionAt: TWO_DAYS_AGO },
        { eventId: 'e1', fromUser: 'u1', targetType: 'USER', targetId: 'u3', action: 'PASS', lastActionAt: TEN_DAYS_AGO },
      ],
    });

    const cache = new MatchingDeckCache();
    const page1 = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', limit: 1 },
      models,
      cache,
      now: NOW,
    });

    expect(page1.meta.total).toBe(2);
    expect(page1.meta.hasMore).toBe(true);
    expect(page1.meta.nextCursor).toBeTruthy();
    expect(page1.items[0].id).toBe('u2');
    expect(page1.items[0].score).toBe(64);
    expect(page1.items[0].target.links).toBeUndefined();
    expect(page1.items[0].target.contactLinks).toBeUndefined();
    expect(page1.items[0].target.passwordHash).toBeUndefined();

    const page2 = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', limit: 1, cursor: page1.meta.nextCursor },
      models,
      cache,
      now: NOW,
    });
    expect(page2.items.length).toBe(1);
    expect(page2.items[0].id).toBe('u3');
    expect(page2.meta.hasMore).toBe(false);
    expect(page2.meta.nextCursor).toBeNull();
  });

  it('supports combined USER + TEAM decks, DECK-3 filters, and deadlinePassed', async () => {
    const models = createInMemoryModels({
      events: [
        { _id: 'e1', name: 'HackFest' },
        { _id: 'e_closed', name: 'ClosedFest', teamDeadline: TEN_DAYS_AGO },
      ],
      users: [
        {
          _id: 'u1',
          name: 'Nidhi',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ skillId: { name: 'Figma' }, level: 5 }],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 3,
          college: 'IIT Delhi',
        },
        {
          _id: 'u2',
          name: 'Aman',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          skills: [{ skillId: { name: 'React' }, level: 4 }],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
        },
      ],
      participants: [
        { eventId: 'e1', userId: 'u1', status: 'ACTIVE' },
        { eventId: 'e1', userId: 'u2', status: 'ACTIVE' },
        { eventId: 'e_closed', userId: 'u1', status: 'ACTIVE' },
      ],
      teams: [
        {
          _id: 't1',
          eventId: 'e1',
          name: 'ChaiOps',
          captainId: 'u2',
          members: ['u2'],
          maxSize: 4,
          openRoles: ['DESIGN'],
          status: 'OPEN',
          updatedAt: ONE_HOUR_AGO,
        },
      ],
      teamMemberships: [{ eventId: 'e1', teamId: 't1', userId: 'u2', role: 'CAPTAIN' }],
    });

    const combined = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'all', minSkillLevel: 4 },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });

    expect(combined.items.length).toBe(2);
    expect(combined.items.map((i) => i.type).sort()).toEqual(['TEAM', 'USER']);

    const closed = await getDeck({
      userId: 'u1',
      eventId: 'e_closed',
      filters: { type: 'all' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });
    expect(closed.items.length).toBe(0);
    expect(closed.meta.deadlinePassed).toBe(true);
  });

  it('excludes users in full teams, filters ?role by candidate roles, and invalidates off-page caches', async () => {
    const models = createInMemoryModels({
      events: [{ _id: 'e1', name: 'HackFest' }],
      users: [
        {
          _id: 'u1',
          name: 'Viewer',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
        },
        {
          _id: 'u2',
          name: 'Designer Solo',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
        },
        {
          _id: 'u3',
          name: 'Frontend Looking For Design',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
        },
        {
          _id: 'u4',
          name: 'Designer In Full Team',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: ['AI'],
          availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
          experienceLevel: 2,
          college: 'IIT Delhi',
        },
        {
          _id: 'u5',
          name: 'Remote Designer',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: [],
          availability: { slots: [], mode: 'REMOTE' },
          experienceLevel: 4,
          city: 'Pune',
        },
      ],
      participants: ['u1', 'u2', 'u3', 'u4', 'u5'].map((uid) => ({
        eventId: 'e1',
        userId: uid,
        status: 'ACTIVE',
      })),
      teams: [
        {
          _id: 't_full',
          eventId: 'e1',
          name: 'FullSquad',
          members: ['u4', 'u99'],
          maxSize: 2,
          status: 'FULL',
          openRoles: [],
        },
        {
          _id: 't_remote',
          eventId: 'e1',
          name: 'PuneTeam',
          members: ['u5'],
          maxSize: 4,
          status: 'OPEN',
          openRoles: ['FRONTEND'],
        },
      ],
      teamMemberships: [
        { eventId: 'e1', teamId: 't_full', userId: 'u4', role: 'CAPTAIN' },
        { eventId: 'e1', teamId: 't_remote', userId: 'u5', role: 'CAPTAIN' },
      ],
    });

    const cache = new MatchingDeckCache();
    const roleFiltered = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', role: 'DESIGN', limit: 1 },
      models,
      cache,
      now: NOW,
    });

    expect(roleFiltered.meta.total).toBe(2);
    expect(roleFiltered.items.map((i) => i.id)).toEqual(['u2']);

    const cachedHit = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', role: 'DESIGN', limit: 1 },
      models,
      cache,
      now: NOW,
    });
    expect(cachedHit.meta.cached).toBe(true);

    cache.invalidateUserDecks('u5');
    const afterInvalidation = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', role: 'DESIGN', limit: 1 },
      models,
      cache,
      now: NOW,
    });
    expect(afterInvalidation.meta.cached).toBe(false);

    const localTeams = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'team', remote: 'in-person' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });
    expect(localTeams.items.length).toBe(0);
  });
});

describe('deck.controller', () => {
  it('validates query parameters and returns Member 2 sendSuccess envelope', async () => {
    const controller = createDeckController({
      service: {
        getDeck: async () => ({
          items: [{ type: 'USER', id: 'u2', score: 64, rankingScore: 67 }],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1, hasMore: false, nextCursor: null },
        }),
      },
    });

    const makeRes = () => {
      const res = { statusCode: 200, body: null };
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (payload) => {
        res.body = payload;
        return res;
      };
      return res;
    };

    const unauthRes = makeRes();
    await controller.getDeck({ params: { id: 'e1' }, query: {} }, unauthRes);
    expect(unauthRes.statusCode).toBe(401);

    let capturedErr = null;
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { minSkillLevel: '9' } },
      makeRes(),
      (err) => {
        capturedErr = err;
      }
    );
    expect(capturedErr.status).toBe(400);

    const okRes = makeRes();
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { role: 'BACKEND', skills: 'react,node' } },
      okRes
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.items.length).toBe(1);
  });
});
