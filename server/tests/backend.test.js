import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { calculateProfileCompleteness } from '../src/utils/completeness.js';
import { formatUserProfile, stripMongoOperators } from '../src/utils/sanitize.js';
import { signAccessToken, verifyAccessToken } from '../src/utils/jwt.js';

import User from '../src/models/User.js';
import Event from '../src/models/Event.js';
import EventParticipant from '../src/models/EventParticipant.js';
import Swipe from '../src/models/Swipe.js';
import Match from '../src/models/Match.js';
import Block from '../src/models/Block.js';
import Team from '../src/models/Team.js';
import TeamMembership from '../src/models/TeamMembership.js';
import Invite from '../src/models/Invite.js';
import JoinRequest from '../src/models/JoinRequest.js';
import Notification from '../src/models/Notification.js';
import Report from '../src/models/Report.js';
import Skill from '../src/models/Skill.js';

import * as swipesService from '../src/modules/swipes/swipes.service.js';
import * as teamsService from '../src/modules/teams/teams.service.js';
import * as profileService from '../src/modules/profile/profile.service.js';
import * as organiserService from '../src/modules/organiser/organiser.service.js';
import * as safetyService from '../src/modules/safety/safety.service.js';
import * as eventsService from '../src/modules/events/events.service.js';
import { updateProfileSchema } from '../src/modules/profile/profile.schema.js';
import { createEventSchema } from '../src/modules/events/events.schema.js';

const ID_A = '507f1f77bcf86cd799439011';
const ID_B = '507f1f77bcf86cd799439012';
const EVENT_ID = '507f1f77bcf86cd799439021';
const TEAM_ID = '507f1f77bcf86cd799439031';
const INVITE_ID = '507f1f77bcf86cd799439041';

