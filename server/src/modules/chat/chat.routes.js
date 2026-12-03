import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { sensitiveLimiter } from '../../middleware/rateLimit.middleware.js';
import * as chatController from './chat.controller.js';

const router = Router();

router.get('/matches', authenticate, chatController.getMatches);
router.get('/matches/:id/messages', authenticate, chatController.getMessages);
router.post('/matches/:id/messages', authenticate, sensitiveLimiter, chatController.postMessage);
router.get('/notifications', authenticate, chatController.getNotifications);
router.patch('/notifications/read', authenticate, chatController.markRead);

export default router;
