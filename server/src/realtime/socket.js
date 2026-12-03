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

const RATE_LIMITS = Object.freeze({
  message: { limit: 20, windowMs: 10_000 },
  typing: { limit: 30, windowMs: 10_000 },
  read: { limit: 20, windowMs: 10_000 },
});

function isPayloadObject(payload) {
  return payload !== null && typeof payload === 'object' && !Array.isArray(payload);
}

function consumeRateLimit(rateLimitsByUser, userId, action) {
  const { limit, windowMs } = RATE_LIMITS[action];
  const now = Date.now();
  let actionWindows = rateLimitsByUser.get(userId);
  if (!actionWindows) {
    actionWindows = new Map();
    rateLimitsByUser.set(userId, actionWindows);
  }

  let window = actionWindows.get(action);
  if (!window || now - window.startedAt >= windowMs) {
    window = { startedAt: now, count: 0 };
    actionWindows.set(action, window);
  }
  if (window.count >= limit) return false;
  window.count += 1;
  return true;
}

function sendEventError(socket, ack, err, fallbackMessage) {
  const code =
    typeof err?.code === 'string' && /^[A-Z0-9_]+$/.test(err.code) ? err.code : 'CHAT_ERROR';
  const message =
    Number.isInteger(err?.status) && err.status < 500 && typeof err.message === 'string'
      ? err.message
      : fallbackMessage;
  const error = { code, message };
  socket.emit('chat:error', error);
  if (typeof ack === 'function') ack({ success: false, error });
}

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
  const activeSocketsByUser = new Map();
  const rateLimitsByUser = new Map();
  httpServer.once('close', () => {
    if (ioInstance === io) ioInstance = null;
    activeSocketsByUser.clear();
    rateLimitsByUser.clear();
  });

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

    activeSocketsByUser.set(userId, (activeSocketsByUser.get(userId) || 0) + 1);
    socket.once('disconnect', () => {
      const activeCount = (activeSocketsByUser.get(userId) || 1) - 1;
      if (activeCount > 0) {
        activeSocketsByUser.set(userId, activeCount);
      } else {
        activeSocketsByUser.delete(userId);
        rateLimitsByUser.delete(userId);
      }
    });

    socket.on('chat:message', async (payload = {}, ack) => {
      try {
        if (!consumeRateLimit(rateLimitsByUser, userId, 'message')) {
          sendEventError(
            socket,
            ack,
            { code: 'RATE_LIMITED', status: 429 },
            'Sending messages too quickly'
          );
          return;
        }
        if (!isPayloadObject(payload)) {
          sendEventError(
            socket,
            ack,
            { code: 'VALIDATION_ERROR', status: 400 },
            'Invalid message payload'
          );
          return;
        }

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
        sendEventError(socket, ack, err, 'Unable to send message');
      }
    });

    socket.on('chat:typing', async (payload = {}, ack) => {
      try {
        if (!consumeRateLimit(rateLimitsByUser, userId, 'typing')) {
          sendEventError(
            socket,
            ack,
            { code: 'RATE_LIMITED', status: 429 },
            'Typing updates sent too quickly'
          );
          return;
        }
        const isTyping = payload?.isTyping === undefined ? true : payload.isTyping;
        if (
          !isPayloadObject(payload) ||
          typeof payload.matchId !== 'string' ||
          typeof isTyping !== 'boolean'
        ) {
          sendEventError(
            socket,
            ack,
            { code: 'VALIDATION_ERROR', status: 400 },
            'Invalid typing payload'
          );
          return;
        }

        const { matchId } = payload;
        const { peerId } = await assertAuthorizedMatch(userId, matchId);
        io.to(userRoom(peerId)).emit('chat:typing', {
          matchId: String(matchId),
          userId,
          isTyping,
        });
        if (typeof ack === 'function') {
          ack({ success: true, data: { matchId: String(matchId), isTyping } });
        }
      } catch (err) {
        sendEventError(socket, ack, err, 'Unable to update typing status');
      }
    });

    socket.on('chat:read', async (payload = {}, ack) => {
      try {
        if (!consumeRateLimit(rateLimitsByUser, userId, 'read')) {
          sendEventError(
            socket,
            ack,
            { code: 'RATE_LIMITED', status: 429 },
            'Read receipts sent too quickly'
          );
          return;
        }
        if (
          !isPayloadObject(payload) ||
          typeof payload.matchId !== 'string' ||
          (payload.upToMessageId !== undefined &&
            payload.upToMessageId !== null &&
            typeof payload.upToMessageId !== 'string')
        ) {
          sendEventError(
            socket,
            ack,
            { code: 'VALIDATION_ERROR', status: 400 },
            'Invalid read receipt payload'
          );
          return;
        }

        const { matchId, upToMessageId } = payload;
        const result = await markMatchMessagesRead({
          userId,
          matchId,
          upToMessageId,
        });
        io.to(userRoom(result.peerId)).emit('chat:read', {
          matchId: String(matchId),
          upToMessageId: upToMessageId || null,
          readerId: userId,
        });
        if (typeof ack === 'function') {
          ack({
            success: true,
            data: { matchId: result.matchId, upToMessageId: result.upToMessageId },
          });
        }
      } catch (err) {
        sendEventError(socket, ack, err, 'Unable to mark messages read');
      }
    });
  });

  return io;
}
