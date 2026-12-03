import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.middleware.js';
import { authLimiter } from '../../middleware/rateLimit.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import { loginSchema, organiserApprovalSchema, registerSchema } from './auth.schema.js';
import * as authController from './auth.controller.js';

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), authController.register);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.patch(
  '/organisers/:id/approval',
  authenticate,
  requireRole('ADMIN'),
  validate(organiserApprovalSchema),
  authController.setOrganiserApproval
);

export default router;
