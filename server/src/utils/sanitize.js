/**
 * Recursively strip MongoDB operator keys (`$...`, keys containing `.`) to guard against NoSQL injection.
 */
export function stripMongoOperators(value) {
  if (Array.isArray(value)) {
    return value.map(stripMongoOperators);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      clean[k] = stripMongoOperators(v);
    }
    return clean;
  }
  return value;
}

/**
 * Format a user profile safely, hiding passwordHash and optionally hiding contact links/email
 * unless `includePrivate` (self or matched user) is true.
 */
export function formatUserProfile(userDoc, { includePrivate = false, includeSelfEmail = false } = {}) {
  if (!userDoc) return null;
  const u = typeof userDoc.toObject === 'function' ? userDoc.toObject() : userDoc;

  const base = {
    id: String(u._id || u.id),
    _id: String(u._id || u.id),
    name: u.name,
    role: u.role,
    organiserStatus: u.organiserStatus || 'NONE',
    username: u.username || null,
    photoUrl: u.photoUrl || null,
    headline: u.headline || '',
    bio: u.bio || '',
    skills: Array.isArray(u.skills) ? u.skills : [],
    roles: Array.isArray(u.roles) ? u.roles : [],
    lookingForRoles: Array.isArray(u.lookingForRoles) ? u.lookingForRoles : [],
    interests: Array.isArray(u.interests) ? u.interests : [],
    availability: u.availability || { slots: [], mode: 'FLEXIBLE' },
    experienceLevel: u.experienceLevel ?? null,
    college: u.college || null,
    city: u.city || null,
    completeness: u.completeness ?? 0,
    isBanned: Boolean(u.isBanned),
    lastActiveAt: u.lastActiveAt || u.updatedAt || null,
    createdAt: u.createdAt || null,
    updatedAt: u.updatedAt || null,
  };

  if (includeSelfEmail) {
    base.email = u.email;
  }

  if (includePrivate) {
    base.links = u.links || { github: '', linkedin: '', portfolio: '' };
  }

  return base;
}

export function isValidObjectIdString(val) {
  return typeof val === 'string' && /^[0-9a-fA-F]{24}$/.test(val);
}
