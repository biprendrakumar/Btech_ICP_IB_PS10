'use strict';

const DEFAULT_TTL_MS = 60 * 1000;
const DEFAULT_MAX_ENTRIES = 1000;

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

  const parsedMin = Number(filters.minCompatibility);
  const minCompatibility =
    filters.minCompatibility !== undefined &&
    filters.minCompatibility !== '' &&
    Number.isFinite(parsedMin)
      ? Math.min(100, Math.max(0, parsedMin))
      : 0;

  return {
    type: filters.type ? String(filters.type).trim().toLowerCase() : 'user',
    role: filters.role ? String(filters.role).trim().toLowerCase() : '',
    skills,
    minCompatibility,
    page: Math.max(1, Number.parseInt(filters.page, 10) || 1),
    limit: Math.min(50, Math.max(1, Number.parseInt(filters.limit, 10) || 10)),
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
    // Refresh insertion order for basic LRU eviction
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

  /**
   * Invalidates all cached decks for a specific (userId, eventId) pair.
   * Call after swipes, swipe undo, or team membership changes.
   */
  invalidateUserEventDeck(userId, eventId) {
    const uid = String(userId);
    const eid = String(eventId);
    for (const [key, entry] of this.store.entries()) {
      if (entry.userId === uid && entry.eventId === eid) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Invalidates all cached decks involving a user (as viewer or candidate scope).
   * Call after profile updates or user blocks.
   */
  invalidateUserDecks(userId) {
    const uid = String(userId);
    for (const [key, entry] of this.store.entries()) {
      if (entry.userId === uid || entry.value?.candidateIds?.includes(uid)) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Invalidates all cached decks for an event.
   * Call after event approval or team roster updates.
   */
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

  recordImpressions(userId, eventId, targetType, targetIds) {
    for (const targetId of targetIds) {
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
};
