import mongoose from 'mongoose';
import Block from '../../models/Block.js';
import Event from '../../models/Event.js';
import Match from '../../models/Match.js';
import Message from '../../models/Message.js';
import Notification from '../../models/Notification.js';
import User from '../../models/User.js';
import AppError from '../../utils/appError.js';
import { formatUserProfile, isValidObjectIdString } from '../../utils/sanitize.js';

const BLOCKED_SHORTENER_RE =
  /\b(?:https?:\/\/)?(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|rb\.gy|is\.gd)\/\S+/i;

function encodeMessageCursor(msg) {
  return Buffer.from(
    JSON.stringify({
      createdAt: new Date(msg.createdAt).toISOString(),
      id: String(msg._id),
    }),
    'utf8'
  ).toString('base64url');
}

function decodeMessageCursor(cursor) {
  if (cursor === undefined || cursor === null) return null;
  if (typeof cursor !== 'string' || cursor.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid message cursor');
  }

  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (parsed?.createdAt && isValidObjectIdString(String(parsed.id))) {
      const dt = new Date(parsed.createdAt);
      if (!Number.isNaN(dt.getTime())) {
        return { createdAt: dt, id: new mongoose.Types.ObjectId(parsed.id) };
      }
    }
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid message cursor');
  }
  throw new AppError(400, 'VALIDATION_ERROR', 'Invalid message cursor');
}

export function formatMessageDto(msg, peerId = null) {
  const readBy = Array.isArray(msg.readBy) ? msg.readBy.map((id) => String(id)) : [];
  return {
    _id: String(msg._id),
    id: String(msg._id),
    matchId: String(msg.matchId),
    from: String(msg.from),
    senderId: String(msg.from),
    text: msg.text,
    clientId: msg.clientId,
    readBy,
    read: peerId ? readBy.includes(String(peerId)) : readBy.length > 1,
    createdAt: msg.createdAt,
  };
}

/**
 * Verifies that userId is a participant of an active, unblocked Match.
 */
export async function assertAuthorizedMatch(userId, matchId) {
  if (!isValidObjectIdString(String(matchId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID');
  }

  const user = await User.findById(userId).select('isBanned').lean();
  if (!user || user.isBanned) {
    throw new AppError(403, 'ACCOUNT_BANNED', 'User account is not permitted to chat');
  }

  const match = await Match.findById(matchId).lean();
  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
  }

  const uid = String(userId);
  const memberIds = (match.users || []).map((u) => String(u));
  if (!memberIds.includes(uid)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not a participant in this match');
  }

  if (match.isBlocked) {
    throw new AppError(403, 'MATCH_BLOCKED', 'This conversation is blocked');
  }

  const peerId = memberIds.find((id) => id !== uid) || uid;
  const blocked = await Block.exists({
    $or: [
      { blockerId: uid, blockedId: peerId },
      { blockerId: peerId, blockedId: uid },
    ],
  });
  if (blocked) {
    throw new AppError(403, 'MATCH_BLOCKED', 'Interaction blocked between users');
  }

  return { match, peerId };
}

export async function listMatches(userId) {
  const uid = String(userId);
  const [matches, blocks] = await Promise.all([
    Match.find({ users: userId, isBlocked: { $ne: true } })
      .sort({ lastMessageAt: -1, updatedAt: -1, _id: -1 })
      .lean(),
    Block.find({ $or: [{ blockerId: userId }, { blockedId: userId }] }).lean(),
  ]);

  const blockedPeers = new Set(
    blocks.map((b) => (String(b.blockerId) === uid ? String(b.blockedId) : String(b.blockerId)))
  );

  const visibleMatches = matches.filter((m) => {
    const peerId = (m.users || []).map(String).find((id) => id !== uid);
    return peerId && !blockedPeers.has(peerId);
  });

  if (visibleMatches.length === 0) return [];

  const peerIds = [...new Set(visibleMatches.map((m) => m.users.map(String).find((id) => id !== uid)))];
  const eventIds = [...new Set(visibleMatches.map((m) => String(m.eventId)))];
  const matchIds = visibleMatches.map((m) => m._id);

  const [peers, events, lastMessages, unreadAgg] = await Promise.all([
    User.find({ _id: { $in: peerIds } }).lean(),
    Event.find({ _id: { $in: eventIds } }).select('name').lean(),
    Message.aggregate([
      { $match: { matchId: { $in: matchIds } } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $group: { _id: '$matchId', doc: { $first: '$$ROOT' } } },
    ]),
    Message.aggregate([
      {
        $match: {
          matchId: { $in: matchIds },
          from: { $ne: new mongoose.Types.ObjectId(uid) },
          readBy: { $ne: new mongoose.Types.ObjectId(uid) },
        },
      },
      { $group: { _id: '$matchId', count: { $sum: 1 } } },
    ]),
  ]);

  const peerMap = new Map(peers.map((u) => [String(u._id), u]));
  const eventMap = new Map(events.map((e) => [String(e._id), e]));
  const lastMsgMap = new Map(lastMessages.map((r) => [String(r._id), r.doc]));
  const unreadMap = new Map(unreadAgg.map((r) => [String(r._id), r.count]));

  return visibleMatches.map((m) => {
    const mid = String(m._id);
    const peerId = m.users.map(String).find((id) => id !== uid);
    const peerDoc = peerMap.get(peerId);
    const eventDoc = eventMap.get(String(m.eventId));
    const lastDoc = lastMsgMap.get(mid);

    return {
      _id: mid,
      id: mid,
      eventId: String(m.eventId),
      event: eventDoc ? { _id: String(eventDoc._id), name: eventDoc.name } : null,
      otherUser: peerDoc ? formatUserProfile(peerDoc, { includePrivate: true }) : null,
      lastMessage: lastDoc ? formatMessageDto(lastDoc, peerId) : null,
      unreadCount: unreadMap.get(mid) || 0,
      lastMessageAt: m.lastMessageAt,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
    };
  });
}

export async function getMatchMessages(userId, matchId, { cursor = null, limit = 30 } = {}) {
  const { match, peerId } = await assertAuthorizedMatch(userId, matchId);
  const parsedLimit = Number(limit);
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Message limit must be an integer from 1 to 100');
  }
  const safeLimit = parsedLimit;

  const query = { matchId: match._id };
  const decodedCursor = decodeMessageCursor(cursor);
  if (decodedCursor) {
    query.$or = [
      { createdAt: { $lt: decodedCursor.createdAt } },
      { createdAt: decodedCursor.createdAt, _id: { $lt: decodedCursor.id } },
    ];
  }

  const [rows, peerDoc, eventDoc] = await Promise.all([
    Message.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(safeLimit + 1)
      .lean(),
    User.findById(peerId).lean(),
    Event.findById(match.eventId).select('name').lean(),
  ]);

  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const nextCursor = hasMore ? encodeMessageCursor(pageRows[pageRows.length - 1]) : null;
  const chronological = [...pageRows].reverse().map((m) => formatMessageDto(m, peerId));

  return {
    messages: chronological,
    nextCursor,
    match: {
      _id: String(match._id),
      id: String(match._id),
      eventId: String(match.eventId),
      event: eventDoc ? { _id: String(eventDoc._id), name: eventDoc.name } : null,
      otherUser: peerDoc ? formatUserProfile(peerDoc, { includePrivate: true }) : null,
    },
  };
}

