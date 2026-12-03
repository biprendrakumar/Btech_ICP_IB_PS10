'use strict';

const EXPERIENCE_LEVEL_MAP = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
  expert: 4,
};

const MAX_EXPERIENCE_LEVEL_DIFF = 4;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const WEIGHTS = {
  complementarity: 40,
  interests: 20,
  availability: 20,
  experience: 10,
  proximity: 10,
};

function roundScore(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normalizes a string array into a lowercase, trimmed Set.
 * @param {Iterable<string>|undefined|null} items
 * @returns {Set<string>}
 */
function normalizeStringSet(items) {
  if (!items) return new Set();
  const result = new Set();
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const normalized = raw.trim().toLowerCase();
    if (normalized) result.add(normalized);
  }
  return result;
}

/**
 * Normalizes skills from either string[] or [{ name, skillId, level }] into Map<name, level>.
 * @param {Array<string|{ name?: string, skillId?: string|{ name?: string }, level?: number }>|undefined|null} skills
 * @returns {Map<string, number>}
 */
function normalizeSkillMap(skills) {
  const map = new Map();
  if (!Array.isArray(skills)) return map;

  for (const item of skills) {
    if (typeof item === 'string') {
      const key = item.trim().toLowerCase();
      if (key) map.set(key, 3);
    } else if (item && typeof item === 'object') {
      const rawName =
        typeof item.name === 'string'
          ? item.name
          : typeof item.skillId === 'object' && item.skillId?.name
            ? item.skillId.name
            : typeof item.skillId === 'string'
              ? item.skillId
              : '';
      const key = rawName.trim().toLowerCase();
      const level = Number.isFinite(Number(item.level)) ? Number(item.level) : 3;
      if (key) map.set(key, Math.min(5, Math.max(1, level)));
    }
  }
  return map;
}

/**
 * Computes Jaccard similarity in [0, 1].
 * Returns 0 safely whenever either set is empty.
 * @param {Iterable<string>|undefined|null} itemsA
 * @param {Iterable<string>|undefined|null} itemsB
 * @returns {number}
 */
