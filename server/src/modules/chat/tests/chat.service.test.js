import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Block from '../../../models/Block.js';
import Match from '../../../models/Match.js';
import Message from '../../../models/Message.js';
import User from '../../../models/User.js';
import { markMatchMessagesRead, persistMessage } from '../chat.service.js';

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/teamup_realtime_integration_test';
const ID_A = '507f1f77bcf86cd799439011';
const ID_B = '507f1f77bcf86cd799439012';

describe('chat service MongoDB integration', () => {
  let userA;
  let userB;
  let match;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI, {
      dbName: 'teamup_chat_service_test',
      autoIndex: true,
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([User.init(), Match.init(), Message.init()]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Match.deleteMany({}),
      Message.deleteMany({}),
      Block.deleteMany({}),
    ]);

    [userA, userB] = await User.create([
      { _id: ID_A, name: 'User A', email: 'a@chat.test', passwordHash: 'hash', role: 'BUILDER' },
      { _id: ID_B, name: 'User B', email: 'b@chat.test', passwordHash: 'hash', role: 'BUILDER' },
    ]);
    const users = [userA._id, userB._id].sort((a, b) => String(a).localeCompare(String(b)));
    match = await Match.create({
      eventId: new mongoose.Types.ObjectId(),
      users,
      pairKey: users.map(String).join(':'),
    });
  });

  it('persists readBy only through an incoming message in the same match', async () => {
    const earlier = await Message.create({
      matchId: match._id,
      from: userB._id,
      text: 'Earlier',
      clientId: 'earlier',
      readBy: [userB._id],
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
    });
    const boundary = await Message.create({
      matchId: match._id,
      from: userB._id,
      text: 'Boundary',
      clientId: 'boundary',
      readBy: [userB._id],
      createdAt: new Date('2026-01-01T10:01:00.000Z'),
    });
    const later = await Message.create({
      matchId: match._id,
      from: userB._id,
      text: 'Later',
      clientId: 'later',
      readBy: [userB._id],
      createdAt: new Date('2026-01-01T10:02:00.000Z'),
    });
    const ownMessage = await Message.create({
      matchId: match._id,
      from: userA._id,
      text: 'My message',
      clientId: 'own',
      readBy: [userA._id],
    });

    await markMatchMessagesRead({
      userId: userA._id,
      matchId: String(match._id),
      upToMessageId: String(boundary._id),
    });

    const [savedEarlier, savedBoundary, savedLater, savedOwn] = await Promise.all([
      Message.findById(earlier._id).lean(),
      Message.findById(boundary._id).lean(),
      Message.findById(later._id).lean(),
      Message.findById(ownMessage._id).lean(),
    ]);
    expect(savedEarlier.readBy.map(String)).toContain(String(userA._id));
    expect(savedBoundary.readBy.map(String)).toContain(String(userA._id));
    expect(savedLater.readBy.map(String)).not.toContain(String(userA._id));
    expect(savedOwn.readBy.map(String)).not.toContain(String(userB._id));
  });

  it('rejects own-message and cross-match read boundaries without updating messages', async () => {
    const ownMessage = await Message.create({
      matchId: match._id,
      from: userA._id,
      text: 'Own message',
      clientId: 'own',
    });
    const otherMatch = await Match.create({
      eventId: new mongoose.Types.ObjectId(),
      users: match.users,
      pairKey: `${match.pairKey}:other`,
    });
    const otherMatchMessage = await Message.create({
      matchId: otherMatch._id,
      from: userB._id,
      text: 'Other conversation',
      clientId: 'other-match',
    });

    await expect(
      markMatchMessagesRead({
        userId: userA._id,
        matchId: String(match._id),
        upToMessageId: String(ownMessage._id),
      })
    ).rejects.toMatchObject({ code: 'MESSAGE_NOT_FOUND' });

    await expect(
      markMatchMessagesRead({
        userId: userA._id,
        matchId: String(match._id),
        upToMessageId: String(otherMatchMessage._id),
      })
    ).rejects.toMatchObject({ code: 'MESSAGE_NOT_FOUND' });

    const untouched = await Message.findById(otherMatchMessage._id).lean();
    expect(untouched.readBy.map(String)).not.toContain(String(userA._id));
  });

  it('handles concurrent duplicate client IDs idempotently', async () => {
    const input = {
      userId: userA._id,
      matchId: String(match._id),
      text: 'First request',
      clientId: 'concurrent-client-id',
    };

    const [first, second] = await Promise.all([
      persistMessage(input),
      persistMessage({ ...input, text: 'Retry with changed text' }),
    ]);

    expect([first.isDuplicate, second.isDuplicate].sort()).toEqual([false, true]);
    expect(first.message._id).toBe(second.message._id);
    expect(await Message.countDocuments({ matchId: match._id })).toBe(1);
    const inserted = [first, second].find((result) => !result.isDuplicate);
    expect((await Message.findById(first.message._id).lean()).text).toBe(inserted.message.text);
  });

  it('rejects malformed message and client IDs before persistence', async () => {
    await expect(
      persistMessage({
        userId: userA._id,
        matchId: String(match._id),
        text: 'Hi',
        clientId: 'x'.repeat(129),
      })
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      persistMessage({
        userId: userA._id,
        matchId: 'not-an-object-id',
        text: 'Hi',
        clientId: 'valid-id',
      })
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    expect(await Message.countDocuments({ matchId: match._id })).toBe(0);
  });
});
