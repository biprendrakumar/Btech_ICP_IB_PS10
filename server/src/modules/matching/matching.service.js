'use strict';

const {
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
  normalizeStringSet,
} = require('./matching.scoring');
const {
  matchingCache,
  canonicalizeFilters,
  buildDeckCacheKey,
} = require('./matching.cache');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function getDefaultModels() {
  return require('../../models');
}

/**
 * Strips private contact links and auth metadata before returning user objects in a deck.
 * Contact links are never exposed prior to a mutual match.
 * @param {object} user
 * @returns {object}
 */
function sanitizeUserForDeck(user) {
  return {
    _id: user._id,
    name: user.name,
    bio: user.bio || '',
    skills: Array.isArray(user.skills) ? user.skills : [],
    interests: Array.isArray(user.interests) ? user.interests : [],
    experienceYears: user.experienceYears ?? null,
    experienceLevel: user.experienceLevel || null,
    lookingForRoles: Array.isArray(user.lookingForRoles) ? user.lookingForRoles : [],
    availability: Array.isArray(user.availability) ? user.availability : [],
    lastActiveAt: user.lastActiveAt || null,
  };
}

/**
 * Strips private member fields from team member summaries inside a team deck item.
 * @param {object} team
 * @param {object[]} members
 * @returns {object}
 */
function sanitizeTeamForDeck(team, members = []) {
  return {
    _id: team._id,
    eventId: team.eventId,
    name: team.name,
    description: team.description || '',
    leaderId: team.leaderId,
    maxSize: team.maxSize,
    memberCount: team.memberCount,
    openRoles: Array.isArray(team.openRoles) ? team.openRoles : [],
    requiredSkills: Array.isArray(team.requiredSkills) ? team.requiredSkills : [],
    isOpen: Boolean(team.isOpen),
    lastActiveAt: team.lastActiveAt || team.updatedAt || null,
    members: members.map((m) => ({
      _id: m._id,
      name: m.name,
      skills: Array.isArray(m.skills) ? m.skills : [],
      lookingForRoles: Array.isArray(m.lookingForRoles) ? m.lookingForRoles : [],
      role: m.teamRole || null,
    })),
  };
}

/**
 * Determines whether an existing Swipe record still blocks a candidate from appearing.
 * PASS records become eligible again after 7 days without duplicating the Swipe document.
 * @param {object|null|undefined} swipe
 * @param {Date} now
 * @returns {boolean}
 */
function isSwipeStillBlocking(swipe, now = new Date()) {
  if (!swipe || swipe.action === 'UNDONE') return false;
  if (swipe.action === 'LIKE') return true;
  if (swipe.action === 'PASS') {
    if (swipe.cooldownUntil) {
      return new Date(swipe.cooldownUntil).getTime() > now.getTime();
    }
    if (swipe.swipedAt) {
      return new Date(swipe.swipedAt).getTime() + SEVEN_DAYS_MS > now.getTime();
    }
    return true;
  }
  return false;
}

/**
 * Deterministic comparator: rankingScore DESC, compatibilityScore DESC, _id ASC.
 */
function compareDeckEntries(a, b) {
  if (b.rankingScore !== a.rankingScore) {
    return b.rankingScore - a.rankingScore;
  }
  if (b.compatibilityScore !== a.compatibilityScore) {
    return b.compatibilityScore - a.compatibilityScore;
  }
  return String(a.target._id).localeCompare(String(b.target._id));
}

function matchesRoleFilter(candidateRoles, roleFilter) {
  if (!roleFilter) return true;
  const roles = normalizeStringSet(candidateRoles);
  return roles.has(roleFilter);
}

function matchesSkillsFilter(candidateSkills, skillFilters) {
  if (!skillFilters || skillFilters.length === 0) return true;
  const skills = normalizeStringSet(candidateSkills);
  return skillFilters.every((reqSkill) => skills.has(reqSkill));
}

async function runQuery(queryOrResult) {
  if (queryOrResult && typeof queryOrResult.lean === 'function') {
    return queryOrResult.lean();
  }
  return queryOrResult;
}

