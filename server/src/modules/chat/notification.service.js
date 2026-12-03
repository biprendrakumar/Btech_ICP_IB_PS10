import { getIO, userRoom } from '../../realtime/socket.js';

export async function emitToUsers(userIds, eventName, payload) {
  if (!Array.isArray(userIds)) {
    throw new TypeError('emitToUsers requires an array of user IDs');
  }
  if (typeof eventName !== 'string' || eventName.trim() === '') {
    throw new TypeError('emitToUsers requires a non-empty event name');
  }

  const rooms = new Set(
    userIds.map((userId) => {
      if (userId === null || userId === undefined || String(userId).trim() === '') {
        throw new TypeError('emitToUsers received an invalid user ID');
      }
      return userRoom(String(userId));
    })
  );
  if (rooms.size === 0) return 0;

  const io = getIO();
  if (!io) return 0;

  for (const room of rooms) {
    io.to(room).emit(eventName, payload);
  }
  return rooms.size;
}

export default {
  emitToUsers,
};
