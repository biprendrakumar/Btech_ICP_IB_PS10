import { Router } from 'express';
import { authenticate, requireApprovedOrganiser } from '../../middleware/auth.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import { createEventSchema } from './events.schema.js';
import * as eventsController from './events.controller.js';

const router = Router();

router.get('/', authenticate, eventsController.list);
router.get('/:id', authenticate, eventsController.getById);
router.post(
  '/',
  authenticate,
  requireApprovedOrganiser,
  validate(createEventSchema),
  eventsController.create
);
router.post('/:id/join', authenticate, eventsController.join);
router.post('/:id/leave', authenticate, eventsController.leave);

export default router;
