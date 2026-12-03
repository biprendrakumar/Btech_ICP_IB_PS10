import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { sensitiveLimiter } from '../../middleware/rateLimit.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import { createSwipeSchema, undoSwipeSchema } from './swipes.schema.js';
import * as swipesController from './swipes.controller.js';

const router = Router();

router.post(
  '/events/:id/swipes',
  authenticate,
  sensitiveLimiter,
  validate(createSwipeSchema),
  swipesController.createSwipe
);

router.post(
  '/swipes/undo',
  authenticate,
  sensitiveLimiter,
  validate(undoSwipeSchema),
  swipesController.undoSwipe
);

export default router;
