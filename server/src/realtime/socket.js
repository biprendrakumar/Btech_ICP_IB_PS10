import { Server } from "socket.io";

const defaultGetUserId = (claims) => claims?.sub ?? claims?.userId ?? claims?.id;

export const userRoom = (userId) => `user:${userId}`;

/**
 * verifyToken must be the shared JWT verifier and return claims containing a user ID.
 */
export function initializeSocket(
  httpServer,
  { verifyToken, getUserId = defaultGetUserId, socketOptions } = {},
) {
  if (typeof verifyToken !== "function") {
    throw new TypeError("initializeSocket requires the shared verifyToken function");
  }

  const io = new Server(httpServer, socketOptions);

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || token.trim() === "") {
      next(new Error("Authentication required"));
      return;
    }

    try {
      const claims = await verifyToken(token);
      const userId = getUserId(claims);
      if (
        (typeof userId !== "string" && typeof userId !== "number") ||
        String(userId).trim() === ""
      ) {
        next(new Error("Authentication failed"));
        return;
      }

      socket.data.userId = String(userId);
      next();
    } catch {
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(userRoom(socket.data.userId));
  });

  return io;
}