function jaccardSimilarity(itemsA, itemsB) {
  const setA = itemsA instanceof Set ? itemsA : normalizeStringSet(itemsA);
  const setB = itemsB instanceof Set ? itemsB : normalizeStringSet(itemsB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const val of setA) {
    if (setB.has(val)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Normalizes availability from string[] (e.g. ['WEEKDAY_EVE']) or [{ day, slots }].
 * @param {unknown} availability
 * @returns {Set<string>}
 */
function normalizeAvailability(availability) {
  const tokens = new Set();
  if (!availability) return tokens;

  if (Array.isArray(availability)) {
    for (const entry of availability) {
      if (typeof entry === 'string') {
        const clean = entry.trim().toLowerCase();
        if (clean) tokens.add(clean);
      } else if (entry && typeof entry === 'object') {
        const day = typeof entry.day === 'string' ? entry.day.trim().toLowerCase() : '';
        const slots = Array.isArray(entry.slots) ? entry.slots : [];
        if (day && slots.length > 0) {
          for (const slot of slots) {
            if (typeof slot === 'string' && slot.trim()) {
              tokens.add(`${day}:${slot.trim().toLowerCase()}`);
            }
          }
        } else if (day) {
          tokens.add(day);
        }
      }
    }
    return tokens;
  }

  if (typeof availability === 'object') {
    for (const [dayKey, slots] of Object.entries(availability)) {
      const day = dayKey.trim().toLowerCase();
      if (!day || !Array.isArray(slots)) continue;
      for (const slot of slots) {
        if (typeof slot === 'string' && slot.trim()) {
          tokens.add(`${day}:${slot.trim().toLowerCase()}`);
        }
      }
    }
  }

  return tokens;
}

/**
 * Computes availability overlap |A ∩ B| / |A ∪ B| in [0, 1].
 * Returns 0 safely whenever either availability set is empty.
 * @param {unknown} availA
 * @param {unknown} availB
 * @returns {number}
 */
function availabilityOverlap(availA, availB) {
  const setA = normalizeAvailability(availA);
  const setB = normalizeAvailability(availB);
  return jaccardSimilarity(setA, setB);
}

/**
 * Resolves experience level on the PS10 1..4 scale.
 * @param {object|null|undefined} entity
 * @returns {number|null}
 */
function resolveExperienceLevel(entity) {
  if (!entity || typeof entity !== 'object') return null;

  if (typeof entity.experienceLevel === 'number' && Number.isFinite(entity.experienceLevel)) {
    return Math.min(4, Math.max(1, entity.experienceLevel));
  }
  if (typeof entity.experienceLevel === 'string') {
    const trimmed = entity.experienceLevel.trim().toLowerCase();
    if (EXPERIENCE_LEVEL_MAP[trimmed]) return EXPERIENCE_LEVEL_MAP[trimmed];
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) return Math.min(4, Math.max(1, asNum));
  }
  if (typeof entity.experienceYears === 'number' && Number.isFinite(entity.experienceYears)) {
    // Map years into 1..4 level smoothly if only experienceYears is provided
    if (entity.experienceYears <= 1) return 1;
    if (entity.experienceYears <= 2) return 2;
    if (entity.experienceYears <= 4) return 3;
    return 4;
  }
  return null;
}

/**
 * PS10 Experience Balance Formula (Page 6 & Page 11):
 *   experience = 1 - |A.level - B.level| / 4
 * Returns 0.5 neutral if either level is missing.
 * @param {number|null} levelA
 * @param {number|null} levelB
 * @returns {number}
 */
function computeExperienceScore(levelA, levelB) {
  if (levelA === null || levelB === null) return 0.5;
  const diff = Math.min(Math.abs(levelA - levelB), MAX_EXPERIENCE_LEVEL_DIFF);
  return 1 - diff / MAX_EXPERIENCE_LEVEL_DIFF;
}

/**
 * PS10 Proximity Formula (Page 6 & Page 11):
 *   sameCollege ? 1.0 : sameCity ? 0.6 : 0.3
 * @param {object} entityA
 * @param {object} entityB
 * @returns {{ score: number, label: 'same_college'|'same_city'|'remote' }}
 */
function computeProximity(entityA, entityB) {
  const collegeA = typeof entityA?.college === 'string' ? entityA.college.trim().toLowerCase() : '';
  const collegeB = typeof entityB?.college === 'string' ? entityB.college.trim().toLowerCase() : '';
  if (collegeA && collegeB && collegeA === collegeB) {
    return { score: 1.0, label: 'same_college' };
  }

  const cityA = typeof entityA?.city === 'string' ? entityA.city.trim().toLowerCase() : '';
  const cityB = typeof entityB?.city === 'string' ? entityB.city.trim().toLowerCase() : '';
  if (cityA && cityB && cityA === cityB) {
    return { score: 0.6, label: 'same_city' };
  }

  return { score: 0.3, label: 'remote' };
}

/**
 * Computes covered(needs, roles) in [0, 1] and returns matched role names.
 */
function computeNeedCoverage(needs, roles) {
  const needSet = normalizeStringSet(needs);
  const roleSet = normalizeStringSet(roles);
  if (needSet.size === 0 || roleSet.size === 0) {
    return { ratio: 0, matched: [] };
  }
  const matched = [];
  for (const need of needSet) {
    if (roleSet.has(need)) matched.push(need);
  }
  return {
    ratio: matched.length / needSet.size,
    matched,
  };
}

function getUserRoles(user) {
  const roles = normalizeStringSet(user?.roles);
  if (roles.size > 0) return roles;
  return normalizeStringSet(user?.skills ? [...normalizeSkillMap(user.skills).keys()] : []);
}

function getUserNeeds(user) {
  const lookingFor = normalizeStringSet(user?.lookingForRoles);
  if (lookingFor.size > 0) return lookingFor;
  return normalizeStringSet(user?.needs);
}

function sharedValues(itemsA, itemsB) {
  const setA = normalizeStringSet(itemsA);
  const setB = normalizeStringSet(itemsB);
  const shared = [];
  for (const val of setA) {
    if (setB.has(val)) shared.push(val);
  }
  return shared;
}

function formatRoleLabel(role) {
  return String(role).toUpperCase();
}

function buildIndividualReasons({
  viewerNeedsCovered,
  candidateNeedsCovered,
  sharedInterests,
  sharedSlots,
  proximityLabel,
}) {
  const reasons = [];
  for (const r of viewerNeedsCovered) {
    reasons.push(`Covers your ${formatRoleLabel(r)} need`);
  }
  for (const r of candidateNeedsCovered) {
    reasons.push(`You cover their ${formatRoleLabel(r)} need`);
  }
  if (sharedInterests.length > 0) {
    reasons.push(`Shared interests: ${sharedInterests.slice(0, 2).join(', ')}`);
  }
  if (sharedSlots.length > 0) {
    reasons.push(`Overlapping availability (${sharedSlots.length} slot${sharedSlots.length > 1 ? 's' : ''})`);
  }
  if (proximityLabel === 'same_college') {
    reasons.push('Same college');
  } else if (proximityLabel === 'same_city') {
    reasons.push('Same city');
  }
  return reasons;
}

/**
 * Computes pure compatibility score & PS10 "why" breakdown between two builders.
 * @param {object} viewer
 * @param {object} candidate
 */
function computeIndividualCompatibility(viewer, candidate) {
  const viewerRoles = getUserRoles(viewer);
  const viewerNeeds = getUserNeeds(viewer);
  const candidateRoles = getUserRoles(candidate);
  const candidateNeeds = getUserNeeds(candidate);

  const covViewer = computeNeedCoverage(viewerNeeds, candidateRoles);
  const covCandidate = computeNeedCoverage(candidateNeeds, viewerRoles);

  let complementRatio = 0;
  if (viewerNeeds.size > 0 && candidateNeeds.size > 0) {
    complementRatio = (covViewer.ratio + covCandidate.ratio) / 2;
  } else if (viewerNeeds.size > 0) {
    complementRatio = covViewer.ratio;
  } else if (candidateNeeds.size > 0) {
    complementRatio = covCandidate.ratio;
  }

  const interestRatio = jaccardSimilarity(viewer.interests, candidate.interests);
  const availRatio = availabilityOverlap(viewer.availability, candidate.availability);
  const expRatio = computeExperienceScore(
    resolveExperienceLevel(viewer),
    resolveExperienceLevel(candidate)
  );
  const prox = computeProximity(viewer, candidate);

  const compPoints = roundScore(WEIGHTS.complementarity * complementRatio, 1);
  const intPoints = roundScore(WEIGHTS.interests * interestRatio, 1);
  const availPoints = roundScore(WEIGHTS.availability * availRatio, 1);
  const expPoints = roundScore(WEIGHTS.experience * expRatio, 1);
  const proxPoints = roundScore(WEIGHTS.proximity * prox.score, 1);

  const rawTotal =
    WEIGHTS.complementarity * complementRatio +
    WEIGHTS.interests * interestRatio +
    WEIGHTS.availability * availRatio +
    WEIGHTS.experience * expRatio +
    WEIGHTS.proximity * prox.score;

  const compatibilityScore = Math.round(rawTotal);

  const reasons = buildIndividualReasons({
    viewerNeedsCovered: covViewer.matched,
    candidateNeedsCovered: covCandidate.matched,
    sharedInterests: sharedValues(viewer.interests, candidate.interests),
    sharedSlots: sharedValues(
      normalizeAvailability(viewer.availability),
      normalizeAvailability(candidate.availability)
    ),
    proximityLabel: prox.label,
  });

  const why = {
    complementarity: compPoints,
    interests: intPoints,
    availability: availPoints,
    experience: expPoints,
    proximity: proxPoints,
    reasons,
  };

  return {
    score: compatibilityScore,
    compatibilityScore,
    rawScore: roundScore(rawTotal, 2),
    why,
    breakdown: {
      complementarity: roundScore(complementRatio, 4),
      interests: roundScore(interestRatio, 4),
      availability: roundScore(availRatio, 4),
      experience: roundScore(expRatio, 4),
      proximity: roundScore(prox.score, 4),
    },
  };
}

/**
 * Computes pure compatibility score & breakdown between a builder and a team,
 * evaluating team.openRoles AND all existing team members (Addendum §3 + PS10).
 * @param {object} viewer
 * @param {object} team
 * @param {object[]} teamMembers
 */
function computeTeamCompatibility(viewer, team, teamMembers = []) {
  const members = Array.isArray(teamMembers) ? teamMembers.filter(Boolean) : [];
  const viewerRoles = getUserRoles(viewer);
  const covOpenRoles = computeNeedCoverage(team.openRoles, viewerRoles);
  const complementRatio = covOpenRoles.ratio;

  let interestRatio = 0;
  let availRatio = 0;
  let expRatio = 0.5;
  let proxScore = 0.3;

  if (members.length > 0) {
    const viewerExp = resolveExperienceLevel(viewer);
    let intSum = 0;
    let availSum = 0;
    let expSum = 0;
    let proxSum = 0;

    for (const member of members) {
      intSum += jaccardSimilarity(viewer.interests, member.interests);
      availSum += availabilityOverlap(viewer.availability, member.availability);
      expSum += computeExperienceScore(viewerExp, resolveExperienceLevel(member));
      proxSum += computeProximity(viewer, member).score;
    }

    interestRatio = intSum / members.length;
    availRatio = availSum / members.length;
    expRatio = expSum / members.length;
    proxScore = proxSum / members.length;
  }

  const compPoints = roundScore(WEIGHTS.complementarity * complementRatio, 1);
  const intPoints = roundScore(WEIGHTS.interests * interestRatio, 1);
  const availPoints = roundScore(WEIGHTS.availability * availRatio, 1);
  const expPoints = roundScore(WEIGHTS.experience * expRatio, 1);
  const proxPoints = roundScore(WEIGHTS.proximity * proxScore, 1);

  const rawTotal =
    WEIGHTS.complementarity * complementRatio +
    WEIGHTS.interests * interestRatio +
    WEIGHTS.availability * availRatio +
    WEIGHTS.experience * expRatio +
    WEIGHTS.proximity * proxScore;

  const compatibilityScore = Math.round(rawTotal);

  const reasons = [];
  for (const role of covOpenRoles.matched) {
    reasons.push(`You fill their open ${formatRoleLabel(role)} role`);
  }
  if (interestRatio > 0) {
    reasons.push('Aligned interests with team members');
  }
  if (availRatio > 0) {
    reasons.push('Compatible schedule with team members');
  }

  const why = {
    complementarity: compPoints,
    interests: intPoints,
    availability: availPoints,
    experience: expPoints,
    proximity: proxPoints,
    reasons,
  };

  return {
    score: compatibilityScore,
    compatibilityScore,
    rawScore: roundScore(rawTotal, 2),
    why,
    breakdown: {
      complementarity: roundScore(complementRatio, 4),
      interests: roundScore(interestRatio, 4),
      availability: roundScore(availRatio, 4),
      experience: roundScore(expRatio, 4),
      proximity: roundScore(proxScore, 4),
    },
  };
}

/**
 * Small boost (+3) for candidates active within the last 24h (PS10 §12).
 */
function computeActivityBoost(lastActiveAt, now = new Date()) {
  if (!lastActiveAt) return 0;
  const ts = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  return now.getTime() - ts <= ONE_DAY_MS ? 3 : 0;
}

/**
 * Penalises profiles shown > 3 times without action (PS10 §12).
 */
function computeRepeatedViewPenalty(viewCount = 0) {
  const safeCount = Number.isFinite(viewCount) ? Math.max(0, viewCount) : 0;
  if (safeCount <= 3) return 0;
  return Math.min(safeCount - 3, 3) * 4;
}

/**
 * Computes rankingScore separately from compatibilityScore and why breakdown.
 * Down-ranks 0-availability overlap, boosts active (< 24h), and penalises > 3 unacted views.
 */
function computeRankingScore(rawCompatibilityScore, signals = {}) {
  const activityBoost = computeActivityBoost(signals.lastActiveAt, signals.now);
  const repeatedViewPenalty = computeRepeatedViewPenalty(signals.viewCount);
  const noAvailabilityPenalty = signals.availabilityRatio === 0 ? 5 : 0;

  const rankingScore = roundScore(
    rawCompatibilityScore + activityBoost - repeatedViewPenalty - noAvailabilityPenalty,
    2
  );

  return {
    rankingScore,
    adjustments: {
      activityBoost,
      repeatedViewPenalty,
      noAvailabilityPenalty,
    },
  };
}

module.exports = {
  WEIGHTS,
  normalizeStringSet,
  normalizeSkillMap,
  jaccardSimilarity,
  normalizeAvailability,
  availabilityOverlap,
  resolveExperienceLevel,
  computeExperienceScore,
  computeProximity,
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeActivityBoost,
  computeRepeatedViewPenalty,
  computeRankingScore,
};
