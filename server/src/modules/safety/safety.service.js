import Block from '../../models/Block.js';
import Match from '../../models/Match.js';
import Report from '../../models/Report.js';
import User from '../../models/User.js';
import AppError from '../../utils/appError.js';
import { isValidObjectIdString } from '../../utils/sanitize.js';
import { triggerMatchingInvalidation } from '../../utils/hooks.js';

export function buildPairKey(userAId, userBId) {
  return [String(userAId), String(userBId)].sort().join(':');
}

export async function createReport(reporterId, { reportedUserId, eventId, reason, details }) {
  if (String(reporterId) === String(reportedUserId)) {
    throw new AppError(400, 'INVALID_TARGET', 'You cannot report yourself');
  }

  const targetExists = await User.exists({ _id: reportedUserId });
  if (!targetExists) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Reported user not found');
  }

  const report = await Report.create({
    reporterId,
    reportedUserId,
    eventId: eventId || null,
    reason,
    details,
  });

  return report.toObject();
}

export async function createBlock(blockerId, { blockedId, reason }) {
  if (String(blockerId) === String(blockedId)) {
    throw new AppError(400, 'INVALID_TARGET', 'You cannot block yourself');
  }

  const targetExists = await User.exists({ _id: blockedId });
  if (!targetExists) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const block = await Block.findOneAndUpdate(
    { blockerId, blockedId },
    { $setOnInsert: { blockerId, blockedId, reason } },
    { upsert: true, new: true }
  ).lean();

  // Close access to any existing matches/chats between the two users
  const pairKey = buildPairKey(blockerId, blockedId);
  await Match.updateMany(
    { pairKey },
    { $set: { isBlocked: true, blockedBy: blockerId } }
  );

  await triggerMatchingInvalidation('invalidateOnBlock', String(blockerId), String(blockedId));

  return block;
}

/**
 * Return ONLY blocks initiated by the requesting user.
 * Never reveal to a blocked user who blocked them.
 */
export async function listMyBlocks(blockerId) {
  return Block.find({ blockerId })
    .populate('blockedId', 'name username photoUrl')
    .sort({ createdAt: -1 })
    .lean();
}

export async function unblockUser(blockerId, blockedId) {
  if (!isValidObjectIdString(String(blockedId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID');
  }

  const deleted = await Block.findOneAndDelete({ blockerId, blockedId });
  if (!deleted) {
    throw new AppError(404, 'BLOCK_NOT_FOUND', 'Block record not found');
  }

  // Reopen matches only if the counterparty has not also blocked this user
  const reverseBlock = await Block.exists({ blockerId: blockedId, blockedId: blockerId });
  if (!reverseBlock) {
    const pairKey = buildPairKey(blockerId, blockedId);
    await Match.updateMany(
      { pairKey, blockedBy: blockerId },
      { $set: { isBlocked: false, blockedBy: null } }
    );
  }

  await triggerMatchingInvalidation('invalidateOnBlock', String(blockerId), String(blockedId));
  return { unblocked: true, blockedId: String(blockedId) };
}

const VALID_REPORT_STATUSES = new Set(['OPEN', 'REVIEWED', 'DISMISSED', 'ACTIONED']);

export async function listReportsAdmin(status = null) {
  if (status && !VALID_REPORT_STATUSES.has(status)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report status filter');
  }
  const filter = status ? { status } : {};
  return Report.find(filter)
    .populate('reporterId', 'name email role')
    .populate('reportedUserId', 'name email isBanned')
    .sort({ createdAt: -1 })
    .lean();
}

export async function setUserBanStatus(userId, isBanned) {
  if (!isValidObjectIdString(String(userId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID');
  }
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { isBanned: Boolean(isBanned) }, ...(isBanned ? { $inc: { tokenVersion: 1 } } : {}) },
    { new: true }
  ).lean();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }
  await triggerMatchingInvalidation('invalidateOnProfileChange', String(userId));
  return { id: String(user._id), isBanned: user.isBanned };
}
