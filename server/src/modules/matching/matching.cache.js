'use strict';

const parsedEnvTtl = Number(process.env.DECK_CACHE_SECONDS);
const DEFAULT_TTL_MS =
  Number.isFinite(parsedEnvTtl) && parsedEnvTtl > 0 ? parsedEnvTtl * 1000 : 600 * 1000;
const DEFAULT_MAX_ENTRIES = 1000;

function decodeCursorOffset(cursor) {
  if (!cursor || typeof cursor !== 'string') return null;
  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (decoded && Number.isInteger(decoded.offset) && decoded.offset >= 0) {
      return decoded.offset;
    }
  } catch {
    return null;
  }
  return null;
}

function encodeCursorOffset(offset) {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url');
}

/**
 * Normalizes filter values into a canonical object so equivalent queries
 * produce identical cache keys regardless of property ordering.
 * @param {object} filters
 * @returns {object}
 */
function canonicalizeFilters(filters = {}) {
  const skills = Array.isArray(filters.skills)
    ? [...new Set(filters.skills.map((s) => String(s).trim().toLowerCase()).filter(Boolean))].sort()
    : [];

  const availability = Array.isArray(filters.availability)
    ? [
        ...new Set(
          filters.availability.map((a) => String(a).trim().toLowerCase()).filter(Boolean)
        ),
      ].sort()
    : [];

  const parsedMinComp = Number(filters.minCompatibility);
  const minCompatibility =
    filters.minCompatibility !== undefined &&
    filters.minCompatibility !== '' &&
    Number.isFinite(parsedMinComp)
      ? Math.min(100, Math.max(0, parsedMinComp))
      : 0;

  const parsedMinSkill = Number(filters.minSkillLevel);
  const minSkillLevel =
    filters.minSkillLevel !== undefined &&
    filters.minSkillLevel !== '' &&
    Number.isFinite(parsedMinSkill)
      ? Math.min(5, Math.max(1, parsedMinSkill))
      : 0;

  const limit = Math.min(50, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const cursorOffset = decodeCursorOffset(filters.cursor);
  const page =
    cursorOffset !== null
      ? Math.floor(cursorOffset / limit) + 1
      : Math.max(1, Number.parseInt(filters.page, 10) || 1);

  return {
    type: filters.type ? String(filters.type).trim().toLowerCase() : 'all',
    role: filters.role ? String(filters.role).trim().toLowerCase() : '',
    skills,
    availability,
    remote: filters.remote ? String(filters.remote).trim().toLowerCase() : '',
    minSkillLevel,
    minCompatibility,
    page,
    limit,
    offset: cursorOffset !== null ? cursorOffset : (page - 1) * limit,
  };
}

/**
 * Builds a deterministic cache key scoped by userId, eventId, and filters.
 * @param {{ userId: string, eventId: string, filters?: object }} params
 * @returns {string}
 */
function buildDeckCacheKey({ userId, eventId, filters = {} }) {
  const canonical = canonicalizeFilters(filters);
  return `deck:${String(userId)}:${String(eventId)}:${JSON.stringify(canonical)}`;
}

class MatchingDeckCache {
  /**
   * @param {{ ttlMs?: number, maxEntries?: number }} options
   */
  constructor({ ttlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.impressions = new Map();
  }

  get(key, now = Date.now()) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key, value, { userId, eventId, now = Date.now() } = {}) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }

    this.store.set(key, {
      value,
      userId: String(userId),
      eventId: String(eventId),
      expiresAt: now + this.ttlMs,
    });
  }

  invalidateUserEventDeck(userId, eventId) {
    const uid = String(userId);
    const eid = String(eventId);
    for (const [key, entry] of this.store.entries()) {
      if (entry.userId === uid && entry.eventId === eid) {
        this.store.delete(key);
      }
    }
  }

  invalidateUserDecks(userId) {
    const uid = String(userId);
    for (const [key, entry] of this.store.entries()) {
      if (entry.userId === uid || entry.value?.candidateIds?.includes(uid)) {
        this.store.delete(key);
      }
    }
  }

  invalidateEventDecks(eventId) {
    const eid = String(eventId);
    for (const [key, entry] of this.store.entries()) {
      if (entry.eventId === eid) {
        this.store.delete(key);
      }
    }
  }

  getViewCount(userId, eventId, targetType, targetId) {
    const key = `${String(userId)}:${String(eventId)}:${targetType}:${String(targetId)}`;
    return this.impressions.get(key) || 0;
  }

  recordImpressions(userId, eventId, items = []) {
    for (const item of items) {
      const targetType = item.targetType || String(item.type || '').toLowerCase();
      const targetId = item.id || item.target?._id;
      if (!targetType || !targetId) continue;
      const key = `${String(userId)}:${String(eventId)}:${targetType}:${String(targetId)}`;
      this.impressions.set(key, (this.impressions.get(key) || 0) + 1);
    }
  }

  clear() {
    this.store.clear();
    this.impressions.clear();
  }

  stats() {
    return {
      size: this.store.size,
      impressionKeys: this.impressions.size,
    };
  }
}

const matchingCache = new MatchingDeckCache();

module.exports = {
  MatchingDeckCache,
  matchingCache,
  canonicalizeFilters,
  buildDeckCacheKey,
  decodeCursorOffset,
  encodeCursorOffset,
};
