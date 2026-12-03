import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  jaccardSimilarity,
  availabilityOverlap,
  computeExperienceScore,
  computeProximity,
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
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
    assert.equal(result.score, 64);
    assert.equal(result.compatibilityScore, 64);
    assert.equal(result.why.complementarity, 30.0);
    assert.equal(result.why.interests, 6.7);
    assert.equal(result.why.availability, 10.0);
    assert.equal(result.why.experience, 7.5);
    assert.equal(result.why.proximity, 10.0);
    assert.ok(result.why.reasons.some((r) => r.includes('BACKEND')));
    assert.ok(result.why.reasons.some((r) => r.includes('FRONTEND')));
  });

  it('returns 0 similarity safely for empty interest and availability sets', () => {
    assert.equal(jaccardSimilarity([], ['AI', 'FinTech']), 0);
    assert.equal(jaccardSimilarity(['AI'], []), 0);
    assert.equal(availabilityOverlap({ slots: [] }, { slots: ['evenings'] }), 0);
    assert.equal(availabilityOverlap({ slots: ['evenings'] }, { slots: [] }), 0);
    assert.equal(availabilityOverlap(null, undefined), 0);
  });

  it('uses PS10 experience formula 1 - |A.level - B.level| / 4 and proximity tiers', () => {
    assert.equal(computeExperienceScore(2, 3), 0.75);
    assert.equal(computeExperienceScore(1, 4), 0.25);
    assert.equal(computeExperienceScore(null, 3), 0.5);

    assert.equal(computeProximity({ college: 'IIT Delhi' }, { college: 'IIT Delhi' }).score, 1.0);
    assert.equal(computeProximity({ city: 'New Delhi' }, { city: 'New Delhi' }).score, 0.6);
    assert.equal(computeProximity({ city: 'New Delhi' }, { city: 'Pune' }).score, 0.3);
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

    assert.deepEqual(base, snapshot);
    assert.equal(ranked.adjustments.activityBoost, 3);
    assert.equal(ranked.adjustments.repeatedViewPenalty, 8);
    assert.equal(ranked.adjustments.noAvailabilityPenalty, 5);
    assert.equal(ranked.rankingScore, Number((base.rawScore + 3 - 8 - 5).toFixed(2)));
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

    assert.equal(scoreAligned.score, 87);
    assert.ok(scoreAligned.compatibilityScore > scoreUnaligned.compatibilityScore);
    assert.equal(scoreAligned.why.complementarity, 40.0);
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
    assert.equal(k1, k2);

    const cache = new MatchingDeckCache({ ttlMs: 60_000 });
    cache.set(k1, { items: [], meta: {}, candidateIds: ['u2'] }, { userId: 'u1', eventId: 'e1' });
    assert.ok(cache.get(k1));
    cache.invalidateUserDecks('u2');
    assert.equal(cache.get(k1), null);

    // Verify exported hook functions exist and execute cleanly
    assert.equal(typeof invalidateOnSwipe, 'function');
    assert.equal(typeof invalidateOnProfileChange, 'function');
    assert.equal(typeof invalidateOnBlock, 'function');
    assert.equal(typeof invalidateOnEventParticipationChange, 'function');
    assert.equal(typeof invalidateOnTeamChange, 'function');
    invalidateOnSwipe('u1', 'e1', 'u2');
    invalidateOnProfileChange('u1', ['e1']);
    invalidateOnBlock('u1', 'u2');
    invalidateOnEventParticipationChange('u1', 'e1');
    invalidateOnTeamChange('e1');
  });

  it('re-enables PASS swipes after 7 days using Member 2 lastActionAt', () => {
    assert.equal(isSwipeStillBlocking({ action: 'LIKE', lastActionAt: TEN_DAYS_AGO }, NOW), true);
    assert.equal(isSwipeStillBlocking({ action: 'SUPER', lastActionAt: TEN_DAYS_AGO }, NOW), true);
    assert.equal(isSwipeStillBlocking({ action: 'PASS', lastActionAt: TWO_DAYS_AGO }, NOW), true);
    assert.equal(isSwipeStillBlocking({ action: 'PASS', lastActionAt: TEN_DAYS_AGO }, NOW), false);
    assert.equal(isSwipeStillBlocking({ action: 'UNDONE', lastActionAt: ONE_HOUR_AGO }, NOW), false);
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

    assert.equal(page1.meta.total, 2);
    assert.equal(page1.meta.hasMore, true);
    assert.ok(page1.meta.nextCursor);
    assert.equal(page1.items[0].id, 'u2');
    assert.equal(page1.items[0].score, 64);
    assert.equal(page1.items[0].target.links, undefined);
    assert.equal(page1.items[0].target.contactLinks, undefined);
    assert.equal(page1.items[0].target.passwordHash, undefined);

    const page2 = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', limit: 1, cursor: page1.meta.nextCursor },
      models,
      cache,
      now: NOW,
    });
    assert.equal(page2.items.length, 1);
    assert.equal(page2.items[0].id, 'u3');
    assert.equal(page2.meta.hasMore, false);
    assert.equal(page2.meta.nextCursor, null);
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

    assert.equal(combined.items.length, 2);
    assert.deepEqual(
      combined.items.map((i) => i.type).sort(),
      ['TEAM', 'USER']
    );

    const closed = await getDeck({
      userId: 'u1',
      eventId: 'e_closed',
      filters: { type: 'all' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });
    assert.equal(closed.items.length, 0);
    assert.equal(closed.meta.deadlinePassed, true);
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

    assert.equal(roleFiltered.meta.total, 2);
    assert.deepEqual(
      roleFiltered.items.map((i) => i.id),
      ['u2']
    );

    const cachedHit = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', role: 'DESIGN', limit: 1 },
      models,
      cache,
      now: NOW,
    });
    assert.equal(cachedHit.meta.cached, true);

    cache.invalidateUserDecks('u5');
    const afterInvalidation = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', role: 'DESIGN', limit: 1 },
      models,
      cache,
      now: NOW,
    });
    assert.equal(afterInvalidation.meta.cached, false);

    const localTeams = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'team', remote: 'in-person' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });
    assert.equal(localTeams.items.length, 0);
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
    assert.equal(unauthRes.statusCode, 401);

    let capturedErr = null;
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { minSkillLevel: '9' } },
      makeRes(),
      (err) => {
        capturedErr = err;
      }
    );
    assert.equal(capturedErr.status, 400);

    const okRes = makeRes();
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { role: 'BACKEND', skills: 'react,node' } },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.success, true);
    assert.equal(okRes.body.data.items.length, 1);
  });
});
