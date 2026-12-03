import Event from '../../models/Event.js';
import Match from '../../models/Match.js';
import Notification from '../../models/Notification.js';
import Swipe from '../../models/Swipe.js';
import Team from '../../models/Team.js';
import TeamMembership from '../../models/TeamMembership.js';
import User from '../../models/User.js';
import AppError from '../../utils/appError.js';
import { triggerRealtimeEvent } from '../../utils/hooks.js';
import { isValidObjectIdString } from '../../utils/sanitize.js';

async function verifyEventOwnership(eventId, requester) {
  if (!isValidObjectIdString(String(eventId))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid event ID');
  }
  const event = await Event.findById(eventId).lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  if (requester.role !== 'ADMIN' && String(event.organiserId) !== String(requester._id)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this event');
  }
  return event;
}

export async function getEventStats(eventId, requester) {
  const event = await verifyEventOwnership(eventId, requester);
  const participantIds = event.participants || [];

  const [participants, teams, matchCount, swipeCount, membershipCount] = await Promise.all([
    User.find({ _id: { $in: participantIds } }).select('roles experienceLevel college city').lean(),
    Team.find({ eventId }).select('status members maxSize openRoles').lean(),
    Match.countDocuments({ eventId }),
    Swipe.countDocuments({ eventId }),
    TeamMembership.countDocuments({ eventId }),
  ]);

  const roleDistribution = {};
  for (const p of participants) {
    for (const role of p.roles || []) {
      const key = String(role).trim().toUpperCase();
      if (!key) continue;
      roleDistribution[key] = (roleDistribution[key] || 0) + 1;
    }
  }

  const teamStats = { total: teams.length, OPEN: 0, FULL: 0, LOCKED: 0 };
  for (const t of teams) {
    teamStats[t.status] = (teamStats[t.status] || 0) + 1;
  }

  return {
    eventId: String(event._id),
    eventName: event.name,
    participantCount: participants.length,
    teamedParticipants: membershipCount,
    unassignedParticipants: Math.max(0, participants.length - membershipCount),
    matchCount,
    swipeCount,
    teams: teamStats,
    roleDistribution,
  };
}

function csvEscape(val) {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportEventCsv(eventId, requester) {
  const event = await verifyEventOwnership(eventId, requester);
  const [participants, memberships] = await Promise.all([
    User.find({ _id: { $in: event.participants || [] } })
      .select('name email roles college city experienceLevel completeness')
      .lean(),
    TeamMembership.find({ eventId }).populate('teamId', 'name status').lean(),
  ]);

  const teamByUser = new Map();
  for (const m of memberships) {
    teamByUser.set(String(m.userId), {
      teamName: m.teamId?.name || '',
      teamRole: m.role,
      teamStatus: m.teamId?.status || '',
    });
  }

  const header = ['User ID', 'Name', 'Email', 'Roles', 'Experience', 'College', 'City', 'Completeness', 'Team', 'Team Role', 'Team Status'];
  const rows = [header.map(csvEscape).join(',')];

  for (const u of participants) {
    const tInfo = teamByUser.get(String(u._id)) || { teamName: '', teamRole: '', teamStatus: '' };
    rows.push(
      [
        String(u._id),
        u.name,
        u.email,
        (u.roles || []).join('; '),
        u.experienceLevel ?? '',
        u.college ?? '',
        u.city ?? '',
        u.completeness ?? 0,
        tInfo.teamName,
        tInfo.teamRole,
        tInfo.teamStatus,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return rows.join('\n');
}

export async function broadcastAnnouncement(eventId, requester, { title, message, body }) {
  const event = await verifyEventOwnership(eventId, requester);
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  const cleanBody = typeof (message ?? body) === 'string' ? (message ?? body).trim() : '';

  if (!cleanTitle || !cleanBody) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Announcement title and message are required');
  }

  const recipientIds = (event.participants || []).map((id) => String(id));
  if (recipientIds.length > 0) {
    await Notification.insertMany(
      recipientIds.map((uid) => ({
        userId: uid,
        type: 'SYSTEM',
        title: cleanTitle,
        body: cleanBody,
        data: { eventId: String(event._id), eventName: event.name },
      }))
    );

    await triggerRealtimeEvent('notify', recipientIds, {
      type: 'info',
      title: cleanTitle,
      message: `${event.name}: ${cleanTitle} — ${cleanBody}`,
      eventId: String(event._id),
    });
  }

  return {
    sentCount: recipientIds.length,
    eventId: String(event._id),
    title: cleanTitle,
  };
}
