import { runWithTransaction } from '../../config/db.js';
import Block from '../../models/Block.js';
import Event from '../../models/Event.js';
import EventParticipant from '../../models/EventParticipant.js';
import Invite from '../../models/Invite.js';
import JoinRequest from '../../models/JoinRequest.js';
import Notification from '../../models/Notification.js';
import Team from '../../models/Team.js';
import TeamMembership from '../../models/TeamMembership.js';
import User from '../../models/User.js';
import AppError from '../../utils/appError.js';
import { isValidObjectIdString } from '../../utils/sanitize.js';
import { triggerMatchingInvalidation, triggerRealtimeEvent } from '../../utils/hooks.js';

export const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

async function ensureEventReadyForTeamMutation(eventId, userId = null) {
  const event = await Event.findById(eventId).lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  if (new Date() > new Date(event.teamDeadline)) {
    throw new AppError(400, 'TEAM_DEADLINE_PASSED', 'Team formation deadline has passed');
  }
  if (userId) {
    const isParticipant =
      (event.participants || []).some((p) => String(p) === String(userId)) ||
      Boolean(await EventParticipant.exists({ eventId, userId, status: 'ACTIVE' }));
    if (!isParticipant) {
      throw new AppError(403, 'NOT_EVENT_PARTICIPANT', 'User must join the event first');
    }
  }
  return event;
}

/**
 * Atomically reserve a seat in an OPEN team and create TeamMembership.
 * Guarantees capacity enforcement and one-team-per-builder-per-event under concurrency.
 */
async function addMemberAtomically({ teamId, eventId, userId, roleToPull = '' }) {
  return runWithTransaction(async (session) => {
    const sessionOpt = session ? { session } : {};

    const normalizedRole = roleToPull ? String(roleToPull).trim() : '';
    const pullCandidates = normalizedRole
      ? [...new Set([normalizedRole, normalizedRole.toUpperCase(), normalizedRole.toLowerCase()])]
      : [];
    const pullUpdate = pullCandidates.length > 0 ? { $pullAll: { openRoles: pullCandidates } } : {};
    const updatedTeam = await Team.findOneAndUpdate(
      {
        _id: teamId,
        status: 'OPEN',
        members: { $ne: userId },
        $expr: { $lt: [{ $size: '$members' }, '$maxSize'] },
      },
      {
        $push: { members: userId },
        ...pullUpdate,
      },
      { new: true, ...sessionOpt }
    );

    if (!updatedTeam) {
      const current = await Team.findById(teamId, null, sessionOpt).lean();
      if (!current) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
      if ((current.members || []).some((m) => String(m) === String(userId))) {
        throw new AppError(409, 'ALREADY_IN_TEAM', 'User is already a member of this team');
      }
      if (current.status === 'LOCKED') {
        throw new AppError(409, 'TEAM_LOCKED', 'Team is locked');
      }
      throw new AppError(409, 'TEAM_FULL', 'Team has reached maximum capacity');
    }

    if (updatedTeam.members.length >= updatedTeam.maxSize && updatedTeam.status !== 'FULL') {
      updatedTeam.status = 'FULL';
      await updatedTeam.save(sessionOpt);
    }

    try {
      await TeamMembership.create(
        [
          {
            eventId: updatedTeam.eventId || eventId,
            teamId: updatedTeam._id,
            userId,
            role: 'MEMBER',
          },
        ],
        sessionOpt
      );
    } catch (err) {
      // If running without replica-set transactions, compensate atomic $push before rethrowing
      if (!session) {
        await Team.updateOne(
          { _id: teamId },
          {
            $pull: { members: userId },
            $set: { status: 'OPEN' },
            ...(normalizedRole ? { $addToSet: { openRoles: normalizedRole } } : {}),
          }
        ).catch(() => {});
      }
      if (err?.code === 11000) {
        throw new AppError(409, 'ALREADY_IN_TEAM', 'Builder is already in a team for this event');
      }
      throw err;
    }

    return updatedTeam;
  });
}

