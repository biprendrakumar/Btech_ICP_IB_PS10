# TeamUp — Matching Engine Specification (`MATCHING.md`)

**Owner:** Member 1 (`feature/matching`)  
**Module Format:** ES Modules (`"type": "module"`)  
**Mount Point:** `app.use('/api/v1/events', authenticate, matchingRouter)` in `server/src/app.js` (loads `./modules/matching/deck.routes.js`)  
**Endpoint:** `GET /api/v1/events/:id/deck`

---

## 1. Compatibility Formula (`score.js`)

The matching engine strictly separates **`compatibilityScore`** (also exposed as `score`, `0..100`) and **`why`** (pure component breakdown + human-readable reasons) from **`rankingScore`** (re-ranking signals).

### 1.1 Components & Weights (Total = 100 Points)

| Component | Weight | Formula | Empty / Missing Handling |
| :--- | :---: | :--- | :--- |
| **Complementarity** | **40** | `avg(covered(A.lookingForRoles, B.roles), covered(B.lookingForRoles, A.roles))` | `0` if a set has no covered roles; team cards use share of `team.openRoles` covered by `viewer.roles` |
| **Interests** | **20** | `Jaccard(A.interests, B.interests) = \|A ∩ B\| / \|A ∪ B\|` | **`0` safely** if either interest set is empty |
| **Availability** | **20** | `\|A.slots ∩ B.slots\| / \|A.slots ∪ B.slots\|` (reads `availability.slots`) | **`0` safely** if either availability set is empty (also down-ranked in `rankingScore`) |
| **Experience** | **10** | `1 - \|A.level - B.level\| / 4` (`experienceLevel` 1–4) | `0.5` neutral if experience level is missing on either side |
| **Proximity** | **10** | `sameCollege ? 1.0 : sameCity ? 0.6 : 0.3` | `0.3` fallback if college/city metadata is missing |

```text
rawScore           = 40*complement + 20*interests + 20*availability + 10*experience + 10*proximity
compatibilityScore = Math.round(rawScore)   // 0..100 integer for badge display
```

**Invariant (Correction Addendum §3):** `activityBoost`, `repeatedViewPenalty`, and `noAvailabilityPenalty` modify **`rankingScore` only** — they never mutate `compatibilityScore`, `score`, `why`, or `breakdown`.

### 1.2 Team Card Evaluation (PS10 + Correction Addendum §3)

For a `TEAM` candidate (`status: 'OPEN'` and `members.length < maxSize`):
- **Complementarity (40):** Share of `team.openRoles` covered by `viewer.roles` (`|openRoles ∩ viewer.roles| / |openRoles|`).
- **Interests (20), Availability (20), Experience (10), Proximity (10):** Computed across **all existing team members** (resolved via `TeamMembership` + `Team.members`) and averaged cleanly.

### 1.3 Re-Ranking (`rankingScore`) & Feedback Learning (`LEARN-1`)

```text
rankingScore = round2(rawScore + activityBoost + feedbackBoost - repeatedViewPenalty - noAvailabilityPenalty)
```

- **`activityBoost`:** `+3` if active within 24 hours (`lastActiveAt` < 24h), `0` otherwise.
- **`feedbackBoost` (`LEARN-1`):** `buildRolePreferenceProfile` inspects the viewer's prior `LIKE` / `SUPER` swipes in the event (`USER.roles` or `TEAM.openRoles`). Any role liked `>= 2` times receives `min(6, (count - 1) * 2)` (`+2` at 2 likes, `+4` at 3 likes, capped at `+6`). Applied strictly to `rankingScore` without modifying `compatibilityScore` or `why`.
- **`repeatedViewPenalty`:** Profiles shown **`> 3` times** without action are penalized (`min(viewCount - 3, 3) * 4`, capped at `-12`).
- **`noAvailabilityPenalty`:** `-5` when `availability === 0` (zero overlap down-ranked per PS10 §12).

---

## 2. Worked Examples (PS10 Walkthrough + Actual Seed Data)

### Canonical PS10 Walkthrough — Aman → Sara (`score: 64`)
- **Aman:** `roles: ['FRONTEND']`, `lookingForRoles: ['BACKEND', 'DESIGN']`, `interests: ['AI', 'EdTech']`, `availability: { slots: ['evenings', 'weekends'], mode: 'FLEXIBLE' }`, `experienceLevel: 2`, `college: 'IIT Delhi'`
- **Sara:** `roles: ['BACKEND']`, `lookingForRoles: ['FRONTEND']`, `interests: ['AI', 'HealthTech']`, `availability: { slots: ['evenings'], mode: 'FLEXIBLE' }`, `experienceLevel: 3`, `college: 'IIT Delhi'`
- **Calculation:**
  - `complementarity`: `avg(1/2, 1/1) = 0.75` → **30.0**
  - `interests`: `|{AI}| / |{AI, EdTech, HealthTech}| = 1/3` → **6.7**
  - `availability`: `|{evenings}| / |{evenings, weekends}| = 1/2` → **10.0**
  - `experience`: `1 - |2 - 3| / 4 = 0.75` → **7.5**
  - `proximity`: same college → `1.0` → **10.0**
  - **Total:** `64.2` → **`score: 64`**

