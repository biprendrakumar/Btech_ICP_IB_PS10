import {
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeRankingScore,
  buildRolePreferenceProfile,
  computeFeedbackBoost,
  normalizeStringSet,
  normalizeSkillMap,
  normalizeAvailability,
} from './score.js';
import {
  matchingCache,
  canonicalizeFilters,
  buildDeckCacheKey,
  encodeCursorOffset,
} from './deck.cache.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CANDIDATES_TO_SCORE = 500;
const MAX_DECK_SIZE = 50;

function toId(value) {
  if (!value) return '';
  if (typeof value === 'object' && value._id) return String(value._id);
  return String(value);
}

function createHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.statusCode = status;
  err.code = code;
  return err;
}

async function loadDefaultModels() {
  const mod = await import('../../models/index.js');
  return mod.default || mod;
}

function formatSkillsForDeck(skills) {
  if (!Array.isArray(skills)) return [];
  return skills.map((s) => {
    if (typeof s === 'string') return { name: s, level: 3 };
    const name =
      typeof s?.name === 'string'
        ? s.name
        : typeof s?.skillId === 'object' && s.skillId?.name
          ? s.skillId.name
          : null;
    return {
      skillId: s?.skillId?._id ? String(s.skillId._id) : s?.skillId ? String(s.skillId) : undefined,
      name: name || undefined,
      level: s?.level ?? 3,
    };
  });
}

/**
 * Strips private contact links (`links`, `contactLinks`), email, and auth fields.
 * Private contact links are never exposed prior to a mutual match.
 */
export function sanitizeUserForDeck(user) {
  return {
    _id: toId(user._id),
    id: toId(user._id),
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
    skills: formatSkillsForDeck(user.skills),
    interests: Array.isArray(user.interests) ? user.interests : [],
    experienceLevel: user.experienceLevel ?? user.experienceYears ?? null,
    college: user.college || null,
    city: user.city || null,
    availability: user.availability || { slots: [], mode: 'FLEXIBLE' },
    lastActiveAt: user.lastActiveAt || null,
  };
}

/**
 * Strips private member fields from team member summaries inside a team deck item.
 */
export function sanitizeTeamForDeck(team, members = []) {
  return {
    _id: toId(team._id),
    id: toId(team._id),
    eventId: toId(team.eventId),
    name: team.name,
    description: team.description || '',
    captainId: toId(team.captainId || team.leaderId) || null,
    maxSize: team.maxSize,
    memberCount: team.memberCount ?? members.length,
    openRoles: Array.isArray(team.openRoles) ? team.openRoles : [],
    requiredSkills: Array.isArray(team.requiredSkills) ? team.requiredSkills : [],
    status: team.status || (team.isOpen === false ? 'FULL' : 'OPEN'),
    lastActiveAt: team.lastActiveAt || team.updatedAt || null,
    members: members.map((m) => ({
      _id: toId(m._id),
      id: toId(m._id),
      name: m.name,
      photoUrl: m.photoUrl || null,
      roles: Array.isArray(m.roles) ? m.roles : [],
      skills: formatSkillsForDeck(m.skills),
      role: m.teamRole || null,
    })),
  };
}

/**
 * Determines whether an existing Swipe record still blocks a candidate.
 * PASS records become eligible again after 7 days without duplicating the Swipe document.
 */
export function isSwipeStillBlocking(swipe, now = new Date()) {
  if (!swipe || swipe.action === 'UNDONE') return false;
  if (swipe.action === 'LIKE' || swipe.action === 'SUPER') return true;
  if (swipe.action === 'PASS') {
    if (swipe.cooldownUntil) {
      return new Date(swipe.cooldownUntil).getTime() > now.getTime();
    }
    const ts = swipe.lastActionAt || swipe.swipedAt || swipe.updatedAt || swipe.createdAt;
    if (ts) {
      return new Date(ts).getTime() + SEVEN_DAYS_MS > now.getTime();
    }
    return true;
  }
  return false;
}

