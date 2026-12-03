'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const {
  jaccardSimilarity,
  availabilityOverlap,
  computeExperienceScore,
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
              String(s.fromUser) === String(filter.fromUser) &&
              (!filter.targetType || s.targetType === filter.targetType)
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
          (data.teams || []).filter(
            (t) =>
              String(t.eventId) === String(filter.eventId) &&
              (filter.isOpen === undefined || t.isOpen === filter.isOpen)
          )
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

describe('matching.scoring', () => {
  it('returns 0 similarity safely for empty interest sets', () => {
    assert.equal(jaccardSimilarity([], ['ai', 'fintech']), 0);
    assert.equal(jaccardSimilarity(['ai'], []), 0);
    assert.equal(jaccardSimilarity([], []), 0);
    assert.equal(jaccardSimilarity(null, undefined), 0);
  });

  it('returns 0 similarity safely for empty availability sets', () => {
    assert.equal(availabilityOverlap([], [{ day: 'mon', slots: ['evening'] }]), 0);
    assert.equal(availabilityOverlap([{ day: 'mon', slots: ['evening'] }], []), 0);
    assert.equal(availabilityOverlap([], []), 0);
    assert.equal(availabilityOverlap(null, undefined), 0);
  });

  it('normalizes experience scores inside [0, 1] and handles missing values', () => {
    assert.equal(computeExperienceScore(null, 3), 0.5);
    assert.equal(computeExperienceScore(2, 2), 1);
    assert.equal(computeExperienceScore(1, 6), 0);
    assert.equal(computeExperienceScore(0, 10), 0);
  });

  it('keeps compatibilityScore and breakdown isolated from ranking boosts and penalties', () => {
    const viewer = {
      skills: ['react', 'node'],
      lookingForRoles: ['backend'],
      interests: ['ai', 'edtech'],
      availability: [{ day: 'Saturday', slots: ['morning', 'afternoon'] }],
      experienceYears: 2,
    };
    const candidate = {
      skills: ['node', 'mongodb'],
      lookingForRoles: ['frontend', 'backend'],
      interests: ['ai', 'healthtech'],
      availability: [{ day: 'Saturday', slots: ['morning'] }],
      experienceYears: 3,
    };

    const base = computeIndividualCompatibility(viewer, candidate);
    const snapshot = structuredClone(base);

    const boosted = computeRankingScore(base.compatibilityScore, {
      lastActiveAt: ONE_HOUR_AGO,
      viewCount: 0,
      now: NOW,
    });
    const penalized = computeRankingScore(base.compatibilityScore, {
      lastActiveAt: TEN_DAYS_AGO,
      viewCount: 2,
      now: NOW,
    });

    assert.deepEqual(base, snapshot);
    assert.equal(boosted.adjustments.activityBoost, 5);
    assert.equal(boosted.rankingScore, Number((base.compatibilityScore + 5).toFixed(2)));
    assert.equal(penalized.adjustments.repeatedViewPenalty, 8);
    assert.equal(penalized.rankingScore, Number((base.compatibilityScore - 8).toFixed(2)));
  });

  it('evaluates all existing team members and open roles for team recommendations', () => {
    const viewer = {
      skills: ['react', 'typescript'],
      lookingForRoles: ['frontend'],
      interests: ['climate', 'ai'],
      availability: [{ day: 'Sunday', slots: ['evening'] }],
      experienceYears: 2,
    };
    const team = {
      openRoles: ['frontend', 'designer'],
      requiredSkills: ['react', 'figma'],
    };

    const alignedMembers = [
      {
        skills: ['node'],
        interests: ['climate'],
        availability: [{ day: 'Sunday', slots: ['evening'] }],
        experienceYears: 2,
      },
      {
        skills: ['python'],
        interests: ['ai'],
        availability: [{ day: 'Sunday', slots: ['evening'] }],
        experienceYears: 2,
      },
    ];

    const unalignedMembers = [
      alignedMembers[0],
      {
        skills: ['react', 'typescript'],
        interests: ['gaming'],
        availability: [{ day: 'Monday', slots: ['morning'] }],
        experienceYears: 7,
      },
    ];

    const scoreAligned = computeTeamCompatibility(viewer, team, alignedMembers);
    const scoreUnaligned = computeTeamCompatibility(viewer, team, unalignedMembers);

    assert.ok(scoreAligned.compatibilityScore > scoreUnaligned.compatibilityScore);
    assert.ok(scoreAligned.breakdown.roles > 0);
    assert.ok(scoreAligned.breakdown.availability > scoreUnaligned.breakdown.availability);
  });
});

