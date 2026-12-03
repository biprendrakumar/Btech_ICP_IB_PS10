import { Router } from 'express';
import { getDeckHandler } from './deck.controller.js';

/**
 * Ensures authentication when router is mounted standalone while avoiding
 * duplicate DB lookups when mounted behind Member 2's `authenticate` in app.js.
 */
async function ensureAuth(req, res, next) {
  if (req.user) return next();
  try {
    const { authenticate } = await import('../../middleware/auth.middleware.js');
    return authenticate(req, res, next);
  } catch (err) {
    return next(err);
  }
}

export function createDeckRouter({
  router = Router(),
  auth = ensureAuth,
  handler = getDeckHandler,
} = {}) {
  router.get('/:id/deck', auth, handler);
  return router;
}

const deckRouter = createDeckRouter();

export default deckRouter;