/**
 * Deterministic comparator: rankingScore DESC, compatibilityScore DESC, id ASC.
 */
export function compareDeckEntries(a, b) {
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
  const mode = String(candidate?.availability?.mode || '').toUpperCase();

  if (remoteFilter === 'remote') {
    return mode !== 'IN_PERSON';
  }
  if (remoteFilter === 'in-person' || remoteFilter === 'local') {
    if (mode === 'REMOTE') return false;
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

async function runQuery(queryOrResult, { populateSkills = false } = {}) {
  let q = queryOrResult;
  if (populateSkills && q && typeof q.populate === 'function') {
    q = q.populate('skills.skillId', 'name category');
  }
  if (q && typeof q.lean === 'function') {
    return q.lean();
  }
  return q;
}

function isParticipantStatusActive(status) {
  if (!status) return false;
  const norm = String(status).toUpperCase();
  return norm === 'ACTIVE' || norm === 'APPROVED';
}

/**
 * Generates the personalized, deterministically paginated recommendation deck
 * for builders (`type=user`), teams (`type=team`), or combined (`type=all`).
 */
export async function getDeck({
  userId,
  eventId,
  filters = {},
  models = null,
  cache = matchingCache,
  now = new Date(),
  recordImpressions = true,
}) {
  const viewerId = toId(userId);
  const evtId = toId(eventId);
  const canonical = canonicalizeFilters(filters);

  if (!['all', 'user', 'team'].includes(canonical.type)) {
    throw createHttpError(400, 'INVALID_DECK_TYPE', 'Deck type must be "all", "user", or "team"');
  }

  const cacheKey = buildDeckCacheKey({ userId: viewerId, eventId: evtId, filters: canonical });
  const cached = cache ? cache.get(cacheKey, now.getTime()) : null;
  if (cached) {
    return {
      items: cached.items,
      meta: { ...cached.meta, cached: true },
    };
  }

  const resolvedModels = models || (await loadDefaultModels());
  const {
    User,
    Event,
    EventParticipant,
    Swipe,
    Match,
    Team,
    TeamMembership,
    Block,
  } = resolvedModels;

  const event = await runQuery(Event.findById(evtId));
  if (!event) {
    throw createHttpError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  if (event.approvalStatus && String(event.approvalStatus).toUpperCase() !== 'APPROVED') {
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

  const viewerInEventArray = (event.participants || []).some((p) => toId(p) === viewerId);
  const viewerParticipant = await runQuery(
    EventParticipant.findOne({ eventId: evtId, userId: viewerId })
  );
  const viewerParticipating =
    viewerInEventArray ||
    (viewerParticipant && isParticipantStatusActive(viewerParticipant.status));

  if (!viewerParticipating) {
    throw createHttpError(
      403,
      'NOT_EVENT_PARTICIPANT',
      'You must join this event before viewing the matching deck'
    );
  }

  const viewerDoc = await runQuery(User.findById(viewerId), { populateSkills: true });
  if (!viewerDoc) {
    throw createHttpError(404, 'USER_NOT_FOUND', 'User not found');
  }
  if (viewerDoc.isBanned) {
    throw createHttpError(403, 'ACCOUNT_BANNED', 'Banned users cannot access matching decks');
  }

  const viewer = {
    ...viewerDoc,
    lookingForRoles:
      viewerParticipant?.preferredRoles?.length > 0
        ? viewerParticipant.preferredRoles
        : viewerDoc.lookingForRoles || viewerDoc.needs || [],
    availability:
      viewerParticipant?.availabilityOverride?.slots?.length > 0 ||
      viewerParticipant?.availabilityOverride?.length > 0
        ? viewerParticipant.availabilityOverride
        : viewerDoc.availability || { slots: [], mode: 'FLEXIBLE' },
  };

  const [blocks, matches, swipes, teams, memberships] = await Promise.all([
    runQuery(
      Block.find({
        $or: [{ blockerId: viewerId }, { blockedId: viewerId }],
      })
    ),
    runQuery(
      Match.find({
        eventId: evtId,
        users: viewerId,
      })
    ),
    runQuery(
      Swipe.find({
        eventId: evtId,
        fromUser: viewerId,
      })
    ),
    Team ? runQuery(Team.find({ eventId: evtId })) : Promise.resolve([]),
    TeamMembership ? runQuery(TeamMembership.find({ eventId: evtId })) : Promise.resolve([]),
  ]);

  const blockedUserIds = new Set();
  for (const b of blocks || []) {
    const blocker = toId(b.blockerId || b.blocker);
    const blocked = toId(b.blockedId || b.blocked);
    blockedUserIds.add(blocker === viewerId ? blocked : blocker);
  }

  const matchedUserIds = new Set();
  for (const m of matches || []) {
    for (const u of m.users || []) {
      const uid = toId(u);
      if (uid !== viewerId) matchedUserIds.add(uid);
    }
  }

  const userSwipeByTarget = new Map();
  const teamSwipeByTarget = new Map();
  const likedUserIds = [];
  const likedTeamIds = [];
  for (const s of swipes || []) {
    const tType = String(s.targetType || 'USER').toUpperCase();
    const targetId = toId(s.targetId);
    const isPositive = s.action === 'LIKE' || s.action === 'SUPER';
    if (tType === 'TEAM') {
      teamSwipeByTarget.set(targetId, s);
      if (isPositive) likedTeamIds.push(targetId);
    } else {
      userSwipeByTarget.set(targetId, s);
      if (isPositive) likedUserIds.push(targetId);
    }
  }

  // LEARN-1: Build viewer's role-preference profile from repeated LIKE/SUPER actions
  const likedEntities = [];
  if (likedUserIds.length >= 2) {
    const likedUsers = await runQuery(User.find({ _id: { $in: likedUserIds } }));
    for (const lu of likedUsers || []) likedEntities.push(lu);
  }
  if (likedTeamIds.length >= 2) {
    const likedTeamSet = new Set(likedTeamIds);
    for (const t of teams || []) {
      if (likedTeamSet.has(toId(t._id))) likedEntities.push(t);
    }
  }
  const rolePreferenceMap = buildRolePreferenceProfile(likedEntities);

  const viewerTeamIds = new Set();
  const memberIdsByTeam = new Map();
  const allMemberUserIds = new Set();

  for (const tm of memberships || []) {
    const tid = toId(tm.teamId);
    const uid = toId(tm.userId);
    if (uid === viewerId) viewerTeamIds.add(tid);
    if (!memberIdsByTeam.has(tid)) memberIdsByTeam.set(tid, []);
    memberIdsByTeam.get(tid).push({ userId: uid, role: tm.role || null });
    allMemberUserIds.add(uid);
  }

  for (const team of teams || []) {
    const tid = toId(team._id);
    if (memberIdsByTeam.has(tid) || !Array.isArray(team.members)) continue;
    const embedded = [];
    for (const m of team.members) {
      const uid = toId(m?.userId || m);
      if (!uid) continue;
      if (uid === viewerId) viewerTeamIds.add(tid);
      embedded.push({ userId: uid, role: m?.role || null });
      allMemberUserIds.add(uid);
    }
    if (embedded.length > 0) memberIdsByTeam.set(tid, embedded);
  }

  const usersInFullTeam = new Set();
  for (const team of teams || []) {
    const tid = toId(team._id);
    const memberEntries = memberIdsByTeam.get(tid) || [];
    const memberCount = team.memberCount ?? memberEntries.length;
    const isFull =
      team.status === 'FULL' ||
      team.status === 'LOCKED' ||
      team.isOpen === false ||
      (typeof team.maxSize === 'number' && memberCount >= team.maxSize);
    if (isFull) {
      for (const m of memberEntries) {
        usersInFullTeam.add(m.userId);
      }
    }
  }

  const scoredEntries = [];
  const allScoredCandidateIds = new Set();

  if (canonical.type === 'all' || canonical.type === 'user') {
    const participantRows = await runQuery(EventParticipant.find({ eventId: evtId }));
    const participantIdSet = new Set();

    for (const p of participantRows || []) {
      if (isParticipantStatusActive(p.status)) {
        participantIdSet.add(toId(p.userId));
      }
    }
    for (const pid of event.participants || []) {
      const id = toId(pid);
      if (id) participantIdSet.add(id);
    }

    const candidateIds = [...participantIdSet]
      .filter((cid) => {
        if (!cid || cid === viewerId) return false;
        if (blockedUserIds.has(cid)) return false;
        if (matchedUserIds.has(cid)) return false;
        if (usersInFullTeam.has(cid)) return false;
        if (isSwipeStillBlocking(userSwipeByTarget.get(cid), now)) return false;
        return true;
      })
      .slice(0, MAX_CANDIDATES_TO_SCORE);

    const candidates =
      candidateIds.length > 0
        ? await runQuery(User.find({ _id: { $in: candidateIds } }), { populateSkills: true })
        : [];

    for (const candidate of candidates || []) {
      const cid = toId(candidate._id);
      allScoredCandidateIds.add(cid);
      if (candidate.isBanned) continue;

      const candRoles = candidate.roles?.length
        ? candidate.roles
        : [...normalizeSkillMap(candidate.skills).keys()];
      if (!matchesRoleFilter(candRoles, canonical.role)) continue;
      if (!matchesSkillsFilter(candidate.skills, canonical.skills, canonical.minSkillLevel)) continue;
      if (!matchesAvailabilityFilter(candidate.availability, canonical.availability)) continue;
      if (!matchesRemoteFilter(viewer, candidate, canonical.remote)) continue;

      const comp = computeIndividualCompatibility(viewer, candidate);
      if (comp.compatibilityScore < canonical.minCompatibility) continue;

      const priorSwipe = userSwipeByTarget.get(cid);
      const cachedViews = cache ? cache.getViewCount(viewerId, evtId, 'user', cid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(comp.rawScore, {
        lastActiveAt: candidate.lastActiveAt,
        feedbackBoost: computeFeedbackBoost(candRoles, rolePreferenceMap),
        viewCount,
        availabilityRatio: comp.breakdown.availability,
        now,
      });

      const sanitizedUser = sanitizeUserForDeck(candidate);
      scoredEntries.push({
        type: 'USER',
        targetType: 'USER',
        id: cid,
        _id: cid,
        name: sanitizedUser.name,
        photoUrl: sanitizedUser.photoUrl,
        headline: sanitizedUser.headline,
        roles: sanitizedUser.roles,
        skills: sanitizedUser.skills,
        interests: sanitizedUser.interests,
        availability: Array.isArray(sanitizedUser.availability)
          ? sanitizedUser.availability
          : sanitizedUser.availability?.slots || [],
        target: sanitizedUser,
        score: comp.score,
        compatibilityScore: comp.compatibilityScore,
        why: comp.why,
        reasons: comp.why.reasons,
        breakdown: {
          complementarity: comp.why.complementarity,
          interests: comp.why.interests,
          availability: comp.why.availability,
          experience: comp.why.experience,
          proximity: comp.why.proximity,
        },
        breakdownRatios: comp.breakdown,
        rankingScore,
        adjustments,
      });
    }
  }

  if (canonical.type === 'all' || canonical.type === 'team') {
    const memberUsers =
      allMemberUserIds.size > 0
        ? await runQuery(User.find({ _id: { $in: [...allMemberUserIds] } }), {
            populateSkills: true,
          })
        : [];
    const userById = new Map((memberUsers || []).map((u) => [toId(u._id), u]));

    for (const team of (teams || []).slice(0, MAX_CANDIDATES_TO_SCORE)) {
      const tid = toId(team._id);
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
          if (userDoc) allScoredCandidateIds.add(toId(userDoc._id));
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
      if (
        canonical.remote &&
        !teamMembers.some((m) => matchesRemoteFilter(viewer, m, canonical.remote))
      ) {
        continue;
      }

      const comp = computeTeamCompatibility(viewer, team, teamMembers);
      if (comp.compatibilityScore < canonical.minCompatibility) continue;

      const priorSwipe = teamSwipeByTarget.get(tid);
      const cachedViews = cache ? cache.getViewCount(viewerId, evtId, 'team', tid) : 0;
      const viewCount = cachedViews + (priorSwipe && priorSwipe.action === 'PASS' ? 1 : 0);

      const { rankingScore, adjustments } = computeRankingScore(comp.rawScore, {
        lastActiveAt: team.lastActiveAt || team.updatedAt,
        feedbackBoost: computeFeedbackBoost(team.openRoles, rolePreferenceMap),
        viewCount,
        availabilityRatio: comp.breakdown.availability,
        now,
      });

      const sanitizedTeam = sanitizeTeamForDeck(team, teamMembers);
      scoredEntries.push({
        type: 'TEAM',
        targetType: 'TEAM',
        id: tid,
        _id: tid,
        name: sanitizedTeam.name,
        description: sanitizedTeam.description,
        openRoles: sanitizedTeam.openRoles,
        skills: sanitizedTeam.requiredSkills,
        members: sanitizedTeam.members,
        maxSize: sanitizedTeam.maxSize,
        memberCount: sanitizedTeam.memberCount,
        target: sanitizedTeam,
        score: comp.score,
        compatibilityScore: comp.compatibilityScore,
        why: comp.why,
        reasons: comp.why.reasons,
        breakdown: {
          complementarity: comp.why.complementarity,
          interests: comp.why.interests,
          availability: comp.why.availability,
          experience: comp.why.experience,
          proximity: comp.why.proximity,
        },
        breakdownRatios: comp.breakdown,
        rankingScore,
        adjustments,
      });
    }
  }

  scoredEntries.sort(compareDeckEntries);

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
    cache.set(
      cacheKey,
      { items, meta, candidateIds: [...allScoredCandidateIds] },
      { userId: viewerId, eventId: evtId, now: now.getTime() }
    );

    if (recordImpressions && items.length > 0) {
      cache.recordImpressions(viewerId, evtId, items);
    }
  }

  return { items, meta };
}

// ---------------------------------------------------------------------------
// Member 2 Integration Hooks (called via server/src/utils/hooks.js)
// ---------------------------------------------------------------------------

export function invalidateOnSwipe(fromUserId, eventId) {
  matchingCache.invalidateUserEventDeck(toId(fromUserId), toId(eventId));
}

export function invalidateOnProfileChange(userId, eventIds = null) {
  const uid = toId(userId);
  if (Array.isArray(eventIds) && eventIds.length > 0) {
    for (const eid of eventIds) {
      matchingCache.invalidateUserEventDeck(uid, toId(eid));
    }
  }
  matchingCache.invalidateUserDecks(uid);
}

export function invalidateOnBlock(blockerId, blockedId) {
  matchingCache.invalidateUserDecks(toId(blockerId));
  matchingCache.invalidateUserDecks(toId(blockedId));
}

export function invalidateOnEventParticipationChange(userId, eventId) {
  const uid = toId(userId);
  const eid = toId(eventId);
  matchingCache.invalidateUserEventDeck(uid, eid);
  matchingCache.invalidateEventDecks(eid);
}

export function invalidateOnTeamChange(eventId) {
  matchingCache.invalidateEventDecks(toId(eventId));
}
