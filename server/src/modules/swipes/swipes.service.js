import Block from '../../models/Block.js';
import Event from '../../models/Event.js';
import EventParticipant from '../../models/EventParticipant.js';
import Match from '../../models/Match.js';
import Notification from '../../models/Notification.js';
import Swipe from '../../models/Swipe.js';
import Team from '../../models/Team.js';
import User from '../../models/User.js';
import AppError from '../../utils/appError.js';
import { formatUserProfile, isValidObjectIdString } from '../../utils/sanitize.js';
import { triggerMatchingInvalidation, triggerRealtimeEvent } from '../../utils/hooks.js';

export const DAILY_SWIPE_LIMIT = 100;
export const PASS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function startOfUtcDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function buildPairKey(userAId, userBId) {
  return [String(userAId), String(userBId)].sort().join(':');
}

async function ensureEventParticipant(eventId, userId) {
  const event = await Event.findById(eventId).lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  const inArray = (event.participants || []).some((p) => String(p) === String(userId));
  const inTable = inArray
    ? true
    : Boolean(await EventParticipant.exists({ eventId, userId, status: 'ACTIVE' }));

  if (!inTable) {
    throw new AppError(403, 'NOT_EVENT_PARTICIPANT', 'You must join this event before swiping');
  }
  return event;
}

/**
 * Create/update a swipe idempotently and create at most one Match on mutual LIKE/SUPER.
 */
export async function recordSwipe(fromUserId, eventId, { targetType = 'USER', targetId, action }) {
  if (!isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }

  const fromIdStr = String(fromUserId);
  const targetIdStr = String(targetId);

  if (targetType === 'USER' && fromIdStr === targetIdStr) {
    throw new AppError(400, 'INVALID_TARGET', 'Cannot swipe on yourself');
  }

  const event = await ensureEventParticipant(eventId, fromUserId);

  // Validate target & blocks
  if (targetType === 'USER') {
    const targetUser = await User.findById(targetId).lean();
    if (!targetUser || targetUser.isBanned) {
      throw new AppError(404, 'TARGET_NOT_FOUND', 'Candidate user not found');
    }
    const targetInEvent =
      (event.participants || []).some((p) => String(p) === targetIdStr) ||
      Boolean(await EventParticipant.exists({ eventId, userId: targetId, status: 'ACTIVE' }));
    if (!targetInEvent) {
      throw new AppError(400, 'TARGET_NOT_IN_EVENT', 'Target user is not participating in this event');
    }

    const blocked = await Block.exists({
      $or: [
        { blockerId: fromUserId, blockedId: targetId },
        { blockerId: targetId, blockedId: fromUserId },
      ],
    });
    if (blocked) {
      throw new AppError(403, 'INTERACTION_BLOCKED', 'Cannot interact with this user');
    }
  } else {
    const team = await Team.findOne({ _id: targetId, eventId }).lean();
    if (!team) {
      throw new AppError(404, 'TEAM_NOT_FOUND', 'Target team not found in this event');
    }
    if (team.status !== 'OPEN') {
      throw new AppError(409, 'TEAM_NOT_OPEN', 'Target team is no longer open');
    }
    if ((team.members || []).some((m) => String(m) === fromIdStr)) {
      throw new AppError(400, 'INVALID_TARGET', 'Cannot swipe on your own team');
    }
    const blocked = await Block.exists({
      $or: [
        { blockerId: fromUserId, blockedId: team.captainId },
        { blockerId: team.captainId, blockedId: fromUserId },
      ],
    });
    if (blocked) {
      throw new AppError(403, 'INTERACTION_BLOCKED', 'Cannot interact with this team');
    }
  }

  const now = new Date();
  const existing = await Swipe.findOne({ eventId, fromUser: fromUserId, targetType, targetId });

  let swipeDoc = existing;
  let idempotent = false;

  if (existing) {
    if (existing.action === action) {
      idempotent = true;
    } else if (existing.action === 'PASS') {
      const elapsed = now.getTime() - new Date(existing.lastActionAt || existing.updatedAt || existing.createdAt).getTime();
      if (elapsed < PASS_COOLDOWN_MS) {
        throw new AppError(409, 'SWIPE_COOLDOWN', 'Passed profile is in 7-day cooldown');
      }
      // Enforce daily limit before converting an expired PASS into a new action
      const todayCount = await Swipe.countDocuments({
        fromUser: fromUserId,
        lastActionAt: { $gte: startOfUtcDay(now) },
      });
      if (todayCount >= DAILY_SWIPE_LIMIT) {
        throw new AppError(429, 'DAILY_SWIPE_LIMIT', 'Daily swipe limit of 100 reached');
      }
      existing.action = action;
      existing.lastActionAt = now;
      await existing.save();
      swipeDoc = existing;
    } else {
      throw new AppError(409, 'ALREADY_SWIPED', 'You have already swiped on this target');
    }
  } else {
    const todayCount = await Swipe.countDocuments({
      fromUser: fromUserId,
      lastActionAt: { $gte: startOfUtcDay(now) },
    });
    if (todayCount >= DAILY_SWIPE_LIMIT) {
      throw new AppError(429, 'DAILY_SWIPE_LIMIT', 'Daily swipe limit of 100 reached');
    }

    try {
      swipeDoc = await Swipe.create({
        eventId,
        fromUser: fromUserId,
        targetType,
        targetId,
        action,
        lastActionAt: now,
      });
    } catch (err) {
      if (err?.code === 11000) {
        swipeDoc = await Swipe.findOne({ eventId, fromUser: fromUserId, targetType, targetId });
        if (swipeDoc && swipeDoc.action === action) {
          idempotent = true;
        } else {
          throw new AppError(409, 'ALREADY_SWIPED', 'You have already swiped on this target');
        }
      } else {
        throw err;
      }
    }
  }

  await triggerMatchingInvalidation('invalidateOnSwipe', fromIdStr, String(eventId), targetIdStr);

  // Mutual matching check for USER LIKE / SUPER
  let match = null;
  let isNewMatch = false;

  if (targetType === 'USER' && (action === 'LIKE' || action === 'SUPER')) {
    const reverseLike = await Swipe.findOne({
      eventId,
      fromUser: targetId,
      targetType: 'USER',
      targetId: fromUserId,
      action: { $in: ['LIKE', 'SUPER'] },
    }).lean();

    if (reverseLike) {
      const sortedUsers = [fromIdStr, targetIdStr].sort();
      const pairKey = sortedUsers.join(':');

      // Deterministic, concurrency-safe single Match creation via { eventId, pairKey } unique index
      try {
        const upsertResult = await Match.findOneAndUpdate(
          { eventId, pairKey },
          {
            $setOnInsert: {
              eventId,
              users: sortedUsers,
              pairKey,
              isBlocked: false,
            },
          },
          { upsert: true, new: true, includeResultMetadata: true }
        );
        match = upsertResult.value || upsertResult;
        isNewMatch = Boolean(upsertResult?.lastErrorObject?.upserted);
      } catch (err) {
        if (err?.code === 11000) {
          match = await Match.findOne({ eventId, pairKey });
          isNewMatch = false;
        } else {
          throw err;
        }
      }

      if (match && isNewMatch) {
        const [fromProfile, targetProfile] = await Promise.all([
          User.findById(fromUserId).lean(),
          User.findById(targetId).lean(),
        ]);

        const notifPayloadA = {
          matchId: String(match._id),
          eventId: String(eventId),
          user: formatUserProfile(targetProfile, { includePrivate: true }),
        };
        const notifPayloadB = {
          matchId: String(match._id),
          eventId: String(eventId),
          user: formatUserProfile(fromProfile, { includePrivate: true }),
        };

        await Notification.insertMany([
          {
            userId: fromUserId,
            type: 'MATCH_NEW',
            title: 'New Match!',
            body: `You matched with ${targetProfile?.name || 'a builder'}`,
            data: { matchId: String(match._id), eventId: String(eventId), peerId: targetIdStr },
          },
          {
            userId: targetId,
            type: 'MATCH_NEW',
            title: 'New Match!',
            body: `You matched with ${fromProfile?.name || 'a builder'}`,
            data: { matchId: String(match._id), eventId: String(eventId), peerId: fromIdStr },
          },
        ]).catch(() => {});

        await Promise.all([
          triggerRealtimeEvent('match:new', [fromIdStr], notifPayloadA),
          triggerRealtimeEvent('match:new', [targetIdStr], notifPayloadB),
        ]);
      }
    }
  }

  return {
    swipe: swipeDoc,
    idempotent,
    matched: Boolean(match),
    isNewMatch,
    match,
  };
}

