# TeamUp — Matching Engine Specification (`MATCHING.md`)

**Owner:** Member 1 (`feature/matching`)  
**Mount Point:** `/api/v1/events` (mounted by Member 2 in `server/src/app.js`)  
**Endpoint:** `GET /api/v1/events/:id/deck`

---

## 1. Compatibility Score vs. Ranking Score

The matching engine strictly separates **compatibility** from **ranking**:

- **`compatibilityScore`** (`0..100`): Pure intrinsic fit between the viewer and candidate (or team).
- **`breakdown`**: `{ skills, roles, interests, availability, experience }` — each component is normalized to `[0, 1]`.
- **`rankingScore`**: Derived from `compatibilityScore` plus behavioural/freshness adjustments (`activityBoost`, `repeatedViewPenalty`).
- **Invariant:** `activityBoost` and `repeatedViewPenalty` MUST NEVER modify `compatibilityScore` or `breakdown`.

### 1.1 Individual Candidate Weights (`type=user`)

| Dimension | Weight | Notes |
| :--- | :---: | :--- |
| `skills` | `0.30` | Complementary + shared skill blend against candidate skills and requested roles |
| `roles` | `0.25` | Overlap between viewer `lookingForRoles` / skills and candidate `lookingForRoles` |
| `interests` | `0.20` | Jaccard similarity on normalized interest tags; **`0` if either set is empty** |
| `availability` | `0.15` | Jaccard overlap on normalized availability slots; **`0` if either set is empty** |
| `experience` | `0.10` | Normalized experience proximity (see §1.3) |

### 1.2 Team Candidate Evaluation (`type=team`)

Team recommendations evaluate **all existing team members** (via `TeamMembership` + `User`) **and** the team's `openRoles`:

- `roles`: How well the viewer's `lookingForRoles` and `skills` match the team's `openRoles`.
- `skills`: Combined overlap with `team.requiredSkills` and **complementarity** with the union of existing members' skills (rewards filling skill gaps not already covered by current members).
- `interests`: Mean Jaccard interest similarity across all existing team members (safely `0` when viewer or member interest sets are empty).
- `availability`: Mean availability overlap across all existing team members (safely `0` when viewer or member availability sets are empty).
- `experience`: Mean experience compatibility across all existing team members.

### 1.3 Experience Normalization Formula

> **Verification Note (Addendum §3):** Check the experience normalization formula against the original PS before changing it if a specific constant or curve is required by grading.

Current isolated implementation in `computeExperienceScore(expA, expB)`:

1. Maps `experienceYears` (or level fallback: `beginner -> 1`, `intermediate -> 3`, `advanced -> 5`) to a non-negative number.
2. If either side has no experience metadata (`null`/`undefined`), returns `0.5` (neutral).
3. Otherwise:
   $$\text{experienceScore} = 1 - \frac{\min(|e_A - e_B|, 5)}{5}$$
   producing a bounded value in `[0, 1]`.

### 1.4 Ranking Adjustments

```text
rankingScore = round2(compatibilityScore + activityBoost - repeatedViewPenalty)
```

- `activityBoost`:
  - `+5` if `lastActiveAt` within 24 hours
  - `+2` if `lastActiveAt` within 7 days
  - `0` otherwise
- `repeatedViewPenalty`:
  - `min(viewCount, 3) * 4` (capped at `-12`) when a candidate has already been surfaced in prior deck impressions or previously `PASS`ed after the 7-day cooldown.

---

## 2. Eligibility & Swipe Lifecycle Filtering

A candidate is excluded from `GET /api/v1/events/:id/deck` if any of the following holds:

1. Candidate is the requesting `userId`.
2. Either user has an active `Block` against the other.
3. Both users already have a `Match` (`status: 'active'` or `'blocked'`) in `eventId`.
4. Viewer is not an approved `EventParticipant`, or candidate is not an approved `EventParticipant` (`status: 'approved'`).
5. A `Swipe` record exists for `(eventId, fromUser, targetType, targetId)` where:
   - `action === 'LIKE'`, OR
   - `action === 'PASS'` and `cooldownUntil > now` (or `swipedAt + 7 days > now`).
   - `PASS` records older than 7 days (`cooldownUntil <= now`) and `UNDONE` records **are eligible** again without inserting duplicate `Swipe` documents.
6. For `type=team`: excludes teams that are closed (`!isOpen`), full (`memberCount >= maxSize`), or where the viewer is already a member (`TeamMembership`).

---

## 3. Deterministic Pagination & Tie-Breaking

Candidates are sorted deterministically by:
1. `rankingScore` **DESC**
2. `compatibilityScore` **DESC**
3. `String(_id)` **ASC**

Pagination query parameters:
- `page` (integer `>= 1`, default `1`)
- `limit` (integer `1..50`, default `10`)

---

## 4. Caching & Invalidation Contract

- **Cache Key:** `deck:<userId>:<eventId>:<canonicalFiltersJson>` where `canonicalFiltersJson` sorts keys and array values (`type`, `role`, `skills`, `minCompatibility`, `page`, `limit`).
- **Invalidation Hooks** (exported from `server/src/modules/matching/index.js` for Member 2's services):
  - `invalidateUserEventDeck(userId, eventId)` — call after `POST /swipes`, `POST /swipes/undo`, team join/leave.
  - `invalidateUserDecks(userId)` — call after `PATCH /profile/me` or `Block` creation/removal (call for both `blockerId` and `blockedId`).
  - `invalidateEventDecks(eventId)` — call after event/team roster or approval status changes.

---

## 5. Privacy Guarantee

All user objects serialized in `GET /api/v1/events/:id/deck` explicitly strip `contactLinks`, `email`, `passwordHash`, and `tokenVersion`. Private contact links are never exposed before a mutual `Match`.

---

## 6. Cross-Member Integration Requirements (for Member 2)

`matching.routes.js` and `matching.service.js` expect the following shared interfaces from Member 2:

1. **`server/src/app.js`**:
   ```js
   const matchingRouter = require('./modules/matching/matching.routes');
   app.use('/api/v1/events', matchingRouter);
   ```
2. **`server/src/middleware/auth.js`**:
   - Exports `{ requireAuth }` (or `authenticateHttp`) setting `req.user = { _id, id, role, ... }`.
3. **`server/src/models/index.js`**:
   - Exports `{ User, Event, EventParticipant, Swipe, Match, Team, TeamMembership, Block }`.
4. **Cache Invalidation Calls (Member 2 services)**:
   - Call `matchingCache.invalidateUserEventDeck(userId, eventId)` in swipe/team services and `matchingCache.invalidateUserDecks(userId)` in profile/safety services.
