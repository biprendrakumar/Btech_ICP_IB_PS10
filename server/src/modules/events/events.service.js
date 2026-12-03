import Event from '../../models/Event.js';
import EventParticipant from '../../models/EventParticipant.js';
import TeamMembership from '../../models/TeamMembership.js';
import AppError from '../../utils/appError.js';
import { isValidObjectIdString } from '../../utils/sanitize.js';
import { triggerMatchingInvalidation } from '../../utils/hooks.js';

export async function listEvents(userId = null) {
  const events = await Event.find()
    .populate('organiserId', 'name username photoUrl')
    .sort({ startAt: 1 })
    .lean();

  let userTeamMap = new Map();
  if (userId) {
    const memberships = await TeamMembership.find({ userId })
      .populate('teamId', 'name status maxSize openRoles')
      .lean();
    for (const m of memberships) {
      userTeamMap.set(String(m.eventId), m.teamId);
    }
  }

  return events.map((ev) => ({
    ...ev,
    participantCount: Array.isArray(ev.participants) ? ev.participants.length : 0,
    isJoined: userId
      ? (ev.participants || []).some((pid) => String(pid) === String(userId))
      : false,
    myTeam: userId ? userTeamMap.get(String(ev._id)) || null : null,
  }));
}

export async function getEventById(eventId, userId = null) {
  if (!isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }

  const event = await Event.findById(eventId)
    .populate('organiserId', 'name username photoUrl')
    .lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }

  const myMembership = userId
    ? await TeamMembership.findOne({ eventId, userId })
        .populate('teamId', 'name status maxSize openRoles')
        .lean()
    : null;

  return {
    ...event,
    participantCount: Array.isArray(event.participants) ? event.participants.length : 0,
    isJoined: userId
      ? (event.participants || []).some((pid) => String(pid) === String(userId))
      : false,
    myTeam: myMembership?.teamId || null,
  };
}

export async function createEvent(organiserId, data) {
  const event = await Event.create({
    ...data,
    organiserId,
    participants: [],
  });
  return event.toObject();
}

export async function joinEvent(eventId, userId) {
  if (!isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }

  const event = await Event.findById(eventId);
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }

  if (new Date() > new Date(event.endAt)) {
    throw new AppError(400, 'EVENT_ENDED', 'Cannot join an event that has already ended');
  }

  await Event.updateOne({ _id: eventId }, { $addToSet: { participants: userId } });
  await EventParticipant.updateOne(
    { eventId, userId },
    { $set: { status: 'ACTIVE', joinedAt: new Date() } },
    { upsert: true }
  );

  await triggerMatchingInvalidation('invalidateOnEventParticipationChange', String(userId), String(eventId));

  const updated = await Event.findById(eventId).lean();
  return {
    event: updated,
    joined: true,
    participantCount: updated.participants.length,
  };
}

export async function leaveEvent(eventId, userId) {
  if (!isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }

  const event = await Event.findById(eventId);
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }

  const activeMembership = await TeamMembership.findOne({ eventId, userId });
  if (activeMembership) {
    throw new AppError(
      409,
      'TEAM_MEMBERSHIP_ACTIVE',
      'Leave your current team in this event before leaving the event'
    );
  }

  await Event.updateOne({ _id: eventId }, { $pull: { participants: userId } });
  await EventParticipant.updateOne({ eventId, userId }, { $set: { status: 'LEFT' } });

  await triggerMatchingInvalidation('invalidateOnEventParticipationChange', String(userId), String(eventId));

  return { eventId: String(eventId), left: true };
}