describe('HTTP Contract, Security & Auth Guards (Supertest)', () => {
  it('returns 200 on /api/v1/health with standard envelope', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('returns 404 JSON envelope on unknown routes without leaking stack traces', async () => {
    const res = await request(app).get('/api/v1/nonexistent-endpoint');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.stack).toBeUndefined();
  });

  it('rejects unauthenticated access to protected routes with 401', async () => {
    const endpoints = [
      ['get', '/api/v1/profile/me'],
      ['get', '/api/v1/events'],
      ['post', `/api/v1/events/${EVENT_ID}/swipes`],
      ['post', '/api/v1/teams'],
      ['post', '/api/v1/blocks'],
      ['get', `/api/v1/org/events/${EVENT_ID}/stats`],
    ];

    for (const [method, url] of endpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('validates auth registration input via Zod before touching DB', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: '123' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Utilities: JWT, Sanitization & Completeness', () => {
  it('signs and verifies access tokens consistently', () => {
    const token = signAccessToken({ _id: ID_A, role: 'BUILDER', tokenVersion: 2 });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe(ID_A);
    expect(decoded.role).toBe('BUILDER');
    expect(decoded.tv).toBe(2);
    expect(typeof decoded.jti).toBe('string');
  });

  it('strips MongoDB $ operators and dotted keys to prevent NoSQL injection', () => {
    const dirty = {
      email: 'user@test.com',
      $where: 'malicious()',
      nested: { $gt: '', 'a.b': 1, safe: 'ok' },
    };
    const clean = stripMongoOperators(dirty);
    expect(clean).toEqual({
      email: 'user@test.com',
      nested: { safe: 'ok' },
    });
  });

  it('hides private contact links and email unless authorized', () => {
    const rawUser = {
      _id: ID_A,
      name: 'Aman',
      email: 'aman@secret.com',
      passwordHash: '$2b$10$hash',
      role: 'BUILDER',
      links: { github: 'https://github.com/aman', linkedin: 'li', portfolio: 'pf' },
    };

    const publicView = formatUserProfile(rawUser, { includePrivate: false, includeSelfEmail: false });
    expect(publicView.passwordHash).toBeUndefined();
    expect(publicView.email).toBeUndefined();
    expect(publicView.links).toBeUndefined();

    const matchedView = formatUserProfile(rawUser, { includePrivate: true, includeSelfEmail: false });
    expect(matchedView.email).toBeUndefined();
    expect(matchedView.links.github).toBe('https://github.com/aman');
  });

  it('calculates profile completeness deterministically (0..100)', () => {
    const empty = calculateProfileCompleteness({});
    expect(empty).toBe(0);

    const full = calculateProfileCompleteness({
      name: 'Aman Kumar',
      headline: 'Full-stack engineer',
      skills: [{ skillId: ID_A, level: 4 }],
      roles: ['BACKEND'],
      lookingForRoles: ['FRONTEND'],
      interests: ['AI'],
      availability: { slots: ['evenings'] },
      experienceLevel: 3,
      college: 'IIT Delhi',
      links: { github: 'https://github.com/aman' },
    });
    expect(full).toBe(100);
  });
});

describe('Critical Business Logic: Swipes, Mutual Matching & Concurrency', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('handles concurrent mutual LIKE duplicate-key (E11000) by returning existing Match without creating a second match', async () => {
    const existingMatch = {
      _id: '507f1f77bcf86cd799439099',
      eventId: EVENT_ID,
      users: [ID_A, ID_B],
      pairKey: `${ID_A}:${ID_B}`,
    };

    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({ _id: EVENT_ID, participants: [ID_A, ID_B] }),
    });
    vi.spyOn(User, 'findById').mockReturnValue({
      lean: async () => ({ _id: ID_B, name: 'Sara', isBanned: false }),
    });
    vi.spyOn(Block, 'exists').mockResolvedValue(null);
    vi.spyOn(Swipe, 'findOne')
      .mockResolvedValueOnce(null) // no existing forward swipe
      .mockReturnValueOnce({ lean: async () => ({ _id: 'rev1', action: 'LIKE' }) }); // reverse LIKE exists
    vi.spyOn(Swipe, 'countDocuments').mockResolvedValue(5);
    vi.spyOn(Swipe, 'create').mockResolvedValue({ _id: 'sw1', action: 'LIKE' });

    // Simulate E11000 duplicate-key race on Match creation, then fallback findOne
    const dupErr = new Error('E11000 duplicate key');
    dupErr.code = 11000;
    vi.spyOn(Match, 'findOneAndUpdate').mockRejectedValue(dupErr);
    vi.spyOn(Match, 'findOne').mockResolvedValue(existingMatch);

    const result = await swipesService.recordSwipe(ID_A, EVENT_ID, {
      targetType: 'USER',
      targetId: ID_B,
      action: 'LIKE',
    });

    expect(result.matched).toBe(true);
    expect(result.isNewMatch).toBe(false);
    expect(result.match._id).toBe(existingMatch._id);
  });

  it('enforces daily swipe limit of 100', async () => {
    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({ _id: EVENT_ID, participants: [ID_A, ID_B] }),
    });
    vi.spyOn(User, 'findById').mockReturnValue({
      lean: async () => ({ _id: ID_B, isBanned: false }),
    });
    vi.spyOn(Block, 'exists').mockResolvedValue(null);
    vi.spyOn(Swipe, 'findOne').mockResolvedValue(null);
    vi.spyOn(Swipe, 'countDocuments').mockResolvedValue(100);

    await expect(
      swipesService.recordSwipe(ID_A, EVENT_ID, {
        targetType: 'USER',
        targetId: ID_B,
        action: 'PASS',
      })
    ).rejects.toMatchObject({ status: 429, code: 'DAILY_SWIPE_LIMIT' });
  });

  it('enforces one PASS undo per day', async () => {
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);

    await expect(swipesService.undoLastPass(ID_A, EVENT_ID)).rejects.toMatchObject({
      status: 429,
      code: 'UNDO_LIMIT_REACHED',
    });
  });
});

describe('Critical Business Logic: Teams Atomic Capacity & 409 TEAM_FULL', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 409 TEAM_FULL when accepting a stale invite after team reaches maxSize', async () => {
    const inviteDoc = {
      _id: INVITE_ID,
      eventId: EVENT_ID,
      teamId: TEAM_ID,
      toUser: ID_B,
      role: 'BACKEND',
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600 * 1000),
      save: vi.fn(),
    };

    vi.spyOn(Invite, 'findById').mockResolvedValue(inviteDoc);
    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({
        _id: EVENT_ID,
        teamDeadline: new Date(Date.now() + 86400 * 1000),
        participants: [ID_A, ID_B],
      }),
    });

    // Atomic conditional update fails because team is already at capacity
    vi.spyOn(Team, 'findOneAndUpdate').mockResolvedValue(null);
    vi.spyOn(Team, 'findById').mockReturnValue({
      lean: async () => ({
        _id: TEAM_ID,
        status: 'FULL',
        maxSize: 2,
        members: [ID_A, '507f1f77bcf86cd799439098'],
      }),
    });

    await expect(
      teamsService.respondToInvite(ID_B, INVITE_ID, 'ACCEPT')
    ).rejects.toMatchObject({ status: 409, code: 'TEAM_FULL' });
  });

  it('rejects expired invites (> 48 hours) with INVITE_EXPIRED', async () => {
    const inviteDoc = {
      _id: INVITE_ID,
      eventId: EVENT_ID,
      teamId: TEAM_ID,
      toUser: ID_B,
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 1000),
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(Invite, 'findById').mockResolvedValue(inviteDoc);

    await expect(
      teamsService.respondToInvite(ID_B, INVITE_ID, 'ACCEPT')
    ).rejects.toMatchObject({ status: 410, code: 'INVITE_EXPIRED' });
    expect(inviteDoc.status).toBe('EXPIRED');
  });
});

