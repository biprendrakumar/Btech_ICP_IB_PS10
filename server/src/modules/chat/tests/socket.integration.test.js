import http from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { io as createClient } from 'socket.io-client';
import { authenticateToken } from '../../../middleware/auth.middleware.js';
import Block from '../../../models/Block.js';
import Event from '../../../models/Event.js';
import Invite from '../../../models/Invite.js';
import Match from '../../../models/Match.js';
import Message from '../../../models/Message.js';
import Notification from '../../../models/Notification.js';
import Team from '../../../models/Team.js';
import TeamMembership from '../../../models/TeamMembership.js';
import User from '../../../models/User.js';
import { respondToInvite, sendInvite } from '../../teams/teams.service.js';
import { emitToUsers } from '../notification.service.js';
import { initializeSocket } from '../../../realtime/socket.js';
import { signAccessToken } from '../../../utils/jwt.js';
import env from '../../../config/env.js';

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/teamup_realtime_integration_test';
const clients = new Set();
const ID_A = '507f1f77bcf86cd799439111';
const ID_B = '507f1f77bcf86cd799439112';
const ID_OUTSIDER = '507f1f77bcf86cd799439113';

let httpServer;
let ioServer;
let socketUrl;
let userA;
let userB;
let outsider;
let match;
let tokenA;
let tokenB;
let outsiderToken;

function connect(token) {
  const client = createClient(socketUrl, {
    auth: token === undefined ? {} : { token },
    reconnection: false,
    timeout: 1000,
  });
  clients.add(client);
  return client;
}

function waitFor(client, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), 3000);
    client.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
    if (event === 'connect') {
      client.once('connect_error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    }
  });
}

