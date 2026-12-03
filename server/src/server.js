import http from 'http';
import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import env from './config/env.js';
import { authenticateToken } from './middleware/auth.middleware.js';
import { initializeSocket } from './realtime/socket.js';

let serverInstance = null;

export async function startServer() {
  await connectDB();

  const httpServer = http.createServer(app);

  initializeSocket(httpServer, {
    verifyToken: async (token) => {
      const { user, tokenPayload } = await authenticateToken(token);
      return { ...tokenPayload, id: String(user._id) };
    },
    socketOptions: {
      cors: {
        origin: env.CLIENT_URL,
        credentials: true,
      },
    },
  });

  await new Promise((resolve) => {
    serverInstance = httpServer.listen(env.PORT, () => {
      console.log(`TeamUp server listening on port ${env.PORT} (${env.NODE_ENV})`);
      resolve();
    });
  });

  return serverInstance;
}

async function shutdown() {
  if (serverInstance) {
    await new Promise((resolve) => serverInstance.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  startServer().catch((err) => {
    console.error('Failed to start TeamUp server:', err.message);
    process.exit(1);
  });
}
