import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';

import env from './config/env.js';
import { authenticate } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import mongoSanitizeMiddleware from './middleware/mongoSanitize.middleware.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import eventsRoutes from './modules/events/events.routes.js';
import organiserRoutes from './modules/organiser/organiser.routes.js';
import * as profileController from './modules/profile/profile.controller.js';
import profileRoutes from './modules/profile/profile.routes.js';
import safetyRoutes from './modules/safety/safety.routes.js';
import swipesRoutes from './modules/swipes/swipes.routes.js';
import teamsRoutes from './modules/teams/teams.routes.js';
import { sendSuccess } from './utils/apiResponse.js';

// Optionally load Member 1 (matching) and Member 3 (chat) routers when present
const matchingRouter = await import('./modules/matching/deck.routes.js')
  .then((m) => m.default || null)
  .catch(() => null);

const chatRouter = await import('./modules/chat/chat.routes.js')
  .then((m) => m.default || null)
  .catch(() => null);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(mongoSanitizeMiddleware);
  app.use('/api/v1', apiLimiter);

  app.get('/api/v1/health', (req, res) => {
    return sendSuccess(res, 200, { status: 'ok', timestamp: new Date().toISOString() }, 'TeamUp API healthy');
  });

  const skillsRouter = Router();
  skillsRouter.get('/', authenticate, profileController.getSkills);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/profile', profileRoutes);
  app.use('/api/v1/skills', skillsRouter);
  app.use('/api/v1/events', eventsRoutes);

  if (matchingRouter) {
    app.use('/api/v1/events', authenticate, matchingRouter);
  }

  app.use('/api/v1', swipesRoutes);
  app.use('/api/v1', teamsRoutes);
  app.use('/api/v1', safetyRoutes);

  if (chatRouter) {
    app.use('/api/v1', chatRouter);
  }

  app.use('/api/v1/org', organiserRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