function emitWithAck(client, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event} acknowledgement`)), 3000);
    client.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

describe('Socket.IO chat integration with MongoDB', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, {
      dbName: 'teamup_chat_socket_test',
      autoIndex: true,
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([
      User.init(),
      Event.init(),
      Invite.init(),
      Match.init(),
      Message.init(),
      Notification.init(),
      Team.init(),
      TeamMembership.init(),
    ]);

    httpServer = http.createServer();
    ioServer = initializeSocket(httpServer, {
      verifyToken: async (token) => {
        const { tokenPayload } = await authenticateToken(token);
        return tokenPayload;
      },
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    socketUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    if (ioServer) {
      await new Promise((resolve) => ioServer.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Event.deleteMany({}),
      Invite.deleteMany({}),
      Match.deleteMany({}),
      Message.deleteMany({}),
      Notification.deleteMany({}),
      Team.deleteMany({}),
      TeamMembership.deleteMany({}),
      Block.deleteMany({}),
    ]);

    [userA, userB, outsider] = await User.create([
      { _id: ID_A, name: 'Socket User A', email: 'socket-a@test.dev', passwordHash: 'hash', role: 'BUILDER' },
      { _id: ID_B, name: 'Socket User B', email: 'socket-b@test.dev', passwordHash: 'hash', role: 'BUILDER' },
      { _id: ID_OUTSIDER, name: 'Socket Outsider', email: 'socket-out@test.dev', passwordHash: 'hash', role: 'BUILDER' },
    ]);
    const users = [userA._id, userB._id].sort((a, b) => String(a).localeCompare(String(b)));
    match = await Match.create({
      eventId: new mongoose.Types.ObjectId(),
      users,
      pairKey: users.map(String).join(':'),
    });
    tokenA = signAccessToken(userA);
    tokenB = signAccessToken(userB);
    outsiderToken = signAccessToken(outsider);
  });

  afterEach(async () => {
    for (const client of clients) client.disconnect();
    clients.clear();
    await delay(20);
  });

  it('rejects missing, invalid, and expired JWTs through the shared verifier', async () => {
    const missing = connect();
    await expect(waitFor(missing, 'connect')).rejects.toThrow(/Authentication required/);

    const invalid = connect('not-a-jwt');
    await expect(waitFor(invalid, 'connect')).rejects.toThrow(/Authentication failed/);

    const expiredToken = jwt.sign(
      { sub: String(userA._id), tv: Number(userA.tokenVersion || 0) },
      env.JWT_SECRET,
      { issuer: 'teamup-api', expiresIn: -1 }
    );
    const expired = connect(expiredToken);
    await expect(waitFor(expired, 'connect')).rejects.toThrow(/Authentication failed/);
  });

  it('persists messages before delivery, deduplicates retries, and rejects outsiders and invalid payloads', async () => {
    const clientA = connect(tokenA);
    const clientB = connect(tokenB);
    const clientOutsider = connect(outsiderToken);
    await Promise.all([
      waitFor(clientA, 'connect'),
      waitFor(clientB, 'connect'),
      waitFor(clientOutsider, 'connect'),
    ]);

    const deliveries = [];
    clientB.on('chat:message', (payload) => deliveries.push(payload));
    const persistedAtDelivery = new Promise((resolve) => {
      clientB.once('chat:message', async (payload) => {
        resolve(await Message.exists({ _id: payload.message._id, text: 'Persist before delivery' }));
      });
    });
    const firstAck = await emitWithAck(clientA, 'chat:message', {
      matchId: String(match._id),
      text: 'Persist before delivery',
      clientId: 'message-client-1',
    });
    const wasPersisted = await persistedAtDelivery;
    expect(firstAck.success).toBe(true);
    expect(deliveries).toHaveLength(1);
    expect(wasPersisted).toBeTruthy();

    const duplicateAck = await emitWithAck(clientA, 'chat:message', {
      matchId: String(match._id),
      text: 'Changed retry content',
      clientId: 'message-client-1',
    });
    await delay(40);
    expect(duplicateAck).toMatchObject({ success: true, data: { isDuplicate: true } });
    expect(deliveries).toHaveLength(1);
    expect(await Message.countDocuments({ matchId: match._id })).toBe(1);

    const outsiderError = waitFor(clientOutsider, 'chat:error');
    const outsiderAck = await emitWithAck(clientOutsider, 'chat:message', {
      matchId: String(match._id),
      text: 'Unauthorized',
      clientId: 'outsider-message',
    });
    expect(outsiderAck).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } });
    expect(await outsiderError).toMatchObject({ code: 'FORBIDDEN' });

    const senderError = waitFor(clientA, 'chat:error');
    const invalidAck = await emitWithAck(clientA, 'chat:message', {
      matchId: String(match._id),
      text: '   ',
      clientId: 'invalid-message',
    });
    expect(invalidAck).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await senderError).toMatchObject({ code: 'VALIDATION_ERROR' });
    await delay(40);
    expect(deliveries).toHaveLength(1);
    expect(await Message.countDocuments({ matchId: match._id })).toBe(1);
  });

  it('sends validated typing state only to the authorized peer', async () => {
    const clientA = connect(tokenA);
    const clientB = connect(tokenB);
    const secondClientB = connect(tokenB);
    const clientOutsider = connect(outsiderToken);
    await Promise.all([
      waitFor(clientA, 'connect'),
      waitFor(clientB, 'connect'),
      waitFor(secondClientB, 'connect'),
      waitFor(clientOutsider, 'connect'),
    ]);

    let senderEchoes = 0;
    clientA.on('chat:typing', () => {
      senderEchoes += 1;
    });
    const typingDelivery = waitFor(clientB, 'chat:typing');
    const secondTypingDelivery = waitFor(secondClientB, 'chat:typing');
    const typingAck = await emitWithAck(clientA, 'chat:typing', {
      matchId: String(match._id),
      isTyping: true,
    });
    expect(typingAck.success).toBe(true);
    expect(await typingDelivery).toMatchObject({ matchId: String(match._id), isTyping: true });
    expect(await secondTypingDelivery).toMatchObject({ matchId: String(match._id), isTyping: true });

    const stopDelivery = waitFor(clientB, 'chat:typing');
    await emitWithAck(clientA, 'chat:typing', {
      matchId: String(match._id),
      isTyping: false,
    });
    expect(await stopDelivery).toMatchObject({ isTyping: false });

    const legacyDelivery = waitFor(clientB, 'chat:typing');
    const legacyAck = await emitWithAck(clientA, 'chat:typing', {
      matchId: String(match._id),
    });
    expect(legacyAck).toMatchObject({ success: true, data: { isTyping: true } });
    expect(await legacyDelivery).toMatchObject({ isTyping: true });

    const unauthorized = await emitWithAck(clientOutsider, 'chat:typing', {
      matchId: String(match._id),
      isTyping: true,
    });
    expect(unauthorized).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } });

    const invalid = await emitWithAck(clientA, 'chat:typing', {
      matchId: String(match._id),
      isTyping: 'true',
    });
    expect(invalid).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
    await delay(40);
    expect(senderEchoes).toBe(0);
  });

  it('persists read receipts only for incoming messages in the authorized match', async () => {
    const incoming = await Message.create({
      matchId: match._id,
      from: userB._id,
      text: 'Incoming',
      clientId: 'read-incoming',
      readBy: [userB._id],
    });
    const ownMessage = await Message.create({
      matchId: match._id,
      from: userA._id,
      text: 'Outgoing',
      clientId: 'read-own',
      readBy: [userA._id],
    });
    const clientA = connect(tokenA);
    const clientB = connect(tokenB);
    const clientOutsider = connect(outsiderToken);
    await Promise.all([
      waitFor(clientA, 'connect'),
      waitFor(clientB, 'connect'),
      waitFor(clientOutsider, 'connect'),
    ]);

    let receiptCount = 0;
    clientB.on('chat:read', () => {
      receiptCount += 1;
    });
    const receiptDelivery = waitFor(clientB, 'chat:read');
    const receiptAck = await emitWithAck(clientA, 'chat:read', {
      matchId: String(match._id),
      upToMessageId: String(incoming._id),
    });
    expect(receiptAck.success).toBe(true);
    expect(await receiptDelivery).toMatchObject({ readerId: String(userA._id) });
    const savedIncoming = await Message.findById(incoming._id).lean();
    expect(savedIncoming.readBy.map(String)).toContain(String(userA._id));

    const ownBoundary = await emitWithAck(clientA, 'chat:read', {
      matchId: String(match._id),
      upToMessageId: String(ownMessage._id),
    });
    expect(ownBoundary).toMatchObject({ success: false, error: { code: 'MESSAGE_NOT_FOUND' } });

    const invalidBoundary = await emitWithAck(clientA, 'chat:read', {
      matchId: String(match._id),
      upToMessageId: 'not-an-object-id',
    });
    expect(invalidBoundary).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    const unauthorizedError = waitFor(clientOutsider, 'chat:error');
    const unauthorized = await emitWithAck(clientOutsider, 'chat:read', {
      matchId: String(match._id),
    });
    expect(unauthorized).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } });
    expect(await unauthorizedError).toMatchObject({ code: 'FORBIDDEN' });
    await delay(40);
    expect(receiptCount).toBe(1);
    const savedOwn = await Message.findById(ownMessage._id).lean();
    expect(savedOwn.readBy.map(String)).not.toContain(String(outsider._id));
  });

  it('rate-limits typing per authenticated user across multiple sockets', async () => {
    const clientA1 = connect(tokenA);
    const clientA2 = connect(tokenA);
    const clientB = connect(tokenB);
    await Promise.all([
      waitFor(clientA1, 'connect'),
      waitFor(clientA2, 'connect'),
      waitFor(clientB, 'connect'),
    ]);

    let lastAck;
    for (let index = 0; index < 31; index += 1) {
      lastAck = await emitWithAck(
        index % 2 === 0 ? clientA1 : clientA2,
        'chat:typing',
        { matchId: String(match._id), isTyping: true }
      );
      if (index < 30) expect(lastAck.success).toBe(true);
    }
    expect(lastAck).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
  });

  it('delivers notifications only to the addressed authenticated user rooms', async () => {
    const clientB = connect(tokenB);
    const secondClientB = connect(tokenB);
    const clientOutsider = connect(outsiderToken);
    await Promise.all([
      waitFor(clientB, 'connect'),
      waitFor(secondClientB, 'connect'),
      waitFor(clientOutsider, 'connect'),
    ]);

    const payload = { title: 'Private notification', body: 'For user B only' };
    const delivery = waitFor(clientB, 'notify');
    const secondDelivery = waitFor(secondClientB, 'notify');
    const emittedCount = await emitToUsers([userB._id, userB._id], 'notify', payload);

    expect(emittedCount).toBe(1);
    expect(await delivery).toEqual(payload);
    expect(await secondDelivery).toEqual(payload);
    let outsiderReceived = false;
    clientOutsider.once('notify', () => {
      outsiderReceived = true;
    });
    await delay(40);
    expect(outsiderReceived).toBe(false);
  });

  it('delivers only the existing team invite and update contracts to their recipients', async () => {
    const clientA = connect(tokenA);
    const clientB = connect(tokenB);
    const clientOutsider = connect(outsiderToken);
    await Promise.all([
      waitFor(clientA, 'connect'),
      waitFor(clientB, 'connect'),
      waitFor(clientOutsider, 'connect'),
    ]);

    const event = await Event.create({
      organiserId: userA._id,
      name: 'Team Realtime Event',
      startAt: new Date(Date.now() + 60_000),
      endAt: new Date(Date.now() + 120_000),
      teamMin: 2,
      teamMax: 4,
      teamDeadline: new Date(Date.now() + 60 * 60_000),
      participants: [userA._id, userB._id],
    });
    const team = await Team.create({
      eventId: event._id,
      name: 'Realtime Team',
      captainId: userA._id,
      members: [userA._id],
      maxSize: 4,
    });

    let inviterReceivedInvite = false;
    let outsiderReceivedInvite = false;
    clientA.once('team:invite', () => {
      inviterReceivedInvite = true;
    });
    clientOutsider.once('team:invite', () => {
      outsiderReceivedInvite = true;
    });
    const inviteDelivery = waitFor(clientB, 'team:invite');
    const invite = await sendInvite(userA._id, team._id, { toUserId: userB._id, role: 'FRONTEND' });
    const invitePayload = await inviteDelivery;
    expect(invitePayload).toMatchObject({
      invite: { _id: String(invite._id), status: 'PENDING' },
      team: { id: String(team._id), name: team.name },
    });
    await delay(30);
    expect(inviterReceivedInvite).toBe(false);
    expect(outsiderReceivedInvite).toBe(false);

    const updateForA = waitFor(clientA, 'team:updated');
    const updateForB = waitFor(clientB, 'team:updated');
    await respondToInvite(userB._id, invite._id, 'ACCEPT');
    const [updateA, updateB] = await Promise.all([updateForA, updateForB]);
    expect(updateA).toMatchObject({
      teamId: String(team._id),
      eventId: String(event._id),
      status: 'OPEN',
    });
    expect(updateB).toEqual(updateA);
    expect(await TeamMembership.countDocuments({ teamId: team._id })).toBe(1);
  });
});
