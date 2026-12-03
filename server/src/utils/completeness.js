/**
 * Calculate profile completeness percentage (0..100) consistently across registration and profile updates.
 */
export function calculateProfileCompleteness(user) {
  if (!user || typeof user !== 'object') return 0;

  let score = 0;

  if (typeof user.name === 'string' && user.name.trim().length >= 2) score += 10;
  if (typeof user.headline === 'string' && user.headline.trim().length >= 5) score += 10;
  if (Array.isArray(user.skills) && user.skills.length >= 1) score += 15;
  if (Array.isArray(user.roles) && user.roles.length >= 1) score += 15;
  if (Array.isArray(user.lookingForRoles) && user.lookingForRoles.length >= 1) score += 10;
  if (Array.isArray(user.interests) && user.interests.length >= 1) score += 10;

  const slots = Array.isArray(user.availability)
    ? user.availability
    : Array.isArray(user.availability?.slots)
      ? user.availability.slots
      : [];
  if (slots.length >= 1) score += 10;

  if (Number.isFinite(Number(user.experienceLevel)) && Number(user.experienceLevel) >= 1) score += 10;
  if ((typeof user.college === 'string' && user.college.trim()) || (typeof user.city === 'string' && user.city.trim())) {
    score += 5;
  }

  const links = user.links || {};
  if (links.github || links.linkedin || links.portfolio) {
    score += 5;
  }

  return Math.min(100, score);
}

export default calculateProfileCompleteness;
