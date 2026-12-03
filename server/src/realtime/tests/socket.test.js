import assert from "node:assert/strict";
import { createServer } from "node:http";
import { afterEach, test } from "node:test";
import { io as createClient } from "socket.io-client";
import { getIO, initializeSocket, userRoom } from "../socket.js";
import { emitToUsers } from "../../modules/chat/notification.service.js";
import env from "../../config/env.js";

const clients = new Set();
let httpServer;
let socketServer;

async function startSocketServer(verifyToken, socketOptions) {
  httpServer = createServer();
  socketServer = initializeSocket(httpServer, { verifyToken, socketOptions });
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  return `http://127.0.0.1:${port}`;
}

function connect(url, token) {
  const client = createClient(url, {
    auth: token === undefined ? {} : { token },
    reconnection: false,
    timeout: 1000,
  });
  clients.add(client);
  return client;
}

function waitFor(client, event) {
  return new Promise((resolve, reject) => {
    client.once(event, resolve);
    client.once("connect_error", reject);
  });
}

afterEach(async () => {
  for (const client of clients) client.disconnect();
  clients.clear();
  if (socketServer) {
    await new Promise((resolve) => socketServer.close(resolve));
    socketServer = undefined;
    httpServer = undefined;
  }
});

test("requires the shared JWT verifier", () => {
  assert.throws(
    () => initializeSocket(createServer()),
    /requires the shared verifyToken function/,
  );
});

test("uses CLIENT_URL and credentialed CORS even when socket options request a wildcard", async () => {
  await startSocketServer(async () => ({ sub: "user-1" }), {
    cors: { origin: "*", credentials: false },
  });

  assert.equal(socketServer.opts.cors.origin, env.CLIENT_URL);
  assert.equal(socketServer.opts.cors.credentials, true);
});

test("clears the notification emitter when the HTTP server closes", async () => {
  await startSocketServer(async () => ({ sub: "user-1" }));
  const activeServer = socketServer;
  await new Promise((resolve) => activeServer.close(resolve));
  socketServer = undefined;
  httpServer = undefined;

  assert.equal(getIO(), null);
  assert.equal(await emitToUsers(["user-1"], "notify", { title: "Offline" }), 0);
});

test("rejects sockets without a token", async () => {
  const url = await startSocketServer(async () => ({ sub: "user-1" }));
  const client = connect(url);

  await assert.rejects(waitFor(client, "connect"), /Authentication required/);
});

test("rejects tokens rejected by the shared verifier", async () => {
  const url = await startSocketServer(async () => {
    throw new Error("invalid token");
  });
  const client = connect(url, "invalid");

  await assert.rejects(waitFor(client, "connect"), /Authentication failed/);
});

test("rejects expired tokens rejected by the shared verifier", async () => {
  const url = await startSocketServer(async () => {
    throw new Error("token expired");
  });
  const client = connect(url, "expired");

  await assert.rejects(waitFor(client, "connect"), /Authentication failed/);
});

for (const [claim, userId] of [
  ["sub", "subject-user"],
  ["userId", "user-id-user"],
  ["id", "id-user"],
]) {
  test(`uses the ${claim} claim for the authenticated user room`, async () => {
    const url = await startSocketServer(async () => ({ [claim]: userId }));
    const client = connect(url, "valid");

    await waitFor(client, "connect");

    const sockets = await socketServer.in(userRoom(userId)).fetchSockets();
    assert.equal(sockets.length, 1);
    assert.equal(sockets[0].data.userId, userId);
  });
}

test("authenticates users and places multiple connections in their user room", async () => {
  const url = await startSocketServer(async (token) => ({ sub: token }));
  const first = connect(url, "user-1");
  const second = connect(url, "user-1");

  await Promise.all([waitFor(first, "connect"), waitFor(second, "connect")]);

  let sockets = await socketServer.in(userRoom("user-1")).fetchSockets();
  assert.equal(sockets.length, 2);
  assert.ok(sockets.every((socket) => socket.data.userId === "user-1"));

  const firstServerSocket = socketServer.sockets.sockets.get(first.id);
  const disconnected = new Promise((resolve) =>
    firstServerSocket.once("disconnect", resolve),
  );
  first.disconnect();
  await disconnected;
  sockets = await socketServer.in(userRoom("user-1")).fetchSockets();
  assert.equal(sockets.length, 1);

  const reconnected = connect(url, "user-1");
  await waitFor(reconnected, "connect");
  sockets = await socketServer.in(userRoom("user-1")).fetchSockets();
  assert.equal(sockets.length, 2);
});