### Seed Data Worked Example 1 — `Builder 001` → `Builder 013` (`score: 67`)
From `server/scripts/seed.js` (`builder001@teamup.dev` vs `builder013@teamup.dev`):
- **Builder 001 (`i=1`):** `roles: ['FRONTEND']`, `lookingForRoles: ['BACKEND', 'DESIGN']`, `interests: ['Fintech', 'Climate']`, `availability: ['weekends', 'nights']`, `experienceLevel: 2`, `college: 'IIT Bombay'`
- **Builder 013 (`i=13`):** `roles: ['BACKEND']`, `lookingForRoles: ['FRONTEND', 'ML']`, `interests: ['Fintech', 'EdTech']`, `availability: ['weekends', 'nights']`, `experienceLevel: 2`, `college: 'IIT Bombay'`
- **Calculation:**
  - `complementarity`: `avg(1/2, 1/2) = 0.5` → **20.0**
  - `interests`: `|{Fintech}| / |{Fintech, Climate, EdTech}| = 1/3` → **6.7**
  - `availability`: `2 / 2 = 1.0` → **20.0**
  - `experience`: `1 - |2 - 2| / 4 = 1.0` → **10.0**
  - `proximity`: same college (`IIT Bombay`) → `1.0` → **10.0**
  - **Total:** `66.67` → **`score: 67`**

### Seed Data Worked Example 2 — `Builder 001` → `Builder 002` (`score: 17`)
From `server/scripts/seed.js` (`builder001@teamup.dev` vs `builder002@teamup.dev`):
- **Builder 002 (`i=2`):** `roles: ['FRONTEND']`, `lookingForRoles: ['BACKEND', 'DESIGN']`, `interests: ['HealthTech', 'EdTech']`, `availability: ['nights', 'mornings']`, `experienceLevel: 3`, `college: 'BITS Pilani'`
- **Calculation:**
  - `complementarity`: `avg(0, 0) = 0` → **0.0** (both are `FRONTEND` needing `BACKEND`/`DESIGN`)
  - `interests`: disjoint → **0.0**
  - `availability`: `|{nights}| / |{weekends, nights, mornings}| = 1/3` → **6.7**
  - `experience`: `1 - |2 - 3| / 4 = 0.75` → **7.5**
  - `proximity`: different college & city → `0.3` → **3.0**
  - **Total:** `17.17` → **`score: 17`**

### Seed Data Worked Example 3 — `Builder 013` → `Seed Squad 01` (`score: 33`)
From `server/scripts/seed.js` (`builder013@teamup.dev` vs open team `Seed Squad 01` with members `Builder 051` & `Builder 052`, `openRoles: ['BACKEND', 'DESIGN']`):
- **Calculation:**
  - `complementarity`: covers `BACKEND` (`1 of 2` open roles = `0.5`) → **20.0**
  - `interests`: mean Jaccard vs `Builder 051` (`0`) and `Builder 052` (`0`) → **0.0**
  - `availability`: mean overlap vs `Builder 051` (`0`) and `Builder 052` (`1/3`) = `0.1667` → **3.3**
  - `experience`: mean vs `Builder 051` (`0.5`) and `Builder 052` (`0.75`) = `0.625` → **6.3**
  - `proximity`: remote (`0.3` average) → **3.0**
  - **Total:** `32.58` → **`score: 33`**

---

## 3. Pre-Filtering, Swipe Cooldown & Pagination

1. **Pre-filter:** Active event participant (`EventParticipant.status === 'ACTIVE'` or in `event.participants`), not banned (`!isBanned`), not self, not blocked (either direction via `Block`), not already matched (`Match`), not in a full team (`Team.status === 'FULL'|'LOCKED'` or `members.length >= maxSize`), and not actively swiped (`LIKE`/`SUPER` blocked; `PASS` blocked for 7 days from `Swipe.lastActionAt`; `UNDONE` eligible).
2. **Team pre-filter:** `status === 'OPEN'`, `members.length < maxSize`, viewer not already in team, no blocked member inside team.
3. **Top-50 & Pagination:** Up to 500 pre-filtered candidates are scored in memory, sorted deterministically (`rankingScore DESC, compatibilityScore DESC, id ASC`), top 50 capped, cached for 10 minutes (`DECK_CACHE_SECONDS=600`), and paginated via `cursor` (`nextCursor`) or `page`/`limit`.
4. **Privacy:** `sanitizeUserForDeck` strips `links`, `contactLinks`, `email`, `passwordHash`, and `tokenVersion`.

---

## 4. Cache Invalidation & Member 2 Integration (`hooks.js`)

Member 2's `server/src/utils/hooks.js` imports `server/src/modules/matching/deck.service.js` and invokes these exported functions:

- `invalidateOnSwipe(fromUserId, eventId, targetId)` — clears `(fromUserId, eventId)` deck cache.
- `invalidateOnProfileChange(userId, eventIds)` — clears all cached decks where `userId` is viewer or scored candidate.
- `invalidateOnBlock(blockerId, blockedId)` — clears cached decks for both `blockerId` and `blockedId`.
- `invalidateOnEventParticipationChange(userId, eventId)` — clears user-event and event-wide caches.
- `invalidateOnTeamChange(eventId)` — clears cached decks for `eventId`.
