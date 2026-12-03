import { Server } from 'socket.io';
import {
  assertAuthorizedMatch,
  markMatchMessagesRead,
  persistMessage,
} from '../modules/chat/chat.service.js';
import env from '../config/env.js';

const defaultGetUserId = (claims) => claims?.sub ?? claims?.userId ?? claims?.id;

export const userRoom = (userId) => `user:${userId}`;

let ioInstance = null;

export function getIO() {
  return ioInstance;
}

/**
 * verifyToken must be the shared JWT verifier and return claims containing a user ID.
 */
export function initializeSocket(
  httpServer,
  { verifyToken, getUserId = defaultGetUserId, socketOptions } = {}
) {
  if (typeof verifyToken !== 'function') {
    throw new TypeError('initializeSocket requires the shared verifyToken function');
  }

  const { cors: customCors, ...customOptions } = socketOptions || {};
  const io = new Server(httpServer, {
    ...customOptions,
    cors: {
      ...customCors,
      origin: env.CLIENT_URL,
      credentials: true,
    },
  });
  ioInstance = io;

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || token.trim() === '') {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const claims = await verifyToken(token);
      const userId = getUserId(claims);
      if (
        (typeof userId !== 'string' && typeof userId !== 'number') ||
        String(userId).trim() === ''
      ) {
        next(new Error('Authentication failed'));
        return;
      }

      socket.data.userId = String(userId);
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    socket.join(userRoom(userId));

    const msgTimestamps = [];

    socket.on('chat:message', async (payload = {}, ack) => {
      try {
        const now = Date.now();
        while (msgTimestamps.length > 0 && now - msgTimestamps[0] > 10_000) {
          msgTimestamps.shift();
        }
        if (msgTimestamps.length >= 20) {
          const errPayload = { code: 'RATE_LIMITED', message: 'Sending messages too quickly' };
          socket.emit('chat:error', errPayload);
          if (typeof ack === 'function') ack({ success: false, error: errPayload });
          return;
        }
        msgTimestamps.push(now);

        const { matchId, text, clientId } = payload;
        const { message, peerId, isDuplicate } = await persistMessage({
          userId,
          matchId,
          text,
          clientId,
        });

        if (!isDuplicate) {
          io.to(userRoom(userId)).to(userRoom(peerId)).emit('chat:message', {
            matchId: String(matchId),
            message,
          });
        } else {
          socket.emit('chat:message', { matchId: String(matchId), message });
        }

        if (typeof ack === 'function') {
          ack({ success: true, data: { message, isDuplicate } });
        }
      } catch (err) {
        const errPayload = {
          code: err?.code || 'CHAT_ERROR',
          message: err?.message || 'Unable to send message',
        };
        socket.emit('chat:error', errPayload);
        if (typeof ack === 'function') ack({ success: false, error: errPayload });
      }
    });

    socket.on('chat:typing', async (payload = {}) => {
      try {
        const { matchId } = payload;
        if (!matchId) return;
        const { peerId } = await assertAuthorizedMatch(userId, matchId);
        io.to(userRoom(peerId)).emit('chat:typing', {
          matchId: String(matchId),
          userId,
        });
      } catch {
        // Ignore unauthorized typing probes silently
      }
    });

    socket.on('chat:read', async (payload = {}, ack) => {
      try {
        const { matchId, upToMessageId } = payload;
        if (!matchId) return;
        const { peerId } = await markMatchMessagesRead({
          userId,
          matchId,
          upToMessageId,
        });
        io.to(userRoom(peerId)).emit('chat:read', {
          matchId: String(matchId),
          upToMessageId: upToMessageId || null,
          readerId: userId,
        });
        if (typeof ack === 'function') ack({ success: true });
      } catch (err) {
        if (typeof ack === 'function') {
          ack({
            success: false,
            error: { code: err?.code || 'CHAT_ERROR', message: err?.message || 'Failed to mark read' },
          });
        }
      }
    });
  });

  return io;
}