/**
 * Generates the personalized, deterministically paginated recommendation deck
 * for either individual teammates (`type=user`) or open teams (`type=team`).
 *
 * @param {{
 *   userId: string,
 *   eventId: string,
 *   filters?: object,
 *   models?: object,
 *   cache?: object,
 *   now?: Date,
 *   recordImpressions?: boolean
 * }} params
 */
async function getDeck({
  userId,
  eventId,
  filters = {},
  models = getDefaultModels(),
  cache = matchingCache,
  now = new Date(),
  recordImpressions = true,
}) {
  const canonical = canonicalizeFilters(filters);
  if (canonical.type !== 'user' && canonical.type !== 'team') {
    throw createHttpError(400, 'INVALID_DECK_TYPE', 'Deck type must be either "user" or "team"');
  }

  const cacheKey = buildDeckCacheKey({ userId, eventId, filters: canonical });
  const cached = cache ? cache.get(cacheKey, now.getTime()) : null;
  if (cached) {
    return {
      items: cached.items,
      meta: { ...cached.meta, cached: true },
    };
  }

  const {
    User,
    Event,
    EventParticipant,
    Swipe,
    Match,
    Team,
    TeamMembership,
    Block,
  } = models;

  const event = await runQuery(Event.findById(eventId));
  if (!event) {
    throw createHttpError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  if (event.approvalStatus && event.approvalStatus !== 'approved') {
    throw createHttpError(403, 'EVENT_NOT_APPROVED', 'Event is not approved for matching');
  }

  const viewerParticipant = await runQuery(
    EventParticipant.findOne({ eventId, userId })
  );
  if (!viewerParticipant || viewerParticipant.status !== 'approved') {
    throw createHttpError(
      403,
      'PARTICIPATION_REQUIRED',
      'Approved event participation is required to view the matching deck'
    );
  }

  const viewer = await runQuery(User.findById(userId));
  if (!viewer) {
    throw createHttpError(404, 'USER_NOT_FOUND', 'User not found');
  }

  // Gather blocks in both directions, active matches, and prior swipes in this event
  const [blocks, matches, swipes] = await Promise.all([
    runQuery(
      Block.find({
        $or: [{ blockerId: userId }, { blockedId: userId }],
      })
    ),
    runQuery(
      Match.find({
        eventId,
        users: userId,
        status: { $in: ['active', 'blocked'] },
      })
    ),
    runQuery(
      Swipe.find({
        eventId,
        fromUser: userId,
        targetType: canonical.type,
      })
    ),
  ]);

  const blockedUserIds = new Set();
  for (const b of blocks || []) {
    if (String(b.blockerId) === String(userId)) {
      blockedUserIds.add(String(b.blockedId));
    } else {
      blockedUserIds.add(String(b.blockerId));
    }
  }

  const matchedUserIds = new Set();
  for (const m of matches || []) {
    for (const u of m.users || []) {
      if (String(u) !== String(userId)) {
        matchedUserIds.add(String(u));
      }
    }
  }

  const swipeByTarget = new Map();
  for (const s of swipes || []) {
    swipeByTarget.set(String(s.targetId), s);
  }

  let scoredEntries = [];

  if (canonical.type === 'user') {
    const participants = await runQuery(
      EventParticipant.find({ eventId, status: 'approved' })
    );
    const candidateIds = (participants || [])
      .map((p) => String(p.userId))
      .filter((cid) => {
        if (cid === String(userId)) return false;
        if (blockedUserIds.has(cid)) return false;
        if (matchedUserIds.has(cid)) return false;
        if (isSwipeStillBlocking(swipeByTarget.get(cid), now)) return false;
        return true;
      });

    const candidates =
      candidateIds.length > 0
        ? await runQuery(User.find({ _id: { $in: candidateIds } }))
        : [];

    for (const candidate of candidates || []) {
      if (!matchesRoleFilter(candidate.lookingForRoles, canonical.role)) continue;
      if (!matchesSkillsFilter(candidate.skills, canonical.skills)) continue;

      const { compatibilityScore, breakdown } = computeIndividualCompatibility(viewer, candidate);
      if (compatibilityScore < canonical.minCompatibility) continue;

      const cid = String(candidate._id);
      const priorSwipe = swipeByTarget.get(cid);
      const cachedViews = cache ? cache.getViewCount(userId, eventId, 'user', cid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(compatibilityScore, {
        lastActiveAt: candidate.lastActiveAt,
        viewCount,
        now,
      });

      scoredEntries.push({
        targetType: 'user',
        target: sanitizeUserForDeck(candidate),
        compatibilityScore,
        breakdown,
        rankingScore,
        adjustments,
      });
    }
  } else {
    const [teams, memberships] = await Promise.all([
      runQuery(Team.find({ eventId, isOpen: true })),
      runQuery(TeamMembership.find({ eventId })),
    ]);

    const viewerTeamIds = new Set();
    const memberIdsByTeam = new Map();
    const allMemberUserIds = new Set();

    for (const tm of memberships || []) {
      const tid = String(tm.teamId);
      const uid = String(tm.userId);
      if (uid === String(userId)) {
        viewerTeamIds.add(tid);
      }
      if (!memberIdsByTeam.has(tid)) memberIdsByTeam.set(tid, []);
      memberIdsByTeam.get(tid).push({ userId: uid, role: tm.role });
      allMemberUserIds.add(uid);
    }

    const memberUsers =
      allMemberUserIds.size > 0
        ? await runQuery(User.find({ _id: { $in: [...allMemberUserIds] } }))
        : [];
    const userById = new Map((memberUsers || []).map((u) => [String(u._id), u]));

    for (const team of teams || []) {
      const tid = String(team._id);
      if (viewerTeamIds.has(tid)) continue;
      if (typeof team.maxSize === 'number' && typeof team.memberCount === 'number' && team.memberCount >= team.maxSize) {
        continue;
      }
      if (isSwipeStillBlocking(swipeByTarget.get(tid), now)) continue;

      const memberEntries = memberIdsByTeam.get(tid) || [];
      // Exclude teams containing a blocked user
      if (memberEntries.some((m) => blockedUserIds.has(m.userId))) continue;

      const teamMembers = memberEntries
        .map((m) => {
          const userDoc = userById.get(m.userId);
          return userDoc ? { ...userDoc, teamRole: m.role } : null;
        })
        .filter(Boolean);

      if (!matchesRoleFilter(team.openRoles, canonical.role)) continue;

      const combinedTeamSkills = [
        ...(team.requiredSkills || []),
        ...teamMembers.flatMap((m) => m.skills || []),
      ];
      if (!matchesSkillsFilter(combinedTeamSkills, canonical.skills)) continue;

      const { compatibilityScore, breakdown } = computeTeamCompatibility(viewer, team, teamMembers);
      if (compatibilityScore < canonical.minCompatibility) continue;

      const priorSwipe = swipeByTarget.get(tid);
      const cachedViews = cache ? cache.getViewCount(userId, eventId, 'team', tid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(compatibilityScore, {
        lastActiveAt: team.lastActiveAt || team.updatedAt,
        viewCount,
        now,
      });

      scoredEntries.push({
        targetType: 'team',
        target: sanitizeTeamForDeck(team, teamMembers),
        compatibilityScore,
        breakdown,
        rankingScore,
        adjustments,
      });
    }
  }

  scoredEntries.sort(compareDeckEntries);

  const total = scoredEntries.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / canonical.limit);
  const start = (canonical.page - 1) * canonical.limit;
  const items = scoredEntries.slice(start, start + canonical.limit);

  const meta = {
    page: canonical.page,
    limit: canonical.limit,
    total,
    totalPages,
    hasMore: canonical.page < totalPages,
    cached: false,
  };

  if (cache) {
    const candidateIds =
      canonical.type === 'user'
        ? items.map((i) => String(i.target._id))
        : items.flatMap((i) => (i.target.members || []).map((m) => String(m._id)));

    cache.set(
      cacheKey,
      { items, meta, candidateIds },
      { userId, eventId, now: now.getTime() }
    );

    if (recordImpressions && items.length > 0) {
      cache.recordImpressions(
        userId,
        eventId,
        canonical.type,
        items.map((i) => String(i.target._id))
      );
    }
  }

  return { items, meta };
}

module.exports = {
  getDeck,
  sanitizeUserForDeck,
  sanitizeTeamForDeck,
  isSwipeStillBlocking,
  compareDeckEntries,
};
