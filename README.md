# TeamUp — Hackathon Teammate Matching Platform (PS 10)

TeamUp is a full-stack hackathon teammate-matching platform built by a 4-member engineering team. Builders create skill-verified profiles, join hackathon events, discover compatible teammates via an explainable compatibility engine, swipe and match atomically, chat in real time, and form capacity-enforced teams.

---

## Architecture

```text
teamup/
├── client/                  # Member 4: React + Vite + Tailwind + Framer Motion + Socket.IO Client
├── server/
│   ├── scripts/
│   │   └── seed.js          # Member 2: Idempotent demo seeder (150 builders, 2 events, 20 matches, 10 teams, 3 reports)
│   ├── src/
│   │   ├── config/          # Member 2: Environment & MongoDB connection / replica-set transaction helper
│   │   ├── models/          # Member 2: Shared Mongoose schemas & compound unique indexes
│   │   ├── middleware/      # Member 2: Auth, RBAC, Zod validation, rate-limiting, NoSQL sanitization, error handler
│   │   ├── utils/           # Member 2: JWT, API response envelopes, completeness, cross-module hooks
│   │   ├── modules/
│   │   │   ├── auth/        # Member 2: Register, login, logout (token revocation), organiser approval
│   │   │   ├── profile/     # Member 2: Profile CRUD, skill taxonomy, match-gated contact link privacy
│   │   │   ├── events/      # Member 2: Event creation, listing, joining & leaving
│   │   │   ├── matching/    # Member 1: Compatibility scoring, candidate pre-filtering, ranking & deck router
│   │   │   ├── swipes/      # Member 2: Daily limits, 7d PASS cooldown, PASS undo, idempotent mutual matching
│   │   │   ├── teams/       # Member 2: Atomic capacity enforcement, transactions, 48h invites, join requests
│   │   │   ├── safety/      # Member 2: Reporting, bidirectional blocking, admin moderation
│   │   │   ├── organiser/   # Member 2: Event stats & CSV export
│   │   │   └── chat/        # Member 3: Match list & cursor-paginated chat history
│   │   ├── realtime/        # Member 3: Authenticated Socket.IO server & notifications
│   │   ├── app.js           # Member 2: Express application & route mounting
│   │   └── server.js        # Member 2: HTTP server + DB + Socket.IO bootstrap
├── MATCHING.md              # Member 1: Scoring & recommendation specification
└── README.md
```

---

## Team Ownership & Merge Order

1. **Member 2 (Backend Lead — `feature/backend`):** Models, config, middleware, auth, profile, events, swipes, teams, safety, organiser, `app.js`, `server.js`, `seed.js`.
2. **Member 1 (Matching Lead — `feature/matching`):** `server/src/modules/matching/` and `MATCHING.md`.
3. **Member 3 (Realtime Lead — `feature/realtime`):** `server/src/modules/chat/` and `server/src/realtime/`.
4. **Member 4 (Frontend Lead — `feature/frontend`):** `client/`.

---

## Prerequisites

- **Node.js** `>= 20` (tested on `v24.19.0`) & **npm**
- **MongoDB** `>= 6.0` configured as a **single-node replica set** (required for multi-document transactions on team membership) or MongoDB Atlas

---

## Local MongoDB Replica Set Setup (Windows / macOS / Linux)

Transactions (`session.withTransaction`) require a MongoDB replica set:

1. Start `mongod` with `--replSet rs0`:
   ```bash
   mongod --replSet rs0 --dbpath ./data/db --port 27017
   ```
2. Initiate the replica set once using `mongosh`:
   ```bash
   mongosh --eval "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })"
   ```
3. Set `MONGODB_URI=mongodb://127.0.0.1:27017/teamup?replicaSet=rs0` in `server/.env`.

*(Note: `runWithTransaction` in `server/src/config/db.js` also falls back gracefully with manual rollback compensation if pointed at a standalone `mongod`, though replica-set mode is strongly recommended for full ACID guarantees.)*

---

