# TeamUp — Key AI Prompts Log (`PROMPTS.md`)

In chronological order across the four team tracks and final integration:

## Phase 0 & 1 — Architecture & Backend Foundation (Member 2)
1. **Shared Schemas & Unique Indexes:** *"Design Mongoose schemas for User (with lookingForRoles, organiserStatus, tokenVersion, links), Event, EventParticipant, Swipe, Match (unique pairKey), Team, TeamMembership, Invite, JoinRequest, Message (unique clientId), Notification, Block, and Report."* → Produced `server/src/models/*` with compound uniqueness indexes.
2. **Auth, JWT Revocation & Sanitization:** *"Implement bcrypt + JWT authentication, tokenVersion and RevokedToken logout invalidation, shared authenticateToken helper for Socket.IO, Zod validation, and Mongo operator sanitization."* → Produced `server/src/modules/auth/*` and `server/src/middleware/*`.
3. **Idempotent Swipes & Atomic Team Formation:** *"Implement daily swipe limits, 7-day PASS cooldown, 1/day PASS undo, concurrency-safe Match creation on mutual LIKE with E11000 fallback, and replica-set transactions for team seat reservation."* → Produced `server/src/modules/swipes/*` and `server/src/modules/teams/*`.
4. **Seed Script & Organiser Stats:** *"Create an idempotent seed script with 150 unbalanced builders, 2 events, 20 matches with messages, 10 teams (OPEN/FULL/LOCKED), and 3 reports, plus organiser stats and CSV export."* → Produced `server/scripts/seed.js` and `server/src/modules/organiser/*`.

## Phase 2 — Matching Engine (Member 1)
5. **Compatibility & Re-ranking (`score.js`):** *"Implement pure compatibility scoring (40 complementarity, 20 interests, 20 availability, 10 experience 1-|A-B|/4, 10 proximity) with safe 0 on empty sets, multi-member + open-role team scoring, and separate rankingScore."* → Produced `server/src/modules/matching/score.js`.
6. **Pre-Filtered Ranked Deck & Cache (`deck.service.js`, `deck.cache.js`):** *"Pre-filter approved/active participants, exclude blocks, matches, full-team builders, banned users, and active swipes (re-enabling PASS after 7 days), cap top 50, paginate deterministically with cursor, and expose cache invalidation hooks."* → Produced `server/src/modules/matching/deck.*` and `MATCHING.md`.
7. **Live Matching Integration & Card Alignment:** *"Align ES module exports with app.js and utils/hooks.js, match SwipeCard/WhyScoreSheet payloads, and verify 7 live Express + MongoDB integration scenarios."* → Produced `server/tests/matching/matching.integration.test.js`.

## Phase 3 — Realtime & Chat (Member 3 & Integration)
8. **Authenticated Socket.IO Gateway:** *"Create Socket.IO server handshake using shared JWT verification, placing authenticated connections in user:<id> rooms."* → Produced `server/src/realtime/socket.js` and `socket.test.js`.
9. **Persistent Chat, Deduplication & Per-Action Auth:** *"Implement GET /matches, GET/POST /matches/:id/messages with cursor pagination, clientId deduplication, URL-shortener blocking, and Socket.IO chat:message/chat:typing/chat:read authorization checks."* → Produced `server/src/modules/chat/*` and wired `server/src/server.js`.

## Phase 4 — Frontend UI (Member 4)
10. **App Shell & Auth Flows:** *"Scaffold Vite + React + Tailwind v4 app with AuthContext, Axios Bearer interceptor, Landing, Login, and Signup pages."* → Produced `client/src/services/api.js`, `AuthContext.jsx`, and auth pages.
11. **Onboarding & Hackathon Discovery:** *"Build multi-step ProfileOnboarding wizard with SkillPicker, availability slots, completeness meter, and Events / EventDetail pages."* → Produced `ProfileOnboarding.jsx`, `Events.jsx`, `EventDetail.jsx`.
12. **Swipe Deck, Why Sheet & Teams:** *"Implement draggable Framer Motion SwipeCard with keyboard/button fallbacks, WhyScoreSheet score bars, MatchOverlay confetti modal, and Teams / TeamDetail invite flows."* → Produced `SwipeDeck.jsx`, `SwipeCard.jsx`, `WhyScoreSheet.jsx`, `MatchOverlay.jsx`, `Teams.jsx`.
13. **Chat, Safety, Organiser & Admin Dashboards:** *"Connect SocketContext for live messaging, typing indicators, read receipts, ReportBlockModal, OrganiserDashboard Recharts + CSV export, and AdminDashboard."* → Produced `SocketContext.jsx`, `Chat.jsx`, `Matches.jsx`, `OrganiserDashboard.jsx`, `AdminDashboard.jsx`.

## Phase 5 — Cross-Module Integration & QA
14. **Full-Stack Alignment & Verification:** *"Verify all merged modules together, move socket.io into server/package.json, add missing organiser announcement and admin routes, unify availability slot aliases, and run full backend + frontend verification."* → Produced passing 46/46 backend/socket checks and verified `vite build`.
