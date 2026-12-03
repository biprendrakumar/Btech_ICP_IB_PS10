'use strict';

const {
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
  normalizeStringSet,
  normalizeSkillMap,
  normalizeAvailability,
} = require('./matching.scoring');
const {
  matchingCache,
  canonicalizeFilters,
  buildDeckCacheKey,
  encodeCursorOffset,
} = require('./matching.cache');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CANDIDATES_TO_SCORE = 500;
const MAX_DECK_SIZE = 50;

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
 * Strips private contact links, email, and auth fields before returning users in a deck.
 * Contact links are never exposed prior to a mutual match.
 */
function sanitizeUserForDeck(user) {
  return {
    _id: user._id,
    name: user.name,
    username: user.username || null,
    photoUrl: user.photoUrl || null,
    headline: user.headline || user.bio || '',
    bio: user.bio || '',
    roles: Array.isArray(user.roles) ? user.roles : [],
    lookingForRoles: Array.isArray(user.lookingForRoles)
      ? user.lookingForRoles
      : Array.isArray(user.needs)
        ? user.needs
        : [],
    skills: Array.isArray(user.skills) ? user.skills : [],
    interests: Array.isArray(user.interests) ? user.interests : [],
    experienceLevel: user.experienceLevel ?? user.experienceYears ?? null,
    college: user.college || null,
    city: user.city || null,
    availability: Array.isArray(user.availability) ? user.availability : [],
    lastActiveAt: user.lastActiveAt || null,
  };
}

/**
 * Strips private member fields from team member summaries inside a team deck item.
 */
function sanitizeTeamForDeck(team, members = []) {
  return {
    _id: team._id,
    eventId: team.eventId,
    name: team.name,
    description: team.description || '',
    leaderId: team.leaderId || team.captainId || null,
    maxSize: team.maxSize,
    memberCount: team.memberCount ?? members.length,
    openRoles: Array.isArray(team.openRoles) ? team.openRoles : [],
    requiredSkills: Array.isArray(team.requiredSkills) ? team.requiredSkills : [],
    status: team.status || (team.isOpen === false ? 'FULL' : 'OPEN'),
    isOpen: team.isOpen !== false && (!team.status || team.status === 'OPEN'),
    lastActiveAt: team.lastActiveAt || team.updatedAt || null,
    members: members.map((m) => ({
      _id: m._id,
      name: m.name,
      photoUrl: m.photoUrl || null,
      roles: Array.isArray(m.roles) ? m.roles : [],
      skills: Array.isArray(m.skills) ? m.skills : [],
      role: m.teamRole || null,
    })),
  };
}

/**
 * Determines whether an existing Swipe record still blocks a candidate.
 * PASS records become eligible again after 7 days without duplicating the Swipe document.
 */
