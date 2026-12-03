'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const {
  jaccardSimilarity,
  availabilityOverlap,
  computeExperienceScore,
  computeProximity,
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
} = require('../../src/modules/matching/matching.scoring');
const {
  MatchingDeckCache,
  buildDeckCacheKey,
} = require('../../src/modules/matching/matching.cache');
const {
  getDeck,
  isSwipeStillBlocking,
} = require('../../src/modules/matching/matching.service');
const {
  createMatchingController,
} = require('../../src/modules/matching/matching.controller');

const NOW = new Date('2026-12-03T12:00:00.000Z');
const ONE_HOUR_AGO = new Date(NOW.getTime() - 60 * 60 * 1000);
const TEN_DAYS_AGO = new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000);
const TWO_DAYS_AGO = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000);

function makeQueryMock(rows) {
  return {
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
              m.users.map(String).includes(String(filter.users)) &&
              (!filter.status?.$in || filter.status.$in.includes(m.status))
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

describe('matching.scoring (PS10 exact specification)', () => {
  it('matches the PS10 Aman -> Sara worked example exactly (score = 64)', () => {
    const aman = {
      skills: [{ name: 'React', level: 4 }, { name: 'Tailwind', level: 4 }],
      roles: ['FRONTEND'],
      lookingForRoles: ['BACKEND', 'DESIGN'],
      interests: ['AI', 'EdTech'],
      availability: ['evenings', 'weekends'],
      experienceLevel: 2,
      college: 'GLA University',
    };
    const sara = {
      skills: [{ name: 'Node.js', level: 4 }, { name: 'MongoDB', level: 3 }, { name: 'ML', level: 2 }],
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI', 'HealthTech'],
      availability: ['evenings'],
      experienceLevel: 3,
      college: 'GLA University',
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
    assert.equal(jaccardSimilarity([], []), 0);
    assert.equal(availabilityOverlap([], ['WEEKDAY_EVE']), 0);
    assert.equal(availabilityOverlap(['WEEKDAY_EVE'], []), 0);
    assert.equal(availabilityOverlap(null, undefined), 0);
  });

  it('uses PS10 experience formula 1 - |A.level - B.level| / 4 and proximity tiers', () => {
    assert.equal(computeExperienceScore(2, 3), 0.75);
    assert.equal(computeExperienceScore(1, 4), 0.25);
    assert.equal(computeExperienceScore(null, 3), 0.5);

    assert.equal(computeProximity({ college: 'GLA' }, { college: 'GLA' }).score, 1.0);
    assert.equal(computeProximity({ city: 'Delhi' }, { city: 'Delhi' }).score, 0.6);
    assert.equal(computeProximity({ city: 'Delhi' }, { city: 'Pune' }).score, 0.3);
  });

  it('keeps compatibilityScore and why isolated from ranking boosts and penalties', () => {
    const aman = {
      roles: ['FRONTEND'],
      lookingForRoles: ['BACKEND'],
      interests: ['AI'],
      availability: [],
      experienceLevel: 2,
      college: 'GLA',
    };
    const bob = {
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI'],
      availability: [],
      experienceLevel: 2,
      college: 'GLA',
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
      skills: [{ name: 'Figma', level: 5 }],
      interests: ['AI', 'HealthTech'],
      availability: ['WEEKDAY_EVE'],
      experienceLevel: 3,
      college: 'GLA',
    };
    const team = {
      openRoles: ['DESIGN'],
    };

    const alignedMembers = [
      {
        interests: ['AI', 'EdTech'],
        availability: ['WEEKDAY_EVE', 'WEEKEND_DAY'],
        experienceLevel: 2,
        college: 'GLA',
      },
      {
        interests: ['AI', 'HealthTech'],
        availability: ['WEEKDAY_EVE'],
        experienceLevel: 3,
        college: 'GLA',
      },
    ];

    const unalignedMembers = [
      alignedMembers[0],
      {
        interests: ['Gaming'],
        availability: ['WEEKEND_NIGHT'],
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

describe('matching.cache & swipe lifecycle', () => {
  it('builds canonical cache keys independent of filter order and invalidates scopes', () => {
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
  });

  it('re-enables PASS swipes after 7 days while keeping recent PASS and LIKE blocked', () => {
    assert.equal(isSwipeStillBlocking({ action: 'LIKE', swipedAt: TEN_DAYS_AGO }, NOW), true);
    assert.equal(isSwipeStillBlocking({ action: 'PASS', swipedAt: TWO_DAYS_AGO }, NOW), true);
    assert.equal(isSwipeStillBlocking({ action: 'PASS', swipedAt: TEN_DAYS_AGO }, NOW), false);
    assert.equal(isSwipeStillBlocking({ action: 'UNDONE', swipedAt: ONE_HOUR_AGO }, NOW), false);
  });
});

describe('matching.service getDeck', () => {
  it('filters banned/blocked/matched/swiped users, hides contactLinks, and supports cursor pagination', async () => {
    const models = createInMemoryModels({
      events: [{ _id: 'e1', approvalStatus: 'approved' }],
      users: [
        {
          _id: 'u1',
          name: 'Aman',
          roles: ['FRONTEND'],
          lookingForRoles: ['BACKEND', 'DESIGN'],
          interests: ['AI', 'EdTech'],
          availability: ['evenings', 'weekends'],
          experienceLevel: 2,
          college: 'GLA',
          links: { github: 'https://github.com/aman' },
        },
        {
          _id: 'u2',
          name: 'Sara',
          roles: ['BACKEND'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ name: 'Node.js', level: 4 }],
          interests: ['AI', 'HealthTech'],
          availability: ['evenings'],
          experienceLevel: 3,
          college: 'GLA',
          lastActiveAt: ONE_HOUR_AGO,
          contactLinks: { discord: 'sara#1234' },
          passwordHash: 'secret',
        },
        {
          _id: 'u3',
          name: 'Expired Pass Builder',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ name: 'Figma', level: 3 }],
          interests: [],
          availability: [],
          experienceLevel: 2,
          lastActiveAt: TEN_DAYS_AGO,
          contactLinks: { phone: '+919999999999' },
        },
        {
          _id: 'u4',
          name: 'Blocked User',
          roles: ['BACKEND'],
          experienceLevel: 2,
        },
        {
          _id: 'u5',
          name: 'Matched User',
          roles: ['BACKEND'],
          experienceLevel: 2,
        },
        {
          _id: 'u6',
          name: 'Recent Pass',
          roles: ['BACKEND'],
          experienceLevel: 2,
        },
        {
          _id: 'u7',
          name: 'Banned User',
          roles: ['BACKEND'],
          experienceLevel: 2,
          isBanned: true,
        },
      ],
      participants: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'].map((uid) => ({
        eventId: 'e1',
        userId: uid,
        status: 'approved',
      })),
      blocks: [{ blockerId: 'u4', blockedId: 'u1' }],
      matches: [{ eventId: 'e1', users: ['u1', 'u5'], status: 'active' }],
      swipes: [
        { eventId: 'e1', fromUser: 'u1', targetType: 'user', targetId: 'u6', action: 'PASS', swipedAt: TWO_DAYS_AGO },
        { eventId: 'e1', fromUser: 'u1', targetType: 'user', targetId: 'u3', action: 'PASS', swipedAt: TEN_DAYS_AGO },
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
        { _id: 'e1', approvalStatus: 'approved' },
        { _id: 'e_closed', approvalStatus: 'approved', teamDeadline: TEN_DAYS_AGO },
      ],
      users: [
        {
          _id: 'u1',
          name: 'Nidhi',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          skills: [{ name: 'Figma', level: 5 }],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 3,
          college: 'GLA',
        },
        {
          _id: 'u2',
          name: 'Aman',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          skills: [{ name: 'React', level: 4 }],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 2,
          college: 'GLA',
        },
      ],
      participants: [
        { eventId: 'e1', userId: 'u1', status: 'approved' },
        { eventId: 'e1', userId: 'u2', status: 'approved' },
        { eventId: 'e_closed', userId: 'u1', status: 'approved' },
      ],
      teams: [
        {
          _id: 't1',
          eventId: 'e1',
          name: 'ChaiOps',
          leaderId: 'u2',
          maxSize: 4,
          memberCount: 1,
          openRoles: ['DESIGN'],
          status: 'OPEN',
          lastActiveAt: ONE_HOUR_AGO,
        },
      ],
      teamMemberships: [{ eventId: 'e1', teamId: 't1', userId: 'u2', role: 'FRONTEND' }],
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
      events: [{ _id: 'e1', approvalStatus: 'approved' }],
      users: [
        {
          _id: 'u1',
          name: 'Viewer',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 2,
          college: 'GLA',
        },
        {
          _id: 'u2',
          name: 'Designer Solo',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 2,
          college: 'GLA',
        },
        {
          _id: 'u3',
          name: 'Frontend Looking For Design',
          roles: ['FRONTEND'],
          lookingForRoles: ['DESIGN'],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 2,
          college: 'GLA',
        },
        {
          _id: 'u4',
          name: 'Designer In Full Team',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: ['AI'],
          availability: ['WEEKDAY_EVE'],
          experienceLevel: 2,
          college: 'GLA',
        },
        {
          _id: 'u5',
          name: 'Remote Designer',
          roles: ['DESIGN'],
          lookingForRoles: ['FRONTEND'],
          interests: [],
          availability: [],
          experienceLevel: 4,
          city: 'Pune',
        },
      ],
      participants: ['u1', 'u2', 'u3', 'u4', 'u5'].map((uid) => ({
        eventId: 'e1',
        userId: uid,
        status: 'approved',
      })),
      teams: [
        {
          _id: 't_full',
          eventId: 'e1',
          name: 'FullSquad',
          maxSize: 2,
          memberCount: 2,
          status: 'FULL',
          openRoles: [],
        },
        {
          _id: 't_remote',
          eventId: 'e1',
          name: 'PuneTeam',
          maxSize: 4,
          memberCount: 1,
          status: 'OPEN',
          openRoles: ['FRONTEND'],
        },
      ],
      teamMemberships: [
        { eventId: 'e1', teamId: 't_full', userId: 'u4', role: 'DESIGN' },
        { eventId: 'e1', teamId: 't_remote', userId: 'u5', role: 'DESIGN' },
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

    // u3 is excluded (lookingForRoles=DESIGN, not roles=DESIGN); u4 is excluded (full team)
    assert.equal(roleFiltered.meta.total, 2);
    assert.deepEqual(
      roleFiltered.items.map((i) => i.id),
      ['u2']
    );

    // u5 is on page 2, so invalidating u5 must still evict u1's cached page-1 deck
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

    // remote=in-person should filter out Pune team t_remote for GLA viewer u1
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

describe('matching.controller & matching.routes', () => {
  it('validates query parameters and returns standardized JSON envelope', async () => {
    const controller = createMatchingController({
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
    assert.equal(capturedErr.statusCode, 400);

    const okRes = makeRes();
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { role: 'BACKEND', skills: 'react,node' } },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.success, true);
    assert.equal(okRes.body.data.length, 1);
  });

  it('exports a standalone router registering GET /:id/deck with auth middleware', () => {
    const registeredRoutes = [];
    const fakeAuth = function requireAuthMock() {};
    const fakeExpress = {
      Router: () => ({
        get: (routePath, ...handlers) => registeredRoutes.push({ routePath, handlers }),
      }),
    };

    const originalLoad = Module._load;
    const routesPath = path.resolve(__dirname, '../../src/modules/matching/matching.routes.js');
    delete require.cache[routesPath];

    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === 'express') return fakeExpress;
      if (request === '../../middleware/auth') return { requireAuth: fakeAuth };
      return originalLoad.call(this, request, parent, isMain);
    };

    try {
      const router = require(routesPath);
      assert.ok(router);
      assert.equal(registeredRoutes.length, 1);
      assert.equal(registeredRoutes[0].routePath, '/:id/deck');
      assert.equal(registeredRoutes[0].handlers[0], fakeAuth);
      assert.equal(typeof registeredRoutes[0].handlers[1], 'function');
    } finally {
      Module._load = originalLoad;
      delete require.cache[routesPath];
    }
  });
});
