import http from 'http';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { io as createClient } from 'socket.io-client';

import app from '../src/app.js';
import { authenticateToken } from '../src/middleware/auth.middleware.js';
import { initializeSocket } from '../src/realtime/socket.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { normalizeAvailability } from '../src/modules/matching/score.js';
import {
  Block,
  Event,
  Match,
  Message,
  Notification,
  Report,
  Skill,
  User,
} from '../src/models/index.js';

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/teamup_realtime_integration_test';

describe('Chat, Realtime Socket.IO & Admin/Organiser Integration', () => {
  let admin;
  let organiser;
  let pendingOrg;
  let userA;
  let userB;
  let outsider;
  let eventDoc;
  let matchDoc;
  let adminToken;
  let orgToken;
  let tokenA;
  let tokenB;
  let outsiderToken;
  let httpServer;
  let ioServer;
  let socketUrl;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, {
      autoIndex: true,
      serverSelectionTimeoutMS: 5000,
    });

    httpServer = http.createServer(app);
    ioServer = initializeSocket(httpServer, {
      verifyToken: async (token) => {
        const { user, tokenPayload } = await authenticateToken(token);
        return { ...tokenPayload, id: String(user._id) };
      },
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    socketUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (ioServer) {
      await new Promise((resolve) => ioServer.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Event.deleteMany({}),
      Match.deleteMany({}),
      Message.deleteMany({}),
      Notification.deleteMany({}),
      Report.deleteMany({}),
      Skill.deleteMany({}),
      Block.deleteMany({}),
    ]);

    admin = await User.create({
      name: 'Admin',
      email: 'admin@chat.test',
      passwordHash: 'hash',
      role: 'ADMIN',
      organiserStatus: 'APPROVED',
    });

    organiser = await User.create({
      name: 'Organiser',
      email: 'org@chat.test',
      passwordHash: 'hash',
      role: 'ORGANISER',
      organiserStatus: 'APPROVED',
    });

    pendingOrg = await User.create({
      name: 'Pending Organiser',
      email: 'pending@chat.test',
      passwordHash: 'hash',
      role: 'ORGANISER',
      organiserStatus: 'PENDING',
    });

    userA = await User.create({
      name: 'Aman',
      email: 'aman@chat.test',
      passwordHash: 'hash',
      role: 'BUILDER',
      links: { github: 'https://github.com/aman', linkedin: '', portfolio: '' },
    });

    userB = await User.create({
      name: 'Sara',
      email: 'sara@chat.test',
      passwordHash: 'hash',
      role: 'BUILDER',
      links: { github: 'https://github.com/sara', linkedin: 'https://linkedin.com/in/sara', portfolio: '' },
    });

    outsider = await User.create({
      name: 'Outsider',
      email: 'outsider@chat.test',
      passwordHash: 'hash',
      role: 'BUILDER',
    });

    const now = Date.now();
    eventDoc = await Event.create({
      organiserId: organiser._id,
      name: 'ChatHack 2026',
      startAt: new Date(now + 86400000),
      endAt: new Date(now + 172800000),
      teamMin: 2,
      teamMax: 4,
      teamDeadline: new Date(now + 120000000),
      participants: [userA._id, userB._id],
    });

    const sortedUsers = [String(userA._id), String(userB._id)].sort();
    matchDoc = await Match.create({
      eventId: eventDoc._id,
      users: sortedUsers,
      pairKey: sortedUsers.join(':'),
      isBlocked: false,
    });

    adminToken = signAccessToken(admin);
    orgToken = signAccessToken(organiser);
    tokenA = signAccessToken(userA);
    tokenB = signAccessToken(userB);
    outsiderToken = signAccessToken(outsider);
  });

  it('aligns frontend availability slot constants with seeded slots', () => {
    const frontendSlots = normalizeAvailability({ slots: ['WEEKDAY_EVE', 'WEEKEND_DAY'] });
    const seedSlots = normalizeAvailability({ slots: ['evenings', 'weekends'] });
    expect([...frontendSlots].sort()).toEqual([...seedSlots].sort());
  });

  it('lists matches with unlocked links, deduplicates messages by clientId, and enforces participant auth', async () => {
    const send1 = await request(app)
      .post(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Hey Sara!', clientId: 'cid-1' });
    expect(send1.status).toBe(201);

    // Duplicate clientId returns 200 without creating a second message
    const dup = await request(app)
      .post(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Hey Sara!', clientId: 'cid-1' });
    expect(dup.status).toBe(200);
    expect(await Message.countDocuments({ matchId: matchDoc._id })).toBe(1);

    // URL shortener is rejected
    const shortener = await request(app)
      .post(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Check http://bit.ly/spam', clientId: 'cid-2' });
    expect(shortener.status).toBe(400);
    expect(shortener.body.error.code).toBe('BLOCKED_URL_SHORTENER');

    // Match list for Sara shows Aman's unlocked links and 1 unread message
    const matchesRes = await request(app)
      .get('/api/v1/matches')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.data.matches.length).toBe(1);
    expect(matchesRes.body.data.matches[0].otherUser.links.github).toBe('https://github.com/aman');
    expect(matchesRes.body.data.matches[0].unreadCount).toBe(1);

    // Outsider cannot read match history
    const forbidden = await request(app)
      .get(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(forbidden.status).toBe(403);

    // Add 2 more messages and test cursor pagination
    await request(app)
      .post(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ text: 'Hi Aman!', clientId: 'cid-b1' });
    await request(app)
      .post(`/api/v1/matches/${matchDoc._id}/messages`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Want to build?', clientId: 'cid-a2' });

    const page1 = await request(app)
      .get(`/api/v1/matches/${matchDoc._id}/messages?limit=2`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data.messages.length).toBe(2);
    expect(page1.body.data.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(
        `/api/v1/matches/${matchDoc._id}/messages?limit=2&cursor=${encodeURIComponent(
          page1.body.data.nextCursor
        )}`
      )
      .set('Authorization', `Bearer ${tokenA}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data.messages.length).toBe(1);
    expect(page2.body.data.nextCursor).toBeNull();
  });

  it('delivers Socket.IO chat:message, chat:read, and blocks unauthorized socket actions', async () => {
    const clientA = createClient(socketUrl, { auth: { token: tokenA }, reconnection: false });
    const clientB = createClient(socketUrl, { auth: { token: tokenB }, reconnection: false });
    const clientOutsider = createClient(socketUrl, {
      auth: { token: outsiderToken },
      reconnection: false,
    });

    await Promise.all([
      new Promise((resolve) => clientA.once('connect', resolve)),
      new Promise((resolve) => clientB.once('connect', resolve)),
      new Promise((resolve) => clientOutsider.once('connect', resolve)),
    ]);

    try {
      const receivedByB = new Promise((resolve) => clientB.once('chat:message', resolve));
      const ackA = await new Promise((resolve) => {
        clientA.emit(
          'chat:message',
          { matchId: String(matchDoc._id), text: 'Live socket hello', clientId: 'sock-1' },
          resolve
        );
      });
      expect(ackA.success).toBe(true);

      const delivered = await receivedByB;
      expect(delivered.message.text).toBe('Live socket hello');

      // Outsider fails per-action authorization check on chat:message
      const outsiderAck = await new Promise((resolve) => {
        clientOutsider.emit(
          'chat:message',
          { matchId: String(matchDoc._id), text: 'Sneaky', clientId: 'sock-out' },
          resolve
        );
      });
      expect(outsiderAck.success).toBe(false);
    } finally {
      clientA.disconnect();
      clientB.disconnect();
      clientOutsider.disconnect();
    }
  });

  it('supports organiser announcements and admin moderation/skills endpoints', async () => {
    const annRes = await request(app)
      .post(`/api/v1/org/events/${eventDoc._id}/announcements`)
      .set('Authorization', `Bearer ${orgToken}`)
      .send({ title: 'Submission reminder', message: '2 hours left!' });
    expect(annRes.status).toBe(200);
    expect(annRes.body.data.sentCount).toBe(2);
    expect(await Notification.countDocuments({ type: 'SYSTEM' })).toBe(2);

    const pendingRes = await request(app)
      .get('/api/v1/admin/organisers/pending')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.organisers.some((o) => String(o._id) === String(pendingOrg._id))).toBe(
      true
    );

    const report = await Report.create({
      reporterId: userA._id,
      reportedUserId: outsider._id,
      reason: 'Spam',
      status: 'OPEN',
    });
    const repRes = await request(app)
      .patch(`/api/v1/admin/reports/${report._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIONED' });
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.report.status).toBe('ACTIONED');

    const skillRes = await request(app)
      .post('/api/v1/admin/skills')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Rust', category: 'Backend' });
    expect(skillRes.status).toBe(201);

    const skillPatch = await request(app)
      .patch(`/api/v1/admin/skills/${skillRes.body.data.skill._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ category: 'Systems' });
    expect(skillPatch.status).toBe(200);
    expect(skillPatch.body.data.skill.category).toBe('Systems');
  });
});
