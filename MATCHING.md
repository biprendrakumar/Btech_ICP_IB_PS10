# TeamUp — Matching Engine Specification (`MATCHING.md`)

**Owner:** Member 1 (`feature/matching`)  
**Mount Point:** `/api/v1/events` (mounted by Member 2 in `server/src/app.js`)  
**Endpoint:** `GET /api/v1/events/:id/deck`

---

## 1. Compatibility Formula (`score.js`)

The matching engine strictly separates **`compatibilityScore`** (also exposed as `score`, `0..100`) and **`why`** (pure component breakdown + human-readable reasons) from **`rankingScore`** (re-ranking signals).

### 1.1 Components & Weights (Total = 100 Points)

| Component | Weight | Formula | Empty / Missing Handling |
| :--- | :---: | :--- | :--- |
| **Complementarity** | **40** | `avg(covered(A.needs, B.roles), covered(B.needs, A.roles))` | `0` if a set has no covered roles; team cards use share of `team.openRoles` covered by `viewer.roles` |
| **Interests** | **20** | `Jaccard(A.interests, B.interests) = \|A ∩ B\| / \|A ∪ B\|` | **`0` safely** if either interest set is empty |
| **Availability** | **20** | `\|A.slots ∩ B.slots\| / \|A.slots ∪ B.slots\|` | **`0` safely** if either availability set is empty (also down-ranked in `rankingScore`) |
| **Experience** | **10** | `1 - \|A.level - B.level\| / 4` (`experienceLevel` 1–4) | `0.5` neutral if experience level is missing on either side |
| **Proximity** | **10** | `sameCollege ? 1.0 : sameCity ? 0.6 : 0.3` | `0.3` fallback if college/city metadata is missing |

```text
rawScore           = 40*complement + 20*interests + 20*availability + 10*experience + 10*proximity
compatibilityScore = Math.round(rawScore)   // 0..100 integer for badge display
```

**Invariant (Correction Addendum §3):** `activityBoost`, `repeatedViewPenalty`, and `noAvailabilityPenalty` modify **`rankingScore` only** — they never mutate `compatibilityScore` or `why` / `breakdown`.

### 1.2 Team Card Evaluation (PS10 + Correction Addendum §3)

For a `TEAM` candidate:
- **Complementarity (40):** Share of `team.openRoles` covered by `viewer.roles` (`|openRoles ∩ viewer.roles| / |openRoles|`).
- **Interests (20), Availability (20), Experience (10), Proximity (10):** Computed across **all existing team members** (resolved via `TeamMembership` + `User`, falling back to `captain` only if no `TeamMembership` rows exist) and averaged cleanly.

### 1.3 Re-Ranking (`rankingScore`)

```text
rankingScore = round2(rawScore + activityBoost - repeatedViewPenalty - noAvailabilityPenalty)
```

- **`activityBoost`:** `+3` if active within 24 hours (`lastActiveAt` < 24h), `0` otherwise.
- **`repeatedViewPenalty`:** Profiles shown **`> 3` times** without action are penalized (`min(viewCount - 3, 3) * 4`, capped at `-12`). Profiles re-surfacing after a 7-day `PASS` cooldown also carry prior view history.
- **`noAvailabilityPenalty`:** `-5` when `availability === 0` (zero overlap down-ranked per PS10 §12).

---

## 2. Three Worked Examples

### Example 1 — Aman → Sara (PS10 Canonical Walkthrough)
- **Aman:** `roles: [FRONTEND]`, `needs/lookingForRoles: [BACKEND, DESIGN]`, `interests: [AI, EdTech]`, `availability: [evenings, weekends]`, `experienceLevel: 2`, `college: "GLA"`
- **Sara:** `roles: [BACKEND]`, `needs/lookingForRoles: [FRONTEND]`, `interests: [AI, HealthTech]`, `availability: [evenings]`, `experienceLevel: 3`, `college: "GLA"`
- **Calculation:**
  - `complementarity`: `avg(1/2, 1/1) = 0.75` → **30.0**
  - `interests`: `|{AI}| / |{AI, EdTech, HealthTech}| = 1/3` → **6.7**
  - `availability`: `|{evenings}| / |{evenings, weekends}| = 1/2` → **10.0**
  - `experience`: `1 - |2 - 3| / 4 = 0.75` → **7.5**
  - `proximity`: same college → `1.0` → **10.0**
  - **Total:** `64.2` → **`score: 64`**
  - **Reasons:** `["Covers your BACKEND need", "You cover his/her FRONTEND need", "Both into AI", "Shared availability: evenings"]`