export async function persistMessage({ userId, matchId, text, clientId }) {
  const cleanText = typeof text === 'string' ? text.trim() : '';
  const cleanClientId = typeof clientId === 'string' ? clientId.trim() : '';

  if (!cleanText || cleanText.length > 2000) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Message text must be between 1 and 2000 characters');
  }
  if (!cleanClientId || cleanClientId.length > 128) {
    throw new AppError(400, 'VALIDATION_ERROR', 'clientId must be between 1 and 128 characters');
  }
  if (BLOCKED_SHORTENER_RE.test(cleanText)) {
    throw new AppError(400, 'BLOCKED_URL_SHORTENER', 'URL shorteners are not allowed in chat messages');
  }

  const { peerId } = await assertAuthorizedMatch(userId, matchId);

  let messageDoc;
  let isDuplicate = false;

  try {
    const res = await Message.findOneAndUpdate(
      { matchId, from: userId, clientId: cleanClientId },
      {
        $setOnInsert: {
          matchId,
          from: userId,
          text: cleanText,
          clientId: cleanClientId,
          readBy: [userId],
        },
      },
      { upsert: true, new: true, includeResultMetadata: true }
    );
    messageDoc = res.value || res;
    isDuplicate = !res?.lastErrorObject?.upserted;
  } catch (err) {
    if (err?.code === 11000) {
      messageDoc = await Message.findOne({ matchId, from: userId, clientId: cleanClientId }).lean();
      if (!messageDoc) throw err;
      isDuplicate = true;
    } else {
      throw err;
    }
  }

  if (!messageDoc) {
    throw new AppError(500, 'MESSAGE_PERSIST_FAILED', 'Unable to persist message');
  }

  if (!isDuplicate && messageDoc) {
    await Match.updateOne(
      { _id: matchId },
      { $set: { lastMessageAt: messageDoc.createdAt || new Date() } }
    );
  }

  return {
    message: formatMessageDto(messageDoc, peerId),
    peerId,
    isDuplicate,
  };
}

export async function markMatchMessagesRead({ userId, matchId, upToMessageId = null }) {
  const { match, peerId } = await assertAuthorizedMatch(userId, matchId);

  const filter = {
    matchId: match._id,
    from: { $ne: userId },
    readBy: { $ne: userId },
  };
  if (upToMessageId !== null && upToMessageId !== undefined) {
    if (typeof upToMessageId !== 'string' || !isValidObjectIdString(upToMessageId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid message ID');
    }

    const boundary = await Message.findOne({
      _id: upToMessageId,
      matchId: match._id,
      from: { $ne: userId },
    })
      .select('_id createdAt')
      .lean();

    if (!boundary) {
      throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found in this match');
    }

    filter.$or = [
      { createdAt: { $lt: boundary.createdAt } },
      { createdAt: boundary.createdAt, _id: { $lte: boundary._id } },
    ];
  }

  await Message.updateMany(filter, { $addToSet: { readBy: userId } });
  return { peerId, matchId: String(matchId), upToMessageId: upToMessageId || null };
}

export async function listNotifications(userId) {
  return Notification.find({ userId }).sort({ createdAt: -1 }).limit(50).lean();
}

export async function markNotificationsRead(userId, notificationIds = []) {
  const filter = { userId, isRead: false };
  if (Array.isArray(notificationIds) && notificationIds.length > 0) {
    const validIds = notificationIds.filter((id) => isValidObjectIdString(String(id)));
    if (validIds.length > 0) filter._id = { $in: validIds };
  }
  await Notification.updateMany(filter, { $set: { isRead: true, readAt: new Date() } });
  return { updated: true };
}
