import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import { updateProfileSchema } from './profile.schema.js';
import * as profileController from './profile.controller.js';

const router = Router();

router.get('/me', authenticate, profileController.getMe);
router.put('/me', authenticate, validate(updateProfileSchema), profileController.updateMe);
router.get('/:id', authenticate, profileController.getById);

export default router;
