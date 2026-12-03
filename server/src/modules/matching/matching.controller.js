'use strict';

const matchingService = require('./matching.service');

function parseListParam(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  return items.map((s) => String(s).trim()).filter(Boolean);
}

function parseDeckQuery(query = {}) {
  const filters = {
    type: query.type ? String(query.type).trim().toLowerCase() : 'all',
    role: query.role ? String(query.role).trim() : '',
    skills: parseListParam(query.skills),
    availability: parseListParam(query.availability),
    remote: query.remote ? String(query.remote).trim().toLowerCase() : '',
    cursor: query.cursor ? String(query.cursor).trim() : '',
  };

  if (query.minSkillLevel !== undefined && query.minSkillLevel !== '') {
    const level = Number(query.minSkillLevel);
    if (!Number.isFinite(level) || level < 1 || level > 5) {
      const err = new Error('minSkillLevel must be a number between 1 and 5');
      err.statusCode = 400;
      err.status = 400;
      err.code = 'INVALID_QUERY';
      throw err;
    }
    filters.minSkillLevel = level;
  }

  if (query.minCompatibility !== undefined && query.minCompatibility !== '') {
    const min = Number(query.minCompatibility);
    if (!Number.isFinite(min) || min < 0 || min > 100) {
      const err = new Error('minCompatibility must be a number between 0 and 100');
      err.statusCode = 400;
      err.status = 400;
      err.code = 'INVALID_QUERY';
      throw err;
    }
    filters.minCompatibility = min;
  }

  if (query.page !== undefined && query.page !== '') {
    const page = Number(query.page);
    if (!Number.isInteger(page) || page < 1) {
      const err = new Error('page must be an integer >= 1');
      err.statusCode = 400;
      err.status = 400;
      err.code = 'INVALID_QUERY';
      throw err;
    }
    filters.page = page;
  }

  if (query.limit !== undefined && query.limit !== '') {
    const limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      const err = new Error('limit must be an integer between 1 and 50');
      err.statusCode = 400;
      err.status = 400;
      err.code = 'INVALID_QUERY';
      throw err;
    }
    filters.limit = limit;
  }

  return filters;
}

/**
 * Factory for the matching controller (supports dependency injection for tests).
 * @param {{ service?: object }} deps
 */
function createMatchingController({ service = matchingService } = {}) {
  return {
    /**
     * GET /api/v1/events/:id/deck
     */
    async getDeck(req, res, next) {
      try {
        const userId = req.user?._id || req.user?.id || req.user?.userId;
        if (!userId) {
          return res.status(401).json({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
          });
        }

        const eventId = req.params?.id;
        if (!eventId || !String(eventId).trim()) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_EVENT_ID', message: 'Event ID is required' },
          });
        }

        const filters = parseDeckQuery(req.query);
        const result = await service.getDeck({
          userId: String(userId),
          eventId: String(eventId),
          filters,
        });

        return res.status(200).json({
          success: true,
          data: result.items,
          meta: result.meta,
        });
      } catch (err) {
        if (typeof next === 'function') {
          return next(err);
        }
        const status = err.statusCode || 500;
        return res.status(status).json({
          success: false,
          error: {
            code: err.code || 'INTERNAL_ERROR',
            message: err.message || 'Internal server error',
          },
        });
      }
    },
  };
}

const matchingController = createMatchingController();

module.exports = {
  ...matchingController,
  createMatchingController,
  parseDeckQuery,
};