describe('matching.cache & swipe lifecycle', () => {
  it('builds canonical cache keys independent of filter order and invalidates scopes', () => {
    const k1 = buildDeckCacheKey({
      userId: 'u1',
      eventId: 'e1',
      filters: { skills: ['Node', 'React'], role: 'Backend', page: 1, limit: 10 },
    });
    const k2 = buildDeckCacheKey({
      userId: 'u1',
      eventId: 'e1',
      filters: { limit: 10, page: 1, role: 'backend', skills: ['react', 'node'] },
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
    assert.equal(
      isSwipeStillBlocking(
        { action: 'PASS', swipedAt: TEN_DAYS_AGO, cooldownUntil: new Date(NOW.getTime() - 1000) },
        NOW
      ),
      false
    );
    assert.equal(isSwipeStillBlocking({ action: 'UNDONE', swipedAt: ONE_HOUR_AGO }, NOW), false);
  });
});

describe('matching.service getDeck', () => {
  it('filters blocks/matches/active swipes, hides contactLinks, and paginates deterministically', async () => {
    const models = createInMemoryModels({
      events: [{ _id: 'e1', approvalStatus: 'approved' }],
      users: [
        {
          _id: 'u1',
          name: 'Viewer',
          skills: ['react', 'node'],
          interests: ['ai'],
          lookingForRoles: ['frontend'],
          availability: [{ day: 'Sat', slots: ['am'] }],
          experienceYears: 2,
          contactLinks: { discord: 'viewer#0001' },
        },
        {
          _id: 'u2',
          name: 'Eligible High',
          skills: ['node', 'react'],
          interests: ['ai'],
          lookingForRoles: ['frontend', 'backend'],
          availability: [{ day: 'Sat', slots: ['am'] }],
          experienceYears: 2,
          lastActiveAt: ONE_HOUR_AGO,
          contactLinks: { discord: 'secret#1234', phone: '+19999999999' },
          passwordHash: 'hashed',
        },
        {
          _id: 'u3',
          name: 'Expired Pass Tie A',
          skills: ['python'],
          interests: [],
          lookingForRoles: ['ml'],
          availability: [],
          experienceYears: 2,
          lastActiveAt: TEN_DAYS_AGO,
          contactLinks: { linkedin: 'https://linkedin.com/in/u3' },
        },
        {
          _id: 'u4',
          name: 'Blocked User',
          skills: ['node'],
          interests: ['ai'],
          lookingForRoles: ['backend'],
          availability: [{ day: 'Sat', slots: ['am'] }],
          experienceYears: 2,
        },
        {
          _id: 'u5',
          name: 'Already Matched',
          skills: ['node'],
          interests: ['ai'],
          lookingForRoles: ['backend'],
          availability: [{ day: 'Sat', slots: ['am'] }],
          experienceYears: 2,
        },
        {
          _id: 'u6',
          name: 'Recent Pass',
          skills: ['node'],
          interests: ['ai'],
          lookingForRoles: ['backend'],
          availability: [{ day: 'Sat', slots: ['am'] }],
          experienceYears: 2,
        },
      ],
      participants: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'].map((uid) => ({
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
      filters: { type: 'user', page: 1, limit: 1 },
      models,
      cache,
      now: NOW,
    });

    assert.equal(page1.meta.total, 2);
    assert.equal(page1.meta.totalPages, 2);
    assert.equal(page1.meta.hasMore, true);
    assert.equal(page1.items.length, 1);
    assert.equal(page1.items[0].target._id, 'u2');
    assert.equal(page1.items[0].target.contactLinks, undefined);
    assert.equal(page1.items[0].target.passwordHash, undefined);

    const page2 = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'user', page: 2, limit: 1 },
      models,
      cache,
      now: NOW,
    });
    assert.equal(page2.items.length, 1);
    assert.equal(page2.items[0].target._id, 'u3');
    assert.equal(page2.items[0].adjustments.repeatedViewPenalty, 4);
  });

  it('scores team decks using all team members and openRoles', async () => {
    const models = createInMemoryModels({
      events: [{ _id: 'e1', approvalStatus: 'approved' }],
      users: [
        {
          _id: 'u1',
          name: 'Viewer',
          skills: ['react'],
          interests: ['fintech'],
          lookingForRoles: ['frontend'],
          availability: [{ day: 'Sat', slots: ['pm'] }],
          experienceYears: 2,
        },
        {
          _id: 'u2',
          name: 'Lead',
          skills: ['node'],
          interests: ['fintech'],
          lookingForRoles: ['backend'],
          availability: [{ day: 'Sat', slots: ['pm'] }],
          experienceYears: 2,
        },
        {
          _id: 'u3',
          name: 'ML Member',
          skills: ['python'],
          interests: ['fintech'],
          lookingForRoles: ['ml'],
          availability: [{ day: 'Sat', slots: ['pm'] }],
          experienceYears: 2,
        },
      ],
      participants: [{ eventId: 'e1', userId: 'u1', status: 'approved' }],
      teams: [
        {
          _id: 't1',
          eventId: 'e1',
          name: 'FinBuilders',
          leaderId: 'u2',
          maxSize: 4,
          memberCount: 2,
          openRoles: ['frontend'],
          requiredSkills: ['react'],
          isOpen: true,
          lastActiveAt: ONE_HOUR_AGO,
        },
      ],
      teamMemberships: [
        { eventId: 'e1', teamId: 't1', userId: 'u2', role: 'backend' },
        { eventId: 'e1', teamId: 't1', userId: 'u3', role: 'ml' },
      ],
    });

    const deck = await getDeck({
      userId: 'u1',
      eventId: 'e1',
      filters: { type: 'team' },
      models,
      cache: new MatchingDeckCache(),
      now: NOW,
    });

    assert.equal(deck.items.length, 1);
    assert.equal(deck.items[0].targetType, 'team');
    assert.equal(deck.items[0].target.members.length, 2);
    assert.ok(deck.items[0].compatibilityScore > 80);
  });
});

describe('matching.controller & matching.routes', () => {
  it('validates query parameters and returns standardized JSON envelope', async () => {
    const controller = createMatchingController({
      service: {
        getDeck: async () => ({
          items: [{ targetType: 'user', target: { _id: 'u2' }, compatibilityScore: 88, rankingScore: 93 }],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1, hasMore: false },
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
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { minCompatibility: 'abc' } },
      makeRes(),
      (err) => {
        capturedErr = err;
      }
    );
    assert.equal(capturedErr.statusCode, 400);

    const okRes = makeRes();
    await controller.getDeck(
      { user: { _id: 'u1' }, params: { id: 'e1' }, query: { type: 'user', skills: 'react,node' } },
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
