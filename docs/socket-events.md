# Socket.IO event contract

The realtime endpoint is attached to the backend HTTP server. The server reads
`CLIENT_URL` from `server/src/config/env.js` for Socket.IO CORS and enables
credentials. Credentials do not replace authentication.

## Handshake authentication

- **Direction:** client → server, during the Socket.IO handshake.
- **Payload schema:** `auth: { token: string }`, where `token` is the access
  JWT returned by the authentication API.
- **Authentication:** required. The server integration must pass the shared
  `authenticateToken` verifier, which validates the JWT and checks revocation,
  token version, account existence, and ban status.
- **Authorization:** the verified subject determines `socket.data.userId` and
  membership in the private `user:<userId>` room. Client-supplied user IDs are
  never used as identity.
- **Validation:** missing, malformed, expired, revoked, or otherwise invalid
  credentials reject the connection with a generic `connect_error`.
- **Acknowledgement:** Socket.IO `connect` on success; `connect_error` on
  failure.
- **Error behavior:** failure details are not returned to the client.
- **Example:**

  ```js
  io(SOCKET_URL, { auth: { token: accessToken } });
  ```

If Member 2's `server.js` integration is absent, its one-line equivalent is:

```js
initializeSocket(httpServer, { verifyToken: async (token) => (await authenticateToken(token)).tokenPayload });
```

The existing application already supplies this verifier and the CORS options.
The chat router is mounted at the `/api/v1` prefix with
`app.use('/api/v1', chatRouter)` in `server/src/app.js`; no app entrypoint
change is required on the current branch.

## Event contracts

All server-to-client events below are delivered only through authenticated
user rooms. Chat action acknowledgements use
`{ success: true, data }` or `{ success: false, error: { code, message } }`.
An invalid or unauthorized chat action is reported to its sender (including
through `chat:error` where supported); it is never broadcast to the other
participant.

### `match:new`

- **Direction:** server → matched user.
- **Payload schema:** `{ matchId: string, eventId: string, user: object }`.
  `user` is the other matched user's public profile DTO.
- **Authentication:** recipient must have an authenticated socket.
- **Authorization:** emitted by the matching service to each member of the
  newly-created match only.
- **Validation:** match creation and recipient selection are validated by the
  matching service before emission.
- **Acknowledgement:** none; server notification.
- **Error behavior:** no delivery if the recipient has no connected sockets.
- **Example:**

  ```json
  {
    "matchId": "507f1f77bcf86cd799439099",
    "eventId": "507f1f77bcf86cd799439021",
    "user": { "_id": "507f1f77bcf86cd799439012", "name": "Sara" }
  }
  ```

### `chat:message`

- **Direction:** client → server; server → the sender's authenticated
  connections and the authorized match partner.
- **Payload schema:** `{ matchId: string, text: string, clientId: string }`.
  `matchId` is a MongoDB ObjectId string; trimmed `text` is 1–2000 characters;
  `clientId` is a non-empty idempotency key (at most 128 characters).
- **Authentication:** required.
- **Authorization:** the authenticated user must be a non-banned participant
  of the unblocked match, and there must be no block between its participants.
- **Validation:** payload fields and match authorization are checked before
  persistence. The sender identity is taken only from the verified socket.
- **Acknowledgement:** `{ success: true, data: { message, isDuplicate } }`.
- **Error behavior:** invalid, unauthorized, blocked, or rate-limited actions
  return a failure acknowledgement and a sender-only `chat:error`. Messages
  are persisted before they are broadcast. Repeated `(matchId, sender,
  clientId)` requests return the existing message and are not rebroadcast.
- **Example:**

  ```json
  {
    "matchId": "507f1f77bcf86cd799439099",
    "text": "Hi Sara!",
    "clientId": "4b276eb3-99e9-4bf1-9fd8-167baac00217"
  }
  ```

### `chat:typing`

- **Direction:** client → server; server → the other authorized match
  participant.
- **Payload schema:** `{ matchId: string, isTyping?: boolean }`. `matchId` is
  a MongoDB ObjectId string. For compatibility with existing clients, omitted
  `isTyping` means `true`; if supplied it must be a boolean.
