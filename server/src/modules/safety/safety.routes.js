import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.middleware.js';
import { sensitiveLimiter } from '../../middleware/rateLimit.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import { banUserSchema, createBlockSchema, createReportSchema } from './safety.schema.js';
import * as safetyController from './safety.controller.js';

const router = Router();

router.post(
  '/reports',
  authenticate,
  sensitiveLimiter,
  validate(createReportSchema),
  safetyController.createReport
);

router.post(
  '/blocks',
  authenticate,
  sensitiveLimiter,
  validate(createBlockSchema),
  safetyController.createBlock
);

router.get('/blocks', authenticate, safetyController.listBlocks);
router.delete('/blocks/:targetId', authenticate, safetyController.removeBlock);

router.get('/admin/reports', authenticate, requireRole('ADMIN'), safetyController.listReports);
router.patch(
  '/admin/reports/:id',
  authenticate,
  requireRole('ADMIN'),
  safetyController.updateReport
);
router.get(
  '/admin/organisers/pending',
  authenticate,
  requireRole('ADMIN'),
  safetyController.listPendingOrganisers
);
router.post('/admin/skills', authenticate, requireRole('ADMIN'), safetyController.createSkill);
router.patch('/admin/skills/:id', authenticate, requireRole('ADMIN'), safetyController.updateSkill);
router.patch(
  '/admin/users/:id/ban',
  authenticate,
  requireRole('ADMIN'),
  validate(banUserSchema),
  safetyController.banUser
);

export default router;