function isSwipeStillBlocking(swipe, now = new Date()) {
  if (!swipe || swipe.action === 'UNDONE') return false;
  if (swipe.action === 'LIKE' || swipe.action === 'SUPER') return true;
  if (swipe.action === 'PASS') {
    if (swipe.cooldownUntil) {
      return new Date(swipe.cooldownUntil).getTime() > now.getTime();
    }
    const ts = swipe.swipedAt || swipe.createdAt;
    if (ts) {
      return new Date(ts).getTime() + SEVEN_DAYS_MS > now.getTime();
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
  return String(a.id).localeCompare(String(b.id));
}

function matchesRoleFilter(candidateRoles, roleFilter) {
  if (!roleFilter) return true;
  return normalizeStringSet(candidateRoles).has(roleFilter);
}

function matchesSkillsFilter(candidateSkills, skillFilters, minSkillLevel = 0) {
  const skillMap = normalizeSkillMap(candidateSkills);
  if (minSkillLevel > 0) {
    let meetsLevel = false;
    for (const lvl of skillMap.values()) {
      if (lvl >= minSkillLevel) {
        meetsLevel = true;
        break;
      }
    }
    if (!meetsLevel) return false;
  }
  if (!skillFilters || skillFilters.length === 0) return true;
  return skillFilters.every((reqSkill) => skillMap.has(reqSkill));
}

function matchesAvailabilityFilter(candidateAvailability, requiredAvailability) {
  if (!requiredAvailability || requiredAvailability.length === 0) return true;
  const candSlots = normalizeAvailability(candidateAvailability);
  return requiredAvailability.some((slot) => candSlots.has(slot));
}

function matchesRemoteFilter(viewer, candidate, remoteFilter) {
  if (!remoteFilter) return true;
  if (remoteFilter === 'in-person' || remoteFilter === 'local') {
    const sameCollege =
      viewer.college &&
      candidate.college &&
      viewer.college.trim().toLowerCase() === candidate.college.trim().toLowerCase();
    const sameCity =
      viewer.city &&
      candidate.city &&
      viewer.city.trim().toLowerCase() === candidate.city.trim().toLowerCase();
    return Boolean(sameCollege || sameCity);
  }
  return true;
}

async function runQuery(queryOrResult) {
  if (queryOrResult && typeof queryOrResult.lean === 'function') {
    return queryOrResult.lean();
  }
  return queryOrResult;
}

/**
 * Generates the personalized, deterministically paginated recommendation deck
 * for builders (`type=user`), teams (`type=team`), or combined (`type=all`).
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
  if (!['all', 'user', 'team'].includes(canonical.type)) {
    throw createHttpError(400, 'INVALID_DECK_TYPE', 'Deck type must be "all", "user", or "team"');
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

  const deadlinePassed =
    Boolean(event.teamDeadline) && new Date(event.teamDeadline).getTime() < now.getTime();
  if (deadlinePassed) {
    return {
      items: [],
      meta: {
        page: canonical.page,
        limit: canonical.limit,
        total: 0,
        totalPages: 0,
        hasMore: false,
        nextCursor: null,
        deadlinePassed: true,
        cached: false,
      },
    };
  }

  const viewerParticipant = await runQuery(EventParticipant.findOne({ eventId, userId }));
  if (!viewerParticipant || viewerParticipant.status !== 'approved') {
    throw createHttpError(
      403,
      'PARTICIPATION_REQUIRED',
      'Approved event participation is required to view the matching deck'
    );
  }

  const viewerDoc = await runQuery(User.findById(userId));
  if (!viewerDoc) {
    throw createHttpError(404, 'USER_NOT_FOUND', 'User not found');
  }
  if (viewerDoc.isBanned) {
    throw createHttpError(403, 'USER_BANNED', 'Banned users cannot access matching decks');
  }

  // Merge per-event participant needs/availability overrides if present
  const viewer = {
    ...viewerDoc,
    lookingForRoles:
      viewerParticipant.preferredRoles?.length > 0
        ? viewerParticipant.preferredRoles
        : viewerDoc.lookingForRoles || viewerDoc.needs || [],
    availability:
      viewerParticipant.availabilityOverride?.length > 0
        ? viewerParticipant.availabilityOverride
        : viewerDoc.availability || [],
  };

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
      })
    ),
  ]);

  const blockedUserIds = new Set();
  for (const b of blocks || []) {
    const blocker = String(b.blockerId || b.blocker);
    const blocked = String(b.blockedId || b.blocked);
    blockedUserIds.add(blocker === String(userId) ? blocked : blocker);
  }

  const matchedUserIds = new Set();
  for (const m of matches || []) {
    for (const u of m.users || []) {
      if (String(u) !== String(userId)) {
        matchedUserIds.add(String(u));
      }
    }
  }

  const userSwipeByTarget = new Map();
  const teamSwipeByTarget = new Map();
  for (const s of swipes || []) {
    const tType = String(s.targetType || 'user').toLowerCase();
    if (tType === 'team') {
      teamSwipeByTarget.set(String(s.targetId), s);
    } else {
      userSwipeByTarget.set(String(s.targetId), s);
    }
  }

  const scoredEntries = [];

  if (canonical.type === 'all' || canonical.type === 'user') {
    const participants = await runQuery(
      EventParticipant.find({ eventId, status: 'approved' })
    );
    const candidateIds = (participants || [])
      .map((p) => String(p.userId))
      .filter((cid) => {
        if (cid === String(userId)) return false;
        if (blockedUserIds.has(cid)) return false;
        if (matchedUserIds.has(cid)) return false;
        if (isSwipeStillBlocking(userSwipeByTarget.get(cid), now)) return false;
        return true;
      })
      .slice(0, MAX_CANDIDATES_TO_SCORE);

    const candidates =
      candidateIds.length > 0
        ? await runQuery(User.find({ _id: { $in: candidateIds } }))
        : [];

    for (const candidate of candidates || []) {
      if (candidate.isBanned) continue;
      const candRoles = candidate.roles?.length ? candidate.roles : candidate.lookingForRoles;
      if (!matchesRoleFilter(candRoles, canonical.role)) continue;
      if (!matchesSkillsFilter(candidate.skills, canonical.skills, canonical.minSkillLevel)) continue;
      if (!matchesAvailabilityFilter(candidate.availability, canonical.availability)) continue;
      if (!matchesRemoteFilter(viewer, candidate, canonical.remote)) continue;

      const comp = computeIndividualCompatibility(viewer, candidate);
      if (comp.compatibilityScore < canonical.minCompatibility) continue;

      const cid = String(candidate._id);
      const priorSwipe = userSwipeByTarget.get(cid);
      const cachedViews = cache ? cache.getViewCount(userId, eventId, 'user', cid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(comp.rawScore, {
        lastActiveAt: candidate.lastActiveAt,
        viewCount,
        availabilityRatio: comp.breakdown.availability,
        now,
      });

      scoredEntries.push({
        type: 'USER',
        targetType: 'user',
        id: candidate._id,
        target: sanitizeUserForDeck(candidate),
        score: comp.score,
        compatibilityScore: comp.compatibilityScore,
        why: comp.why,
        breakdown: comp.breakdown,
        rankingScore,
        adjustments,
      });
    }
  }

  if (canonical.type === 'all' || canonical.type === 'team') {
    const [teams, memberships] = await Promise.all([
      runQuery(Team.find({ eventId })),
      TeamMembership ? runQuery(TeamMembership.find({ eventId })) : Promise.resolve([]),
    ]);

    const viewerTeamIds = new Set();
    const memberIdsByTeam = new Map();
    const allMemberUserIds = new Set();

    for (const tm of memberships || []) {
      const tid = String(tm.teamId);
      const uid = String(tm.userId);
      if (uid === String(userId)) viewerTeamIds.add(tid);
      if (!memberIdsByTeam.has(tid)) memberIdsByTeam.set(tid, []);
      memberIdsByTeam.get(tid).push({ userId: uid, role: tm.role });
      allMemberUserIds.add(uid);
    }

    // Fallback support if Team embeds members[] directly without TeamMembership rows
    for (const team of teams || []) {
      const tid = String(team._id);
      if (memberIdsByTeam.has(tid) || !Array.isArray(team.members)) continue;
      const embedded = [];
      for (const m of team.members) {
        const uid = String(m.userId || m._id);
        if (uid === String(userId)) viewerTeamIds.add(tid);
        embedded.push({ userId: uid, role: m.role || null });
        allMemberUserIds.add(uid);
      }
      if (embedded.length > 0) memberIdsByTeam.set(tid, embedded);
    }

    const memberUsers =
      allMemberUserIds.size > 0
        ? await runQuery(User.find({ _id: { $in: [...allMemberUserIds] } }))
        : [];
    const userById = new Map((memberUsers || []).map((u) => [String(u._id), u]));

    for (const team of (teams || []).slice(0, MAX_CANDIDATES_TO_SCORE)) {
      const tid = String(team._id);
      const isTeamOpen = team.isOpen !== false && (!team.status || team.status === 'OPEN');
      if (!isTeamOpen) continue;
      if (viewerTeamIds.has(tid)) continue;

      const memberEntries = memberIdsByTeam.get(tid) || [];
      const memberCount = team.memberCount ?? memberEntries.length;
      if (typeof team.maxSize === 'number' && memberCount >= team.maxSize) continue;
      if (isSwipeStillBlocking(teamSwipeByTarget.get(tid), now)) continue;
      if (memberEntries.some((m) => blockedUserIds.has(m.userId))) continue;

      const teamMembers = memberEntries
        .map((m) => {
          const userDoc = userById.get(m.userId);
          return userDoc && !userDoc.isBanned ? { ...userDoc, teamRole: m.role } : null;
        })
        .filter(Boolean);

      if (!matchesRoleFilter(team.openRoles, canonical.role)) continue;

      const combinedSkills = [
        ...(team.requiredSkills || []),
        ...teamMembers.flatMap((m) => m.skills || []),
      ];
      if (!matchesSkillsFilter(combinedSkills, canonical.skills, canonical.minSkillLevel)) continue;
      if (
        canonical.availability.length > 0 &&
        !teamMembers.some((m) => matchesAvailabilityFilter(m.availability, canonical.availability))
      ) {
        continue;
      }

      const comp = computeTeamCompatibility(viewer, team, teamMembers);
      if (comp.compatibilityScore < canonical.minCompatibility) continue;

      const priorSwipe = teamSwipeByTarget.get(tid);
      const cachedViews = cache ? cache.getViewCount(userId, eventId, 'team', tid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(comp.rawScore, {
        lastActiveAt: team.lastActiveAt || team.updatedAt,
        viewCount,
        availabilityRatio: comp.breakdown.availability,
        now,
      });

      scoredEntries.push({
        type: 'TEAM',
        targetType: 'team',
        id: team._id,
        target: sanitizeTeamForDeck(team, teamMembers),
        score: comp.score,
        compatibilityScore: comp.compatibilityScore,
        why: comp.why,
        breakdown: comp.breakdown,
        rankingScore,
        adjustments,
      });
    }
  }

  scoredEntries.sort(compareDeckEntries);

  // PS10 DECK-1: top 50 ranked candidates, then paginated
  const topDeck = scoredEntries.slice(0, MAX_DECK_SIZE);
  const total = topDeck.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / canonical.limit);
  const start = canonical.offset;
  const items = topDeck.slice(start, start + canonical.limit);
  const nextOffset = start + items.length;
  const hasMore = nextOffset < total;

  const meta = {
    page: canonical.page,
    limit: canonical.limit,
    total,
    totalPages,
    hasMore,
    nextCursor: hasMore ? encodeCursorOffset(nextOffset) : null,
    deadlinePassed: false,
    cached: false,
  };

  if (cache) {
    const candidateIds = items.flatMap((item) =>
      item.targetType === 'user'
        ? [String(item.id)]
        : (item.target.members || []).map((m) => String(m._id))
    );

    cache.set(
      cacheKey,
      { items, meta, candidateIds },
      { userId, eventId, now: now.getTime() }
    );

    if (recordImpressions && items.length > 0) {
      cache.recordImpressions(userId, eventId, items);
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