describe('Privacy & Organiser Authorization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('hides contact links before a match and reveals them after a match', async () => {
    const targetUser = {
      _id: ID_B,
      name: 'Sara',
      email: 'sara@private.com',
      role: 'BUILDER',
      isBanned: false,
      links: { github: 'https://github.com/sara', linkedin: 'https://linkedin.com/in/sara', portfolio: '' },
    };

    vi.spyOn(Block, 'exists').mockResolvedValue(null);
    const findOneSpy = vi.spyOn(User, 'findOne').mockReturnValue({
      populate: async () => targetUser,
    });

    // Not matched yet (by ID)
    vi.spyOn(Match, 'exists').mockResolvedValueOnce(null);
    const beforeMatch = await profileService.getPublicOrMatchedProfile(ID_A, ID_B);
    expect(beforeMatch.links).toBeUndefined();
    expect(beforeMatch.email).toBeUndefined();
    expect(beforeMatch.isMatched).toBe(false);

    // Matched (by username)
    vi.spyOn(Match, 'exists').mockResolvedValueOnce({ _id: 'm1' });
    const afterMatch = await profileService.getPublicOrMatchedProfile(ID_A, 'sara_dev');
    expect(findOneSpy).toHaveBeenLastCalledWith({ username: 'sara_dev' });
    expect(afterMatch.links.github).toBe('https://github.com/sara');
    expect(afterMatch.email).toBeUndefined();
    expect(afterMatch.isMatched).toBe(true);
  });

  it('prevents non-owner organisers from exporting another organiser event CSV', async () => {
    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({ _id: EVENT_ID, organiserId: ID_A, participants: [] }),
    });

    await expect(
      organiserService.exportEventCsv(EVENT_ID, { _id: ID_B, role: 'ORGANISER' })
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('rejects leaving a LOCKED team, swiping on a FULL team, invalid undo eventId, javascript: URLs, and invalid event deadlines', async () => {
    vi.spyOn(Team, 'findById').mockResolvedValue({
      _id: TEAM_ID,
      eventId: EVENT_ID,
      status: 'LOCKED',
      members: [ID_A, ID_B],
    });
    await expect(teamsService.leaveTeam(ID_B, TEAM_ID)).rejects.toMatchObject({
      status: 409,
      code: 'TEAM_LOCKED',
    });

    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({ _id: EVENT_ID, participants: [ID_A] }),
    });
    vi.spyOn(Team, 'findOne').mockReturnValue({
      lean: async () => ({ _id: TEAM_ID, eventId: EVENT_ID, status: 'FULL', members: [ID_B] }),
    });
    await expect(
      swipesService.recordSwipe(ID_A, EVENT_ID, { targetType: 'TEAM', targetId: TEAM_ID, action: 'LIKE' })
    ).rejects.toMatchObject({ status: 409, code: 'TEAM_NOT_OPEN' });

    const undoSpy = vi.spyOn(User, 'findOneAndUpdate');
    await expect(swipesService.undoLastPass(ID_A, 'bad-id')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(undoSpy).not.toHaveBeenCalled();

    expect(() =>
      updateProfileSchema.parse({ links: { github: 'javascript:alert(1)' } })
    ).toThrow();

    expect(() =>
      createEventSchema.parse({
        name: 'Hack 2026',
        startAt: '2026-12-10T10:00:00Z',
        endAt: '2026-12-12T10:00:00Z',
        teamDeadline: '2026-12-15T10:00:00Z',
      })
    ).toThrow();

    await expect(safetyService.listReportsAdmin('BOGUS')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('returns pendingInvites & joinRequests in getTeamById, maps RESOLVED report status, toggles skill active flag, and computes organiser roleSupplyDemand', async () => {
    vi.spyOn(Team, 'findById').mockReturnValue({
      populate: () => ({
        populate: () => ({
          lean: async () => ({ _id: TEAM_ID, eventId: EVENT_ID, name: 'Alpha', captainId: ID_A, members: [] }),
        }),
      }),
    });
    vi.spyOn(Invite, 'find').mockReturnValue({
      populate: () => ({
        sort: () => ({
          lean: async () => [{ _id: INVITE_ID, toUser: { _id: ID_B, name: 'Sara' }, status: 'PENDING' }],
        }),
      }),
    });
    vi.spyOn(JoinRequest, 'find').mockReturnValue({
      populate: () => ({
        sort: () => ({
          lean: async () => [{ _id: '507f1f77bcf86cd799439051', fromUser: { _id: ID_B, name: 'Sara' }, status: 'PENDING' }],
        }),
      }),
    });

    const teamDetail = await teamsService.getTeamById(TEAM_ID);
    expect(teamDetail.pendingInvites).toHaveLength(1);
    expect(teamDetail.pendingInvites[0].user.name).toBe('Sara');
    expect(teamDetail.joinRequests).toHaveLength(1);
    expect(teamDetail.joinRequests[0].user.name).toBe('Sara');

    const reportUpdateSpy = vi.spyOn(Report, 'findByIdAndUpdate').mockReturnValue({
      populate: () => ({
        populate: () => ({
          lean: async () => ({ _id: INVITE_ID, status: 'ACTIONED', reportedUserId: { _id: ID_B, name: 'Sara' } }),
        }),
      }),
    });
    const resolved = await safetyService.updateReportStatusAdmin(INVITE_ID, 'RESOLVED');
    expect(reportUpdateSpy).toHaveBeenCalledWith(INVITE_ID, { $set: { status: 'ACTIONED' } }, { new: true });
    expect(resolved.targetUserId._id).toBe(ID_B);

    const skillSpy = vi.spyOn(Skill, 'findByIdAndUpdate').mockReturnValue({
      lean: async () => ({ _id: ID_A, name: 'React', active: false }),
    });
    const updatedSkill = await safetyService.updateSkillAdmin(ID_A, { active: false });
    expect(skillSpy).toHaveBeenCalledWith(ID_A, { $set: { active: false } }, { new: true });
    expect(updatedSkill.active).toBe(false);

    vi.spyOn(Event, 'findById').mockReturnValue({
      lean: async () => ({ _id: EVENT_ID, name: 'Hack', organiserId: ID_A, participants: [ID_A, ID_B] }),
    });
    vi.spyOn(User, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [
          { _id: ID_A, name: 'Aman', roles: ['FRONTEND'], lookingForRoles: ['BACKEND'] },
          { _id: ID_B, name: 'Sara', roles: ['BACKEND'], lookingForRoles: ['FRONTEND'] },
        ],
      }),
    });
    vi.spyOn(Team, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{ _id: TEAM_ID, name: 'Alpha', status: 'OPEN', members: [ID_A], maxSize: 4, openRoles: ['DESIGN'] }],
      }),
    });
    vi.spyOn(Match, 'countDocuments').mockResolvedValue(1);
    vi.spyOn(Swipe, 'countDocuments').mockResolvedValue(2);
    vi.spyOn(TeamMembership, 'find').mockReturnValue({
      select: () => ({ lean: async () => [{ userId: ID_A }] }),
    });

    const stats = await organiserService.getEventStats(EVENT_ID, { _id: ID_A, role: 'ORGANISER' });
    expect(stats.teamsList).toHaveLength(1);
    expect(stats.soloBuildersList).toHaveLength(1);
    expect(stats.soloBuildersList[0].name).toBe('Sara');
    expect(stats.roleSupplyDemand).toEqual([
      { role: 'BACKEND', supply: 1, demand: 1 },
      { role: 'DESIGN', supply: 0, demand: 1 },
      { role: 'FRONTEND', supply: 1, demand: 1 },
    ]);
  });

  it('supports search filtering and pagination in eventsService.listEvents', async () => {
    const mockQuery = {
      populate() {
        return mockQuery;
      },
      sort() {
        return mockQuery;
      },
      skip: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          lean: async () => [
            { _id: EVENT_ID, name: 'AI Winter Hack', themes: ['AI'], participants: [ID_A] },
          ],
        }),
      }),
    };
    const findSpy = vi.spyOn(Event, 'find').mockReturnValue(mockQuery);
    vi.spyOn(Event, 'countDocuments').mockResolvedValue(12);
    vi.spyOn(TeamMembership, 'find').mockReturnValue({
      populate: () => ({ lean: async () => [] }),
    });

    const result = await eventsService.listEvents(ID_A, { search: 'AI', page: 2, limit: 5 });
    expect(findSpy).toHaveBeenCalledTimes(1);
    const filterArg = findSpy.mock.calls[0][0];
    expect(Array.isArray(filterArg.$or)).toBe(true);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].isJoined).toBe(true);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
    });
  });
});
