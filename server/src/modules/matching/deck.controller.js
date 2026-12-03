import * as deckService from './deck.service.js';

function parseListParam(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  return items.map((s) => String(s).trim()).filter(Boolean);
}

function makeQueryError(message) {
  const err = new Error(message);
  err.status = 400;
  err.statusCode = 400;
  err.code = 'VALIDATION_ERROR';
  return err;
}

export function parseDeckQuery(query = {}) {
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
      throw makeQueryError('minSkillLevel must be a number between 1 and 5');
    }
    filters.minSkillLevel = level;
  }

  if (query.minCompatibility !== undefined && query.minCompatibility !== '') {
    const min = Number(query.minCompatibility);
    if (!Number.isFinite(min) || min < 0 || min > 100) {
      throw makeQueryError('minCompatibility must be a number between 0 and 100');
    }
    filters.minCompatibility = min;
  }

  if (query.page !== undefined && query.page !== '') {
    const page = Number(query.page);
    if (!Number.isInteger(page) || page < 1) {
      throw makeQueryError('page must be an integer >= 1');
    }
    filters.page = page;
  }

  if (query.limit !== undefined && query.limit !== '') {
    const limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw makeQueryError('limit must be an integer between 1 and 50');
    }
    filters.limit = limit;
  }

  return filters;
}

export function createDeckController({ service = deckService } = {}) {
  return {
    async getDeck(req, res, next) {
      try {
        const userId = req.user?._id || req.user?.id || req.user?.userId;
        if (!userId) {
          return res.status(401).json({
            success: false,
            error: { code: 'UNAUTHENTICATED', message: 'Authentication required', details: [] },
          });
        }

        const eventId = req.params?.id;
        if (!eventId || !String(eventId).trim()) {
          return res.status(400).json({
            success: false,
            error: { code: 'VALIDATION_ERROR', message: 'Event ID is required', details: [] },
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
          data: {
            items: result.items,
            ...result.meta,
          },
          meta: result.meta,
          message: 'Deck fetched successfully',
        });
      } catch (err) {
        if (typeof next === 'function') {
          return next(err);
        }
        const status = err.status || err.statusCode || 500;
        return res.status(status).json({
          success: false,
          error: {
            code: err.code || 'INTERNAL_ERROR',
            message: err.message || 'Internal server error',
            details: [],
          },
        });
      }
    },
  };
}

const defaultController = createDeckController();

export const getDeckHandler = defaultController.getDeck;
export default defaultController;