/**
 * Undo the most recent PASS swipe (maximum 1 PASS undo per UTC day).
 */
export async function undoLastPass(userId, eventId = null) {
  if (eventId && !isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }

  const now = new Date();
  const dayStart = startOfUtcDay(now);

  // Atomically claim today's single PASS undo allowance
  const claimed = await User.findOneAndUpdate(
    {
      _id: userId,
      $or: [{ lastPassUndoAt: null }, { lastPassUndoAt: { $lt: dayStart } }],
    },
    { $set: { lastPassUndoAt: now } },
    { new: false }
  );

  if (!claimed) {
    throw new AppError(429, 'UNDO_LIMIT_REACHED', 'Only one PASS undo is allowed per day');
  }

  const query = { fromUser: userId, action: 'PASS' };
  if (eventId) {
    query.eventId = eventId;
  }

  const lastPass = await Swipe.findOne(query).sort({ lastActionAt: -1, createdAt: -1 });
  if (!lastPass) {
    // Restore previous undo timestamp if there was nothing to undo
    await User.updateOne({ _id: userId }, { $set: { lastPassUndoAt: claimed.lastPassUndoAt ?? null } });
    throw new AppError(404, 'NO_PASS_TO_UNDO', 'No PASS swipe found to undo');
  }

  await Swipe.deleteOne({ _id: lastPass._id });
  await triggerMatchingInvalidation(
    'invalidateOnSwipe',
    String(userId),
    String(lastPass.eventId),
    String(lastPass.targetId)
  );

  return {
    undone: true,
    swipe: {
      eventId: String(lastPass.eventId),
      targetType: lastPass.targetType,
      targetId: String(lastPass.targetId),
    },
  };
}
