import http from 'http';
import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import env from './config/env.js';

let serverInstance = null;

export async function startServer() {
  await connectDB();

  const httpServer = http.createServer(app);

  // Initialize Member 3's Socket.IO server exactly once if merged
  try {
    const socketMod = await import('./realtime/socket.js');
    if (typeof socketMod.initializeSocket === 'function') {
      socketMod.initializeSocket(httpServer);
    }
  } catch {
    // Realtime module not yet present or skipped
  }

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
