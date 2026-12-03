'use strict';

const EXPERIENCE_LEVEL_YEARS = {
  beginner: 1,
  intermediate: 3,
  advanced: 5,
};

const MAX_EXPERIENCE_GAP_YEARS = 5;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

const WEIGHTS = {
  skills: 0.3,
  roles: 0.25,
  interests: 0.2,
  availability: 0.15,
  experience: 0.1,
};

function roundScore(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normalizes an array of strings into a lowercase, trimmed Set.
 * @param {string[]|Set<string>|undefined|null} items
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
  return union === 0 ? 0 : roundScore(intersection / union, 4);
}

/**
 * Normalizes structured or flat availability into canonical "day:slot" tokens.
 * Supports:
 * - [{ day: 'Monday', slots: ['evening', 'night'] }]
 * - ['mon_evening', 'tue_morning']
 * - { monday: ['evening'] }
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
 * Computes availability overlap in [0, 1].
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
 * Resolves numeric experience years from numeric or categorical fields.
 * @param {{ experienceYears?: number, experienceLevel?: string }|null|undefined} entity
 * @returns {number|null}
 */
function resolveExperienceYears(entity) {
  if (!entity || typeof entity !== 'object') return null;
  if (typeof entity.experienceYears === 'number' && Number.isFinite(entity.experienceYears)) {
    return Math.max(0, entity.experienceYears);
  }
  if (typeof entity.experienceLevel === 'string') {
    const mapped = EXPERIENCE_LEVEL_YEARS[entity.experienceLevel.trim().toLowerCase()];
    if (typeof mapped === 'number') return mapped;
  }
  return null;
}

/**
 * Normalizes experience compatibility into [0, 1].
 * Isolated for easy verification against the original PS formula.
 * @param {number|null} expA
 * @param {number|null} expB
 * @returns {number}
 */
function computeExperienceScore(expA, expB) {
  if (expA === null || expB === null) return 0.5;
  const gap = Math.min(Math.abs(expA - expB), MAX_EXPERIENCE_GAP_YEARS);
  return roundScore(1 - gap / MAX_EXPERIENCE_GAP_YEARS, 4);
}

/**
 * Scores skill alignment for individual-to-individual matching.
 * Combines shared overlap (for collaboration) and complementarity (non-redundant skills).
 */