### Example 2 — Same-Role Overlap Without Need Match (Frontend → Frontend)
- **Viewer (Riya):** `roles: [FRONTEND]`, `needs: [BACKEND]`, `interests: [Web3]`, `availability: [WEEKDAY_EVE]`, `experienceLevel: 2`, `city: "Delhi"`
- **Candidate (Kabir):** `roles: [FRONTEND]`, `needs: [ML]`, `interests: []`, `availability: [WEEKEND_DAY]`, `experienceLevel: 4`, `city: "Delhi"`
- **Calculation:**
  - `complementarity`: `avg(0/1, 0/1) = 0` → **0.0**
  - `interests`: empty set on Kabir → safely `0` → **0.0**
  - `availability`: disjoint slots → `0` → **0.0** (also receives `-5` down-rank in `rankingScore`)
  - `experience`: `1 - |2 - 4| / 4 = 0.5` → **5.0**
  - `proximity`: same city → `0.6` → **6.0**
  - **Total:** `11.0` → **`score: 11`** (`rankingScore: 6` after zero-availability down-rank)

### Example 3 — Builder → Open Team (`ChaiOps`)
- **Builder (Nidhi):** `roles: [DESIGN]`, `skills: [{ name: "Figma", level: 5 }]`, `interests: [AI, HealthTech]`, `availability: [WEEKDAY_EVE]`, `experienceLevel: 3`, `college: "GLA"`
- **Team (`ChaiOps`):** `openRoles: [DESIGN]`, members: Aman (`AI, EdTech`, `[WEEKDAY_EVE, WEEKEND_DAY]`, level `2`, `"GLA"`) & Sara (`AI, HealthTech`, `[WEEKDAY_EVE]`, level `3`, `"GLA"`)
- **Calculation:**
  - `complementarity`: Nidhi covers `1 of 1` open role (`DESIGN`) → **40.0**
  - `interests`: mean Jaccard vs Aman (`1/3`) and Sara (`1.0`) = `0.6667` → **13.3**
  - `availability`: mean overlap vs Aman (`0.5`) and Sara (`1.0`) = `0.75` → **15.0**
  - `experience`: mean vs Aman (`0.75`) and Sara (`1.0`) = `0.875` → **8.8**
  - `proximity`: same college (`1.0`) → **10.0**
  - **Total:** `87.1` → **`score: 87`**

---

## 3. Pre-Filtering, Swipe Cooldown & Pagination

1. **Pre-filter:** Approved event & approved participant (`status: 'approved'`), not banned (`!isBanned`), not self, not blocked (either direction), not already matched in `eventId`, and not actively swiped (`LIKE` blocked; `PASS` blocked until `cooldownUntil` / 7 days; `UNDONE` eligible).
2. **Team pre-filter:** `isOpen === true`, `memberCount < maxSize`, viewer not already in team, no blocked member inside team.
3. **Top-50 & Pagination:** Up to 500 pre-filtered candidates are scored in memory, ranked deterministically (`rankingScore DESC, compatibilityScore DESC, _id ASC`), top 50 capped (configurable), cached for 10 minutes (`600s`), and paginated via `cursor` or `page`/`limit`.
4. **Cache keys & invalidation:** Keyed by `deck:<userId>:<eventId>:<canonicalFiltersJson>`. Exported hooks `invalidateUserEventDeck(userId, eventId)`, `invalidateUserDecks(userId)`, and `invalidateEventDecks(eventId)` must be called by Member 2 on swipes, profile edits, team updates, and blocks.
5. **Privacy:** Never return `contactLinks`, `email`, `passwordHash`, or `tokenVersion` before a mutual `Match`.