export async function createTeam(captainId, { eventId, name, maxSize, openRoles = [] }) {
  const event = await ensureEventReadyForTeamMutation(eventId, captainId);
  const resolvedMax = maxSize ?? event.teamMax;

  if (resolvedMax < event.teamMin || resolvedMax > event.teamMax) {
    throw new AppError(
      400,
      'INVALID_TEAM_SIZE',
      `Team maxSize must be between ${event.teamMin} and ${event.teamMax}`
    );
  }

  const created = await runWithTransaction(async (session) => {
    const sessionOpt = session ? { session } : {};
    const existingMembership = await TeamMembership.findOne({ eventId, userId: captainId }, null, sessionOpt);
    if (existingMembership) {
      throw new AppError(409, 'ALREADY_IN_TEAM', 'You are already in a team for this event');
    }

    const [team] = await Team.create(
      [
        {
          eventId,
          name,
          captainId,
          members: [captainId],
          maxSize: resolvedMax,
          openRoles,
          status: resolvedMax <= 1 ? 'FULL' : 'OPEN',
        },
      ],
      sessionOpt
    );

    try {
      await TeamMembership.create(
        [
          {
            eventId,
            teamId: team._id,
            userId: captainId,
            role: 'CAPTAIN',
          },
        ],
        sessionOpt
      );
    } catch (err) {
      if (!session) {
        await Team.deleteOne({ _id: team._id }).catch(() => {});
      }
      if (err?.code === 11000) {
        throw new AppError(409, 'ALREADY_IN_TEAM', 'You are already in a team for this event');
      }
      throw err;
    }

    return team;
  });

  await triggerMatchingInvalidation('invalidateOnTeamChange', String(eventId));
  return created.toObject();
}

export async function listTeams(eventId = null, userId = null) {
  const filter = {};
  if (eventId) {
    if (!isValidObjectIdString(String(eventId))) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
    }
    filter.eventId = eventId;
  } else if (userId) {
    filter.members = userId;
  }

  return Team.find(filter)
    .populate('captainId', 'name username photoUrl roles')
    .populate('members', 'name username photoUrl roles')
    .sort({ createdAt: -1 })
    .lean();
}