function computeIndividualSkillScore(skillsA, skillsB) {
  const setA = normalizeStringSet(skillsA);
  const setB = normalizeStringSet(skillsB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let shared = 0;
  for (const s of setA) {
    if (setB.has(s)) shared += 1;
  }
  const union = setA.size + setB.size - shared;
  const overlap = shared / union;
  const complementary = (setB.size - shared) / union;
  // Balanced blend: shared base + complementary skill coverage
  return roundScore(Math.min(1, 0.5 * overlap + 0.5 * complementary + (shared > 0 ? 0.15 : 0)), 4);
}

/**
 * Scores role fit between viewer's desired roles/skills and target's requested roles.
 */
function computeRoleScore(viewerRoles, viewerSkills, targetRoles) {
  const vRoles = normalizeStringSet(viewerRoles);
  const vSkills = normalizeStringSet(viewerSkills);
  const tRoles = normalizeStringSet(targetRoles);
  if (tRoles.size === 0) return 0;

  const direct = jaccardSimilarity(vRoles, tRoles);
  if (vSkills.size === 0) return direct;

  let skillRoleHits = 0;
  for (const role of tRoles) {
    if (vSkills.has(role)) skillRoleHits += 1;
  }
  const skillBoost = skillRoleHits / tRoles.size;
  return roundScore(Math.min(1, Math.max(direct, 0.7 * direct + 0.3 * skillBoost)), 4);
}

function weightedCompatibility(breakdown) {
  const raw =
    breakdown.skills * WEIGHTS.skills +
    breakdown.roles * WEIGHTS.roles +
    breakdown.interests * WEIGHTS.interests +
    breakdown.availability * WEIGHTS.availability +
    breakdown.experience * WEIGHTS.experience;
  return roundScore(raw * 100, 2);
}

/**
 * Computes pure compatibility score & breakdown between viewer and an individual candidate.
 * @param {object} viewer
 * @param {object} candidate
 * @returns {{ compatibilityScore: number, breakdown: { skills: number, roles: number, interests: number, availability: number, experience: number } }}
 */
function computeIndividualCompatibility(viewer, candidate) {
  const skills = computeIndividualSkillScore(viewer.skills, candidate.skills);
  const roles = Math.max(
    computeRoleScore(viewer.lookingForRoles, viewer.skills, candidate.lookingForRoles),
    computeRoleScore(candidate.lookingForRoles, candidate.skills, viewer.lookingForRoles)
  );
  const interests = jaccardSimilarity(viewer.interests, candidate.interests);
  const availability = availabilityOverlap(viewer.availability, candidate.availability);
  const experience = computeExperienceScore(
    resolveExperienceYears(viewer),
    resolveExperienceYears(candidate)
  );

  const breakdown = {
    skills: roundScore(skills, 4),
    roles: roundScore(roles, 4),
    interests: roundScore(interests, 4),
    availability: roundScore(availability, 4),
    experience: roundScore(experience, 4),
  };

  return {
    compatibilityScore: weightedCompatibility(breakdown),
    breakdown,
  };
}

/**
 * Computes pure compatibility score & breakdown between viewer and a team,
 * evaluating ALL existing team members as well as the team's open roles.
 * @param {object} viewer
 * @param {object} team
 * @param {object[]} teamMembers
 * @returns {{ compatibilityScore: number, breakdown: { skills: number, roles: number, interests: number, availability: number, experience: number } }}
 */
function computeTeamCompatibility(viewer, team, teamMembers = []) {
  const members = Array.isArray(teamMembers) ? teamMembers.filter(Boolean) : [];
  const viewerSkills = normalizeStringSet(viewer.skills);
  const requiredSkills = normalizeStringSet(team.requiredSkills);

  // Combine existing team members' skills to measure gap-filling value
  const memberSkillUnion = new Set();
  for (const member of members) {
    for (const s of normalizeStringSet(member.skills)) {
      memberSkillUnion.add(s);
    }
  }

  let skills = 0;
  if (viewerSkills.size > 0) {
    const requiredOverlap = requiredSkills.size > 0 ? jaccardSimilarity(viewerSkills, requiredSkills) : 0;
    let newSkillsCount = 0;
    for (const s of viewerSkills) {
      if (!memberSkillUnion.has(s)) newSkillsCount += 1;
    }
    const gapFillRatio = newSkillsCount / viewerSkills.size;
    skills =
      requiredSkills.size > 0
        ? roundScore(0.6 * requiredOverlap + 0.4 * gapFillRatio, 4)
        : roundScore(gapFillRatio, 4);
  }

  const roles = computeRoleScore(viewer.lookingForRoles, viewer.skills, team.openRoles);

  // Average member-level compatibility across ALL existing team members
  let interests = 0;
  let availability = 0;
  let experience = 0.5;

  if (members.length > 0) {
    const viewerExp = resolveExperienceYears(viewer);
    let interestSum = 0;
    let availSum = 0;
    let expSum = 0;

    for (const member of members) {
      interestSum += jaccardSimilarity(viewer.interests, member.interests);
      availSum += availabilityOverlap(viewer.availability, member.availability);
      expSum += computeExperienceScore(viewerExp, resolveExperienceYears(member));
    }

    interests = roundScore(interestSum / members.length, 4);
    availability = roundScore(availSum / members.length, 4);
    experience = roundScore(expSum / members.length, 4);
  }

  const breakdown = {
    skills: roundScore(skills, 4),
    roles: roundScore(roles, 4),
    interests,
    availability,
    experience,
  };

  return {
    compatibilityScore: weightedCompatibility(breakdown),
    breakdown,
  };
}

/**
 * Computes activity boost without altering underlying compatibility scores.
 * @param {Date|string|null|undefined} lastActiveAt
 * @param {Date} now
 * @returns {number}
 */
function computeActivityBoost(lastActiveAt, now = new Date()) {
  if (!lastActiveAt) return 0;
  const ts = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  const ageMs = now.getTime() - ts;
  if (ageMs <= ONE_DAY_MS) return 5;
  if (ageMs <= SEVEN_DAYS_MS) return 2;
  return 0;
}

/**
 * Computes repeated-view penalty capped at 12 points.
 * @param {number} viewCount
 * @returns {number}
 */
function computeRepeatedViewPenalty(viewCount = 0) {
  const safeCount = Number.isFinite(viewCount) ? Math.max(0, viewCount) : 0;
  return Math.min(safeCount, 3) * 4;
}

/**
 * Computes rankingScore separately from compatibilityScore.
 * @param {number} compatibilityScore
 * @param {{ lastActiveAt?: Date|string|null, viewCount?: number, now?: Date }} signals
 * @returns {{ rankingScore: number, adjustments: { activityBoost: number, repeatedViewPenalty: number } }}
 */
function computeRankingScore(compatibilityScore, signals = {}) {
  const activityBoost = computeActivityBoost(signals.lastActiveAt, signals.now);
  const repeatedViewPenalty = computeRepeatedViewPenalty(signals.viewCount);
  const rankingScore = roundScore(compatibilityScore + activityBoost - repeatedViewPenalty, 2);

  return {
    rankingScore,
    adjustments: {
      activityBoost,
      repeatedViewPenalty,
    },
  };
}

module.exports = {
  WEIGHTS,
  normalizeStringSet,
  jaccardSimilarity,
  normalizeAvailability,
  availabilityOverlap,
  resolveExperienceYears,
  computeExperienceScore,
  computeIndividualCompatibility,
  computeTeamCompatibility,
  computeActivityBoost,
  computeRepeatedViewPenalty,
  computeRankingScore,
};
