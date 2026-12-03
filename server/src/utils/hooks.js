/**
 * Safe cross-module integration hooks for Member 1 (matching cache invalidation)
 * and Member 3 (realtime socket + notification delivery).
 * All hooks degrade gracefully if sibling modules are not yet merged.
 */

let matchingServicePromise = null;
let notificationServicePromise = null;
let socketModulePromise = null;

async function getMatchingService() {
  if (!matchingServicePromise) {
    matchingServicePromise = import('../modules/matching/deck.service.js')
      .then((mod) => mod.default || mod)
      .catch(() => null);
  }
  return matchingServicePromise;
}

async function getNotificationService() {
  if (!notificationServicePromise) {
    notificationServicePromise = import('../modules/chat/notification.service.js')
      .then((mod) => mod.default || mod)
      .catch(() => null);
  }
  return notificationServicePromise;
}

async function getSocketModule() {
  if (!socketModulePromise) {
    socketModulePromise = import('../realtime/socket.js')
      .then((mod) => mod)
      .catch(() => null);
  }
  return socketModulePromise;
}

export async function triggerMatchingInvalidation(methodName, ...args) {
  try {
    const matching = await getMatchingService();
    if (matching && typeof matching[methodName] === 'function') {
      await matching[methodName](...args);
    }
  } catch {
    // Non-fatal if matching module is absent or cache unavailable
  }
}

export async function triggerRealtimeEvent(eventName, userIds, payload) {
  try {
    const notifSvc = await getNotificationService();
    if (notifSvc && typeof notifSvc.emitToUsers === 'function') {
      await notifSvc.emitToUsers(userIds, eventName, payload);
      return;
    }

    const socketMod = await getSocketModule();
    const io = socketMod?.getIO?.();
    if (io) {
      for (const uid of userIds) {
        io.to(`user:${String(uid)}`).emit(eventName, payload);
      }
    }
  } catch {
    // Non-fatal if realtime module is absent
  }
}