export async function getTeamById(teamId) {
  if (!isValidObjectIdString(String(teamId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid team ID');
  }

  const team = await Team.findById(teamId)
    .populate('captainId', 'name username photoUrl roles headline')
    .populate('members', 'name username photoUrl roles headline')
    .lean();

  if (!team) {
    throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  }

  const [pendingInvites, joinRequests] = await Promise.all([
    Invite.find({ teamId, status: 'PENDING', expiresAt: { $gt: new Date() } })
      .populate('toUser', 'name username photoUrl roles')
      .sort({ createdAt: -1 })
      .lean(),
    JoinRequest.find({ teamId, status: 'PENDING' })
      .populate('fromUser', 'name username photoUrl roles')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return {
    ...team,
    pendingInvites: pendingInvites.map((inv) => ({ ...inv, user: inv.toUser })),
    joinRequests: joinRequests.map((req) => ({ ...req, user: req.fromUser })),
  };
}

export async function sendInvite(captainId, teamId, { toUserId, target, role = '' }) {
  if (!isValidObjectIdString(String(teamId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid team ID');
  }

  const team = await Team.findById(teamId);
  if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  if (String(team.captainId) !== String(captainId)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the team captain can send invitations');
  }

  const identifier = String(toUserId || target || '').trim();
  if (!identifier) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Target user ID or username is required');
  }

  const targetUser = isValidObjectIdString(identifier)
    ? await User.findById(identifier).lean()
    : await User.findOne({ username: identifier.toLowerCase() }).lean();

  if (!targetUser || targetUser.isBanned) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Invited user not found');
  }
  const resolvedToUserId = targetUser._id;

  await ensureEventReadyForTeamMutation(team.eventId, resolvedToUserId);

  if (team.status !== 'OPEN' || team.members.length >= team.maxSize) {
    throw new AppError(409, 'TEAM_FULL', 'Team is not accepting new members');
  }

  const blocked = await Block.exists({
    $or: [
      { blockerId: captainId, blockedId: resolvedToUserId },
      { blockerId: resolvedToUserId, blockedId: captainId },
    ],
  });
  if (blocked) {
    throw new AppError(403, 'INTERACTION_BLOCKED', 'Cannot invite this user');
  }

  const existingMembership = await TeamMembership.findOne({
    eventId: team.eventId,
    userId: resolvedToUserId,
  }).lean();
  if (existingMembership) {
    throw new AppError(409, 'ALREADY_IN_TEAM', 'User is already in a team for this event');
  }

  const existingInvite = await Invite.findOne({
    teamId,
    toUser: resolvedToUserId,
    status: 'PENDING',
    expiresAt: { $gt: new Date() },
  });
  if (existingInvite) {
    return existingInvite.toObject();
  }

  const invite = await Invite.create({
    eventId: team.eventId,
    teamId: team._id,
    fromUser: captainId,
    toUser: resolvedToUserId,
    role,
    status: 'PENDING',
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });

  await Notification.create({
    userId: resolvedToUserId,
    type: 'TEAM_INVITE',
    title: 'Team Invitation',
    body: `You were invited to join ${team.name}`,
    data: { inviteId: String(invite._id), teamId: String(team._id), eventId: String(team.eventId) },
  }).catch(() => {});

  await triggerRealtimeEvent('team:invite', [String(resolvedToUserId)], {
    invite: invite.toObject(),
    team: { id: String(team._id), name: team.name },
  });

  return invite.toObject();
}

export async function respondToInvite(userId, inviteId, action) {
  if (!isValidObjectIdString(String(inviteId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid invite ID');
  }

  const invite = await Invite.findById(inviteId);
  if (!invite) throw new AppError(404, 'INVITE_NOT_FOUND', 'Invitation not found');
  if (String(invite.toUser) !== String(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not authorized to respond to this invitation');
  }
  if (invite.status !== 'PENDING') {
    throw new AppError(409, 'INVITE_ALREADY_HANDLED', `Invitation is already ${invite.status}`);
  }

  if (new Date() > new Date(invite.expiresAt)) {
    invite.status = 'EXPIRED';
    await invite.save();
    throw new AppError(410, 'INVITE_EXPIRED', 'Invitation has expired after 48 hours');
  }

  if (action === 'DECLINE') {
    invite.status = 'DECLINED';
    await invite.save();
    return { invite: invite.toObject(), team: null };
  }

  await ensureEventReadyForTeamMutation(invite.eventId, userId);

  const updatedTeam = await addMemberAtomically({
    teamId: invite.teamId,
    eventId: invite.eventId,
    userId,
    roleToPull: invite.role,
  });

  invite.status = 'ACCEPTED';
  await invite.save();

  await triggerMatchingInvalidation('invalidateOnTeamChange', String(invite.eventId));
  await triggerRealtimeEvent(
    'team:updated',
    updatedTeam.members.map(String),
    { teamId: String(updatedTeam._id), eventId: String(updatedTeam.eventId), status: updatedTeam.status }
  );

  return { invite: invite.toObject(), team: updatedTeam.toObject() };
}

export async function createJoinRequest(userId, teamId, { role = '', message = '' }) {
  if (!isValidObjectIdString(String(teamId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid team ID');
  }

  const team = await Team.findById(teamId);
  if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');

  await ensureEventReadyForTeamMutation(team.eventId, userId);

  if (team.status !== 'OPEN' || team.members.length >= team.maxSize) {
    throw new AppError(409, 'TEAM_FULL', 'Team is not accepting join requests');
  }

  const blocked = await Block.exists({
    $or: [
      { blockerId: userId, blockedId: team.captainId },
      { blockerId: team.captainId, blockedId: userId },
    ],
  });
  if (blocked) {
    throw new AppError(403, 'INTERACTION_BLOCKED', 'Cannot request to join this team');
  }

  const existingMembership = await TeamMembership.findOne({ eventId: team.eventId, userId }).lean();
  if (existingMembership) {
    throw new AppError(409, 'ALREADY_IN_TEAM', 'You are already in a team for this event');
  }

  const existingReq = await JoinRequest.findOne({ teamId, fromUser: userId, status: 'PENDING' });
  if (existingReq) return existingReq.toObject();

  const request = await JoinRequest.create({
    eventId: team.eventId,
    teamId,
    fromUser: userId,
    role,
    message,
    status: 'PENDING',
  });

  await Notification.create({
    userId: team.captainId,
    type: 'JOIN_REQUEST',
    title: 'New Join Request',
    body: `A builder requested to join ${team.name}`,
    data: { requestId: String(request._id), teamId: String(team._id), eventId: String(team.eventId) },
  }).catch(() => {});

  return request.toObject();
}

export async function respondToJoinRequest(captainId, requestId, action) {
  if (!isValidObjectIdString(String(requestId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request ID');
  }

  const joinReq = await JoinRequest.findById(requestId);
  if (!joinReq) throw new AppError(404, 'REQUEST_NOT_FOUND', 'Join request not found');

  const team = await Team.findById(joinReq.teamId);
  if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  if (String(team.captainId) !== String(captainId)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the team captain can respond to join requests');
  }
  if (joinReq.status !== 'PENDING') {
    throw new AppError(409, 'REQUEST_ALREADY_HANDLED', `Join request is already ${joinReq.status}`);
  }

  if (action === 'DECLINE') {
    joinReq.status = 'DECLINED';
    await joinReq.save();
    return { request: joinReq.toObject(), team: null };
  }

  await ensureEventReadyForTeamMutation(joinReq.eventId, joinReq.fromUser);

  const updatedTeam = await addMemberAtomically({
    teamId: joinReq.teamId,
    eventId: joinReq.eventId,
    userId: joinReq.fromUser,
    roleToPull: joinReq.role,
  });

  joinReq.status = 'ACCEPTED';
  await joinReq.save();

  await triggerMatchingInvalidation('invalidateOnTeamChange', String(joinReq.eventId));
  await triggerRealtimeEvent(
    'team:updated',
    updatedTeam.members.map(String),
    { teamId: String(updatedTeam._id), eventId: String(updatedTeam.eventId), status: updatedTeam.status }
  );

  return { request: joinReq.toObject(), team: updatedTeam.toObject() };
}

export async function leaveTeam(userId, teamId) {
  if (!isValidObjectIdString(String(teamId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid team ID');
  }

  const team = await Team.findById(teamId);
  if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  if (team.status === 'LOCKED') {
    throw new AppError(409, 'TEAM_LOCKED', 'Cannot leave a locked team');
  }

  await ensureEventReadyForTeamMutation(team.eventId);

  const isMember = team.members.some((m) => String(m) === String(userId));
  if (!isMember) {
    throw new AppError(403, 'NOT_TEAM_MEMBER', 'You are not a member of this team');
  }

  if (String(team.captainId) === String(userId)) {
    if (team.members.length > 1) {
      throw new AppError(
        400,
        'CAPTAIN_TRANSFER_REQUIRED',
        'Transfer captaincy to another member before leaving the team'
      );
    }
    await TeamMembership.deleteOne({ eventId: team.eventId, userId });
    await Team.deleteOne({ _id: team._id });
    await triggerMatchingInvalidation('invalidateOnTeamChange', String(team.eventId));
    return { disbanded: true, teamId: String(team._id) };
  }

  await TeamMembership.deleteOne({ eventId: team.eventId, userId });
  const updated = await Team.findByIdAndUpdate(
    team._id,
    { $pull: { members: userId }, $set: { status: 'OPEN' } },
    { new: true }
  );

  await triggerMatchingInvalidation('invalidateOnTeamChange', String(team.eventId));
  await triggerRealtimeEvent(
    'team:updated',
    updated.members.map(String),
    { teamId: String(updated._id), eventId: String(updated.eventId), status: updated.status }
  );

  return { left: true, team: updated.toObject() };
}

export async function transferCaptain(currentCaptainId, teamId, newCaptainId) {
  if (!isValidObjectIdString(String(teamId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid team ID');
  }

  const team = await Team.findById(teamId);
  if (!team) throw new AppError(404, 'TEAM_NOT_FOUND', 'Team not found');
  if (String(team.captainId) !== String(currentCaptainId)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the current captain can transfer captaincy');
  }

  const isTargetMember = team.members.some((m) => String(m) === String(newCaptainId));
  if (!isTargetMember) {
    throw new AppError(400, 'NOT_TEAM_MEMBER', 'New captain must be an existing team member');
  }

  team.captainId = newCaptainId;
  await team.save();

  await TeamMembership.updateOne(
    { eventId: team.eventId, userId: currentCaptainId },
    { $set: { role: 'MEMBER' } }
  );
  await TeamMembership.updateOne(
    { eventId: team.eventId, userId: newCaptainId },
    { $set: { role: 'CAPTAIN' } }
  );

  return team.toObject();
}

export async function listMyInvites(userId) {
  return Invite.find({ toUser: userId })
    .populate('teamId', 'name openRoles maxSize status members')
    .populate('fromUser', 'name username photoUrl')
    .sort({ createdAt: -1 })
    .lean();
}
