import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

import app from '../../src/app.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import { matchingCache } from '../../src/modules/matching/deck.cache.js';
import {
  Block,
  Event,
  EventParticipant,
  Match,
  Skill,
  Swipe,
  Team,
  TeamMembership,
  User,
} from '../../src/models/index.js';

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/teamup_matching_integration_test';

describe('Matching Engine — Live Express + Mongoose + MongoDB Integration', () => {
  let skillReact;
  let skillNode;
  let skillFigma;
  let organiser;
  let aman;
  let sara;
  let nidhi;
  let kabir;
  let otherEventUser;
  let event1;
  let event2;
  let amanToken;
  let nidhiToken;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, {
      autoIndex: true,
      serverSelectionTimeoutMS: 5000,
    });
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    matchingCache.clear();
    await Promise.all([
      User.deleteMany({}),
      Skill.deleteMany({}),
      Event.deleteMany({}),
      EventParticipant.deleteMany({}),
      Swipe.deleteMany({}),
      Match.deleteMany({}),
      Team.deleteMany({}),
      TeamMembership.deleteMany({}),
      Block.deleteMany({}),
    ]);

    [skillReact, skillNode, skillFigma] = await Skill.create([
      { name: 'React', category: 'Frontend', aliases: ['reactjs'] },
      { name: 'Node.js', category: 'Backend', aliases: ['nodejs'] },
      { name: 'Figma', category: 'Design', aliases: ['ui/ux'] },
    ]);

    organiser = await User.create({
      name: 'Priya Organiser',
      email: 'org@integration.test',
      passwordHash: 'hashed-pw',
      role: 'ORGANISER',
      organiserStatus: 'APPROVED',
      college: 'IIT Delhi',
      city: 'New Delhi',
    });

    aman = await User.create({
      name: 'Aman Builder',
      email: 'aman@integration.test',
      passwordHash: 'hashed-pw',
      role: 'BUILDER',
      roles: ['FRONTEND'],
      lookingForRoles: ['BACKEND', 'DESIGN'],
      skills: [{ skillId: skillReact._id, level: 4 }],
      interests: ['AI', 'EdTech'],
      availability: { slots: ['evenings', 'weekends'], mode: 'FLEXIBLE' },
      experienceLevel: 2,
      college: 'IIT Delhi',
      city: 'New Delhi',
      links: {
        github: 'https://github.com/aman-secret',
        linkedin: 'https://linkedin.com/in/aman-secret',
        portfolio: 'https://aman.dev',
      },
    });

    sara = await User.create({
      name: 'Sara Builder',
      email: 'sara@integration.test',
      passwordHash: 'hashed-pw',
      role: 'BUILDER',
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      skills: [{ skillId: skillNode._id, level: 4 }],
      interests: ['AI', 'HealthTech'],
      availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
      experienceLevel: 3,
      college: 'IIT Delhi',
      city: 'New Delhi',
      links: {
        github: 'https://github.com/sara-secret',
        linkedin: 'https://linkedin.com/in/sara-secret',
        portfolio: 'https://sara.dev',
      },
    });

    nidhi = await User.create({
      name: 'Nidhi Designer',
      email: 'nidhi@integration.test',
      passwordHash: 'hashed-pw',
      role: 'BUILDER',
      roles: ['DESIGN'],
      lookingForRoles: ['FRONTEND'],
      skills: [{ skillId: skillFigma._id, level: 5 }],
      interests: ['AI'],
      availability: { slots: ['weekends'], mode: 'FLEXIBLE' },
      experienceLevel: 2,
      college: 'IIT Delhi',
      city: 'New Delhi',
      links: {
        github: 'https://github.com/nidhi-secret',
        linkedin: 'https://linkedin.com/in/nidhi-secret',
        portfolio: '',
      },
    });

    kabir = await User.create({
      name: 'Kabir Frontend',
      email: 'kabir@integration.test',
      passwordHash: 'hashed-pw',
      role: 'BUILDER',
      roles: ['FRONTEND'],
      lookingForRoles: ['ML'],
      skills: [{ skillId: skillReact._id, level: 3 }],
      interests: [],
      availability: { slots: [], mode: 'REMOTE' },
      experienceLevel: 4,
      college: 'BITS Pilani',
      city: 'Pune',
    });

    otherEventUser = await User.create({
      name: 'Event2 Only Builder',
      email: 'e2@integration.test',
      passwordHash: 'hashed-pw',
      role: 'BUILDER',
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI'],
      availability: { slots: ['evenings'], mode: 'FLEXIBLE' },
      experienceLevel: 2,
      college: 'IIT Delhi',
    });

    const futureStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const futureEnd = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    const futureDeadline = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

    event1 = await Event.create({
      organiserId: organiser._id,
      name: 'Winter Hack 2026',
      startAt: futureStart,
      endAt: futureEnd,
      teamMin: 2,
      teamMax: 4,
      themes: ['AI', 'EdTech'],
      teamDeadline: futureDeadline,
      participants: [aman._id, sara._id, nidhi._id, kabir._id],
    });

    event2 = await Event.create({
      organiserId: organiser._id,
      name: 'Spring Sprint 2026',
      startAt: futureStart,
      endAt: futureEnd,
      teamMin: 2,
      teamMax: 4,
      themes: ['AI'],
      teamDeadline: futureDeadline,
      participants: [aman._id, otherEventUser._id],
    });

    await EventParticipant.create([
      { eventId: event1._id, userId: aman._id, status: 'ACTIVE' },
      { eventId: event1._id, userId: sara._id, status: 'ACTIVE' },
      { eventId: event1._id, userId: nidhi._id, status: 'ACTIVE' },
      { eventId: event1._id, userId: kabir._id, status: 'ACTIVE' },
      { eventId: event2._id, userId: aman._id, status: 'ACTIVE' },
      { eventId: event2._id, userId: otherEventUser._id, status: 'ACTIVE' },
    ]);

    amanToken = signAccessToken(aman);
    nidhiToken = signAccessToken(nidhi);
  });

  it('requires authentication on GET /api/v1/events/:id/deck', async () => {
    const res = await request(app).get(`/api/v1/events/${event1._id}/deck`);
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('1) returns ranked candidates with exact score & why; 2) isolates events; 7) hides private links', async () => {
    const res1 = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);

    expect(res1.status).toBe(200);
    expect(res1.body.success).toBe(true);
    const items = res1.body.data.items;
    expect(items.length).toBe(3);

    // Verify descending ranking order and Sara's exact PS10 breakdown (score = 64)
    expect(items[0].rankingScore).toBeGreaterThanOrEqual(items[1].rankingScore);
    expect(items[1].rankingScore).toBeGreaterThanOrEqual(items[2].rankingScore);
    const saraCard = items.find((i) => i.id === String(sara._id));
    expect(saraCard).toBeTruthy();
    expect(saraCard.score).toBe(64);
    expect(saraCard.breakdown.complementarity).toBe(30.0);
    expect(saraCard.breakdown.interests).toBe(6.7);
    expect(saraCard.breakdown.availability).toBe(10.0);
    expect(saraCard.breakdown.experience).toBe(7.5);
    expect(saraCard.breakdown.proximity).toBe(10.0);
    expect(saraCard.reasons.length).toBeGreaterThan(0);

    // Private links, email, and passwordHash must never be exposed pre-match
    for (const card of items) {
      expect(card.target.links).toBeUndefined();
      expect(card.target.email).toBeUndefined();
      expect(card.target.passwordHash).toBeUndefined();
    }

    // Profile route must also hide links before match
    const profileRes = await request(app)
      .get(`/api/v1/profile/${sara._id}`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.profile).toBeTruthy();
    expect(profileRes.body.data.profile.links).toBeUndefined();

    // Event 2 deck must return ONLY event 2 participants
    const res2 = await request(app)
      .get(`/api/v1/events/${event2._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(res2.status).toBe(200);
    expect(res2.body.data.items.map((i) => i.id)).toEqual([String(otherEventUser._id)]);
  });

  it('3) excludes blocked candidate via POST /api/v1/blocks and invalidates cache', async () => {
    // Prime cache
    const initial = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(initial.body.data.items.some((i) => i.id === String(kabir._id))).toBe(true);

    // Block Kabir through real safety endpoint
    const blockRes = await request(app)
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${amanToken}`)
      .send({ blockedId: String(kabir._id), reason: 'Test block' });
    expect(blockRes.status).toBe(201);

    const afterBlock = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(afterBlock.status).toBe(200);
    expect(afterBlock.body.data.cached).toBe(false);
    expect(afterBlock.body.data.items.some((i) => i.id === String(kabir._id))).toBe(false);
  });

  it('4) hides PASSed candidate during 7-day cooldown and re-surfaces after 7 days', async () => {
    const swipeRes = await request(app)
      .post(`/api/v1/events/${event1._id}/swipes`)
      .set('Authorization', `Bearer ${amanToken}`)
      .send({ targetType: 'USER', targetId: String(sara._id), action: 'PASS' });
    expect(swipeRes.status).toBe(201);

    const duringCooldown = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(duringCooldown.body.data.items.some((i) => i.id === String(sara._id))).toBe(false);

    // Simulate 8 days elapsed on PASS swipe and clear cache
    await Swipe.updateOne(
      { eventId: event1._id, fromUser: aman._id, targetId: sara._id },
      { $set: { lastActionAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } }
    );
    matchingCache.clear();

    const afterCooldown = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(afterCooldown.body.data.items.some((i) => i.id === String(sara._id))).toBe(true);
  });

  it('5) invalidates deck cache on PUT /api/v1/profile/me', async () => {
    const first = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(first.body.data.cached).toBe(false);

    const second = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(second.body.data.cached).toBe(true);

    const updateRes = await request(app)
      .put('/api/v1/profile/me')
      .set('Authorization', `Bearer ${amanToken}`)
      .send({ headline: 'Updated Frontend & AI Builder' });
    expect(updateRes.status).toBe(200);

    const afterProfileEdit = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(afterProfileEdit.body.data.cached).toBe(false);
  });

  it('6) updates team recommendations and excludes full-team members when team membership changes', async () => {
    // Prime Nidhi's team deck cache (initially 0 teams)
    const beforeTeam = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=team`)
      .set('Authorization', `Bearer ${nidhiToken}`);
    expect(beforeTeam.body.data.items.length).toBe(0);

    // Aman creates team ChaiOps seeking DESIGN
    const createTeamRes = await request(app)
      .post('/api/v1/teams')
      .set('Authorization', `Bearer ${amanToken}`)
      .send({
        eventId: String(event1._id),
        name: 'ChaiOps',
        maxSize: 2,
        openRoles: ['DESIGN'],
      });
    expect(createTeamRes.status).toBe(201);

    // Cache should be invalidated and ChaiOps must appear in Nidhi's deck
    const afterTeamCreate = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=team`)
      .set('Authorization', `Bearer ${nidhiToken}`);
    expect(afterTeamCreate.body.data.cached).toBe(false);
    expect(afterTeamCreate.body.data.items.length).toBe(1);
    expect(afterTeamCreate.body.data.items[0].name).toBe('ChaiOps');

    // Fill the team (Aman + Sara, maxSize 2) -> both should be excluded from Nidhi's USER deck
    const teamId = createTeamRes.body.data.team._id;
    await Team.updateOne(
      { _id: teamId },
      { $push: { members: sara._id }, $set: { status: 'FULL', openRoles: [] } }
    );
    await TeamMembership.create({
      eventId: event1._id,
      teamId,
      userId: sara._id,
      role: 'MEMBER',
    });
    matchingCache.clear();

    const nidhiUsers = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user`)
      .set('Authorization', `Bearer ${nidhiToken}`);
    const ids = nidhiUsers.body.data.items.map((i) => i.id);
    expect(ids).not.toContain(String(aman._id));
    expect(ids).not.toContain(String(sara._id));
    expect(ids).toContain(String(kabir._id));
  });

  it('8) paginates with cursor deterministically and produces zero duplicates across pages', async () => {
    const p1 = await request(app)
      .get(`/api/v1/events/${event1._id}/deck?type=user&limit=2`)
      .set('Authorization', `Bearer ${amanToken}`);
    expect(p1.status).toBe(200);
    expect(p1.body.data.items.length).toBe(2);
    expect(p1.body.data.hasMore).toBe(true);
    expect(p1.body.data.nextCursor).toBeTruthy();

    const p2 = await request(app)
      .get(
        `/api/v1/events/${event1._id}/deck?type=user&limit=2&cursor=${encodeURIComponent(
          p1.body.data.nextCursor
        )}`
      )
      .set('Authorization', `Bearer ${amanToken}`);
    expect(p2.status).toBe(200);
    expect(p2.body.data.items.length).toBe(1);
    expect(p2.body.data.hasMore).toBe(false);
    expect(p2.body.data.nextCursor).toBeNull();

    const allIds = [...p1.body.data.items, ...p2.body.data.items].map((i) => i.id);
    expect(new Set(allIds).size).toBe(3);
  });
});
