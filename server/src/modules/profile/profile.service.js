import User from '../../models/User.js';
import Skill from '../../models/Skill.js';
import Match from '../../models/Match.js';
import Block from '../../models/Block.js';
import EventParticipant from '../../models/EventParticipant.js';
import AppError from '../../utils/appError.js';
import { formatUserProfile, isValidObjectIdString } from '../../utils/sanitize.js';
import { calculateProfileCompleteness } from '../../utils/completeness.js';
import { triggerMatchingInvalidation } from '../../utils/hooks.js';

export async function getMyProfile(userId) {
  const user = await User.findById(userId).populate('skills.skillId', 'name category');
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return formatUserProfile(user, { includePrivate: true, includeSelfEmail: true });
}

export async function updateMyProfile(userId, updates) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

  if (updates.username && updates.username !== user.username) {
    const taken = await User.findOne({ username: updates.username, _id: { $ne: userId } });
    if (taken) {
      throw new AppError(409, 'USERNAME_EXISTS', 'Username is already taken');
    }
  }

  const normalizedUpdates = { ...updates };
  if (Array.isArray(updates.skills) && updates.skills.length > 0) {
    const deduped = new Map();
    for (const entry of updates.skills) {
      deduped.set(String(entry.skillId), entry);
    }
    normalizedUpdates.skills = [...deduped.values()];
    const skillIds = normalizedUpdates.skills.map((s) => s.skillId);
    const foundCount = await Skill.countDocuments({ _id: { $in: skillIds } });
    if (foundCount !== skillIds.length) {
      throw new AppError(400, 'INVALID_SKILL', 'One or more skillId values do not exist');
    }
  }
  if (Array.isArray(updates.availability)) {
    normalizedUpdates.availability = {
      slots: updates.availability,
      mode: user.availability?.mode || 'FLEXIBLE',
      timezone: user.availability?.timezone || 'UTC',
    };
  } else if (updates.availability && typeof updates.availability === 'object') {
    normalizedUpdates.availability = {
      slots: updates.availability.slots ?? user.availability?.slots ?? [],
      mode: updates.availability.mode ?? user.availability?.mode ?? 'FLEXIBLE',
      timezone: updates.availability.timezone ?? user.availability?.timezone ?? 'UTC',
    };
  }

  if (updates.links) {
    normalizedUpdates.links = {
      github: updates.links.github ?? user.links?.github ?? '',
      linkedin: updates.links.linkedin ?? user.links?.linkedin ?? '',
      portfolio: updates.links.portfolio ?? user.links?.portfolio ?? '',
    };
  }

  Object.assign(user, normalizedUpdates);
  user.completeness = calculateProfileCompleteness(user);
  user.lastActiveAt = new Date();
  await user.save();
  await user.populate('skills.skillId', 'name category');

  const participations = await EventParticipant.find({ userId, status: 'ACTIVE' })
    .select('eventId')
    .lean();
  const eventIds = participations.map((p) => String(p.eventId));
  await triggerMatchingInvalidation('invalidateOnProfileChange', String(userId), eventIds);

  return formatUserProfile(user, { includePrivate: true, includeSelfEmail: true });
}

export async function getPublicOrMatchedProfile(viewerId, targetIdOrUsername) {
  const identifier = String(targetIdOrUsername || '').trim();
  if (!identifier) {
    throw new AppError(400, 'VALIDATION_ERROR', 'User identifier is required');
  }

  const targetQuery = isValidObjectIdString(identifier)
    ? { _id: identifier }
    : { username: identifier.toLowerCase() };

  const target = await User.findOne(targetQuery).populate('skills.skillId', 'name category');
  if (!target || target.isBanned) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const targetUserId = target._id;
  const isSelf = String(viewerId) === String(targetUserId);

  if (!isSelf) {
    const blocked = await Block.exists({
      $or: [
        { blockerId: viewerId, blockedId: targetUserId },
        { blockerId: targetUserId, blockedId: viewerId },
      ],
    });
    if (blocked) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User profile not available');
    }
  }

  let hasMatch = false;
  if (!isSelf) {
    hasMatch = Boolean(
      await Match.exists({
        users: { $all: [viewerId, targetUserId] },
        isBlocked: false,
      })
    );
  }

  const formatted = formatUserProfile(target, {
    includePrivate: isSelf || hasMatch,
    includeSelfEmail: isSelf,
  });

  return {
    ...formatted,
    isMatched: isSelf || hasMatch,
  };
}

export async function listSkills(searchQuery = '', { includeInactive = false } = {}) {
  const filter = includeInactive ? {} : { active: { $ne: false } };
  if (typeof searchQuery === 'string' && searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { category: regex }, { aliases: regex }];
  }
  return Skill.find(filter).sort({ category: 1, name: 1 }).lean();
}