## Backend Setup & Run Commands

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your MongoDB URI and a strong JWT_SECRET
npm run seed    # Seeds 150 builders, 2 events, 20 matches, 10 teams, 3 reports, 1 admin, 1 organiser
npm run dev     # Starts server on http://localhost:5000
npm test        # Runs Vitest test suite
```

### Required Environment Variables (`server/.env`)

| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | HTTP server port | `5000` |
| `NODE_ENV` | `development` \| `production` \| `test` | `development` |
| `MONGODB_URI` | MongoDB replica-set connection string | `mongodb://127.0.0.1:27017/teamup?replicaSet=rs0` |
| `JWT_SECRET` | Secret for signing/verifying JWTs (required in prod) | *(32+ random chars)* |
| `JWT_EXPIRES_IN` | Access token lifetime | `7d` |
| `CLIENT_URL` | Allowed CORS origin for frontend | `http://localhost:5173` |
| `ADMIN_EMAIL` | Seeded admin account email | `admin@teamup.dev` |
| `ADMIN_PASSWORD` | Seeded admin password (for local seed) | *(set in `.env`)* |

### Seeded Test Credentials (Local Development Only)

- **Admin:** `admin@teamup.dev` / `$ADMIN_PASSWORD` (defaults to `SEED_USER_PASSWORD` or `TeamUpDemo123!` when running local seed)
- **Approved Organiser:** `organiser@teamup.dev` / `TeamUpDemo123!`
- **Sample Builders:** `builder001@teamup.dev` … `builder150@teamup.dev` / `TeamUpDemo123!`

---

## Core Backend API Endpoints (`/api/v1`)

| Domain | Method & Path | Description |
| --- | --- | --- |
| Health | `GET /health` | API health check |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | JWT auth & token revocation |
| Admin | `PATCH /auth/organisers/:id/approval`, `GET /admin/organisers/pending`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `PATCH /admin/users/:id/ban`, `POST/PATCH /admin/skills` | Organiser approval, moderation & skills taxonomy |
| Profile | `GET /profile/me`, `PUT /profile/me`, `GET /profile/:id`, `GET /skills` | Profiles, completeness & match-gated links |
| Events | `GET /events`, `GET /events/:id`, `POST /events`, `POST /events/:id/join`, `POST /events/:id/leave` | Hackathon management & participation |
| Matching | `GET /events/:id/deck` *(Member 1)* | Ranked candidate & team recommendations |
| Swipes | `POST /events/:id/swipes`, `POST /swipes/undo` | Idempotent mutual matching & PASS undo |
| Teams | `POST /teams`, `GET /teams`, `GET /teams/:id`, `POST /teams/:id/invites`, `POST /invites/:id/respond`, `POST /teams/:id/requests`, `POST /requests/:id/respond`, `POST /teams/:id/leave`, `POST /teams/:id/transfer-captain` | Atomic seat reservation & 48h invites |
| Safety | `POST /reports`, `POST /blocks`, `GET /blocks`, `DELETE /blocks/:targetId` | Reporting & bidirectional blocking |
| Chat | `GET /matches`, `GET /matches/:id/messages`, `POST /matches/:id/messages`, `GET /notifications`, `PATCH /notifications/read` *(Member 3)* | Persistent match conversations & notifications |
| Organiser | `GET /org/events/:id/stats`, `GET /org/events/:id/export.csv`, `POST /org/events/:id/announcements` | Event analytics, CSV export & announcements |

---

## Frontend Setup & Run Commands (`client/`)

```bash
cd client
npm install
cp .env.example .env
npm run dev      # Starts Vite dev server on http://localhost:5173
npm run build    # Production bundle check
```

See [MATCHING.md](./MATCHING.md) for the matching scoring formula and [PROMPTS.md](./PROMPTS.md) for the AI prompts log.

---

## Integration Notes for Members 1 & 3

- **Member 1 (`matching`):** Export default Express router from `server/src/modules/matching/deck.routes.js`. `app.js` automatically mounts it at `/api/v1/events` with `authenticate`. Cache invalidation hooks in `deck.service.js` are automatically invoked by `profile`, `events`, `swipes`, `teams`, and `safety`.
- **Member 3 (`chat` & `realtime`):**
  - Export default Express router from `server/src/modules/chat/chat.routes.js` (`app.js` mounts it at `/api/v1`).
  - Export `initializeSocket(httpServer)` from `server/src/realtime/socket.js` (`server.js` invokes it once on startup).
  - Reuse shared JWT verification from `server/src/middleware/auth.middleware.js` (`authenticateToken(token)`) and `server/src/utils/jwt.js` (`verifyAccessToken`).
