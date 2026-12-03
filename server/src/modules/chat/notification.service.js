import { getIO, userRoom } from '../../realtime/socket.js';

export async function emitToUsers(userIds = [], eventName, payload) {
  const io = getIO();
  if (!io) return;

  for (const uid of userIds) {
    if (!uid) continue;
    io.to(userRoom(String(uid))).emit(eventName, payload);
  }
}

export default {
  emitToUsers,
};
