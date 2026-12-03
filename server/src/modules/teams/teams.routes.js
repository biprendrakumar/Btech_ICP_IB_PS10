import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import validate from '../../middleware/validate.middleware.js';
import {
  createInviteSchema,
  createJoinRequestSchema,
  createTeamSchema,
  respondSchema,
  transferCaptainSchema,
} from './teams.schema.js';
import * as teamsController from './teams.controller.js';

const router = Router();

router.get('/teams', authenticate, teamsController.list);
router.post('/teams', authenticate, validate(createTeamSchema), teamsController.create);
router.get('/teams/:id', authenticate, teamsController.getById);
router.post(
  '/teams/:id/invites',
  authenticate,
  validate(createInviteSchema),
  teamsController.invite
);
router.get('/invites/me', authenticate, teamsController.listInvites);
router.post(
  '/invites/:id/respond',
  authenticate,
  validate(respondSchema),
  teamsController.respondInvite
);
router.post(
  '/teams/:id/requests',
  authenticate,
  validate(createJoinRequestSchema),
  teamsController.requestJoin
);
router.post(
  '/requests/:id/respond',
  authenticate,
  validate(respondSchema),
  teamsController.respondRequest
);
router.post('/teams/:id/leave', authenticate, teamsController.leave);
router.post(
  '/teams/:id/transfer-captain',
  authenticate,
  validate(transferCaptainSchema),
  teamsController.transferCaptain
);

export default router;
