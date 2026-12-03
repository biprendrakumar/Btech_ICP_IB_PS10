import { Router } from 'express';
import { authenticate, requireApprovedOrganiser } from '../../middleware/auth.middleware.js';
import * as organiserController from './organiser.controller.js';

const router = Router();

router.get('/events/:id/stats', authenticate, requireApprovedOrganiser, organiserController.stats);
router.get(
  '/events/:id/export.csv',
  authenticate,
  requireApprovedOrganiser,
  organiserController.exportCsv
);
router.post(
  '/events/:id/announcements',
  authenticate,
  requireApprovedOrganiser,
  organiserController.announce
);

export default router;