- **Authentication:** required.
- **Authorization:** the authenticated user must be a participant of the
  unblocked match with no block between participants.
- **Validation:** invalid payloads, match IDs, and unauthorized matches are
  rejected. The sender does not receive its own typing event.
- **Acknowledgement:** `{ success: true }` or a failure acknowledgement when
  the caller supplies an acknowledgement callback.
- **Error behavior:** failures are sent only to the requesting socket. Typing
  updates are rate-limited per authenticated user.
- **Example:**

  ```json
  { "matchId": "507f1f77bcf86cd799439099", "isTyping": true }
  ```

### `chat:read`

- **Direction:** client → server; server → the other authorized match
  participant.
- **Payload schema:** `{ matchId: string, upToMessageId?: string }`. When
  supplied, `upToMessageId` must refer to a message in that match authored by
  the other participant. When omitted, all unread messages from the other
  participant are marked read.
- **Authentication:** required.
- **Authorization:** the authenticated user must be a participant of the
  unblocked match with no block between participants.
- **Validation:** match and message context are checked before updating only
  the existing `Message.readBy` schema field.
- **Acknowledgement:** `{ success: true, data: { matchId, upToMessageId } }`
  or a failure acknowledgement.
- **Error behavior:** unauthorized or invalid message references are rejected
  to the sender only; read receipts are not broadcast on failure.
- **Example:**

  ```json
  {
    "matchId": "507f1f77bcf86cd799439099",
    "upToMessageId": "507f1f77bcf86cd799439101"
  }
  ```

### `team:invite`

- **Direction:** server → invited user.
- **Payload schema:** `{ invite: Invite, team: { id: string, name: string } }`.
  `Invite` is the existing persisted invitation DTO; no additional team
  workflow or client command is implied by this event.
- **Authentication:** recipient must have an authenticated socket.
- **Authorization:** the teams service checks the inviter's captain status,
  event participation, capacity, blocks, and invitation target before it
  emits to the invitee's user room.
- **Validation:** invitation fields are validated and persisted by the
  existing teams service.
- **Acknowledgement:** none; server notification.
- **Error behavior:** there is no socket-side invite action or acknowledgement.
- **Example:**

  ```json
  {
    "invite": { "_id": "507f1f77bcf86cd799439041", "status": "PENDING" },
    "team": { "id": "507f1f77bcf86cd799439031", "name": "Team Alpha" }
  }
  ```

### `team:updated`

- **Direction:** server → current team members selected by the teams service.
- **Payload schema:** `{ teamId: string, eventId: string, status: string }`.
- **Authentication:** each recipient must have an authenticated socket.
- **Authorization:** only user IDs supplied by the existing team mutation
  service are notified. This event does not create or mutate team membership.
- **Validation:** IDs and status come from the persisted team returned by the
  existing service.
- **Acknowledgement:** none; server notification.
- **Error behavior:** no client-initiated socket workflow is defined.
- **Example:**

  ```json
  {
    "teamId": "507f1f77bcf86cd799439031",
    "eventId": "507f1f77bcf86cd799439021",
    "status": "OPEN"
  }
  ```

### `notify`

- **Direction:** server → authenticated notification recipient.
- **Payload schema:** the confirmed organiser announcement shape is
  `{ type: "info", title: string, message: string, eventId: string }`.
  Other producers must document their own payload before extending this
  contract.
- **Authentication:** recipient must have an authenticated socket.
- **Authorization:** the organiser service verifies event ownership and
  selects that event's participants before notifying their user rooms.
- **Validation:** announcement title/message and event ownership are checked
  by the existing organiser service.
- **Acknowledgement:** none; server notification.
- **Error behavior:** no client-initiated notification action exists.
- **Example:**

  ```json
  {
    "type": "info",
    "title": "Submission reminder",
    "message": "Hackathon: Submission reminder — 2 hours left!",
    "eventId": "507f1f77bcf86cd799439021"
  }
  ```

## Cross-member contracts not defined here

- Team event payloads above reflect the current teams service's emitted
  payloads. Socket commands for inviting, accepting, declining, or joining a
  team are not defined by Member 3.
- `notify` is documented only for the existing organiser announcement
  producer; new producers must agree on their authorization and payload.
- Match and team events are server notifications, not client commands.
