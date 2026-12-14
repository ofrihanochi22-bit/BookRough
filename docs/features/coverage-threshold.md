# Feature: Coverage threshold

> Produced in Stage 1 of the feature session (CLAUDE.md §15). Approved by the developer before implementation starts.
> Markdown only — feature specs have no `.docx` companion (CLAUDE.md §14.2).

|               |                                                                    |
| ------------- | ------------------------------------------------------------------ |
| **Use cases** | None directly — a quality gate over every UC (CLAUDE.md §10)       |
| **Phase**     | 6 (CI + production hardening)                                      |
| **Branch**    | `chore/coverage-threshold`                                         |
| **Status**    | ☑ Spec approved · ☑ Implemented · ☑ Reviewed · ☑ Tested · ☐ Merged |

---

## 1. Goal

Raise the coverage floor CI enforces from **80% lines** to a higher bar based on a recognised standard, add a **branch** floor, and meet both in `frontend` and `backend` through real tests (and deletion of code nothing can reach) — never through padding or new exclusions.

## 2. Measurement (2026-12-14, `main` at `3133f27`)

| Package  | How measured                                           | Lines                        | Branches                   | Functions |
| -------- | ------------------------------------------------------ | ---------------------------- | -------------------------- | --------- |
| backend  | `npm run test:coverage` (unit + integration, one pass) | **98.87%** (7,487 / 7,572)   | **97.81%** (2,598 / 2,656) | 99.20%    |
| frontend | `npm run test:unit`                                    | **98.48%** (11,219 / 11,392) | **95.76%** (3,460 / 3,613) | 96.80%    |

Both suites green: backend 1,913 tests in 101 files, frontend 1,572 tests in 123 files. Backend unit suite alone: 79.7% lines — the reason the merged config exists (docs/tests.md §4.1).

## 3. The standard, and the number chosen

**Reference:** Google's published code-coverage guidance (Google Testing Blog, _Code Coverage Best Practices_, 2020): roughly **60% acceptable, 75% commendable, 90% exemplary**. The same guidance warns against a high number pursued for its own sake, and recommends looking at the _uncovered_ code rather than the figure.

**Finding:** 90% is already met by a wide margin in both packages (8–9 points of headroom on lines). Setting it would change nothing today and would allow a slide of almost nine points before CI noticed. A floor that never bites is not a gate.

**Proposal: lines ≥ 95% and branches ≥ 92%, in both packages.**

- **Lines 95%** — above Google's "exemplary" bar, about 3–4 points below where both packages will stand after this work (§4). A normal feature PR (a few hundred lines, tested per §10) moves the total by tenths of a point, so the floor only trips on real erosion.
- **Branches 92%** — a separate floor because uncovered error branches are what CLAUDE.md §10 cares most about ("bad-path tests are not optional padding"). The frontend is the tighter package (95.8% today); 92% leaves it about 4 points.
- **Functions and statements: no floor.** With the v8 provider statements track lines almost exactly, and a function floor adds noise (an untested one-line arrow handler) without adding the error-path signal that branches give.
- **Same numbers in both packages**, so the rule is one sentence in CLAUDE.md §10.

Alternative considered: **90% lines / 85% branches** (Google's exemplary, as the brief proposed). Rejected as the default because it is already met with ~9 points of slack — but it is the right choice if the developer prefers a floor that can never block a feature PR.

## 4. Gaps found, and what happens to each

Uncovered: backend **85 lines in 34 files**, frontend **173 lines in 58 files**. Nearly all are single error or guard lines. Grouped:

### 4.1. Backend — test

| Gap                                  | Where                                                                                                                                                                                                   | Why uncovered                                       | Plan                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `catch → next(error)` in controllers | `admin`, `auth`, `avatar`, `community`, `invitation`, `notification` (×2), `ops`, `settings` (×2) controllers; `requireAuth` (×2)                                                                       | No test makes the service throw an unexpected error | Unit test per controller: service mock rejects → `next` receives that error, no response written          |
| 413 body too large                   | `middleware/errorHandler.ts:72–73`                                                                                                                                                                      | No oversized body sent                              | Integration: a JSON body over the limit → `413` with our message                                          |
| CORS origin that fails `new URL`     | `config/env.ts:31–32`                                                                                                                                                                                   | Only well-formed origins tested                     | Unit: `parseEnv` with an unparseable `CORS_ORIGIN` → error                                                |
| `readBandcampItemId`                 | `ops/backfillBandcampIds.ts:60–75`                                                                                                                                                                      | Only the planner is tested                          | Unit with `fetchLinkMetadata` mocked: found / no id / gone / unreadable (unless §4.3 deletes the file)    |
| Validation edge returns              | `displayName.ts:148`, `postText.ts:61`, `squareImage.ts:76`, `linkMetadata.service.ts:137`, `linkScraper.service.ts:208, 293`, `invite.service.ts:55`, `communityChecks.service.ts:100`                 | One branch of each check not exercised              | Unit test per branch, asserting the result or `AppError`                                                  |
| Remaining branch-only gaps           | `friend`, `comment`, `membership`, `stats`, `pruneDeployments`, `ratingSummary`, `cursor`, `safeError`, `supportedLinks`, `textRules`, `appSettings`, `adminOverview`, `post.service`, `migrateOnStart` | The other side of a `??` / ternary                  | Covered where a real input reaches it; listed in the PR if one proves unreachable (then §4.3 rules apply) |

### 4.2. Frontend — test

| Gap                                                                        | Where                                                                                                                                                                          | Plan                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepareAvatar` canvas path (41% lines)                                    | `lib/avatarImage.ts`                                                                                                                                                           | Unit with `createImageBitmap` and `canvas.toBlob` stubbed: crops to square ≤ 512, WebP when offered, JPEG fallback when Safari returns PNG, `unreadable` when no 2D context / no blob |
| `getCommunityStats`, `getMyStats` (7%)                                     | `api/stats.ts`                                                                                                                                                                 | Unit against the axios instance: URL, `skipErrorToast`, unwraps `data` — pages mock this module, so it never runs                                                                     |
| `isCachedApiRead`, `isRemoteImage` (81%)                                   | `pwa/config.ts`                                                                                                                                                                | The existing test rebuilds them from source text, which v8 can't see. Also call them directly with the same cases                                                                     |
| `browser.open`                                                             | `lib/openInSafari.ts:47`                                                                                                                                                       | Unit: assigns `window.location` (stubbed)                                                                                                                                             |
| Error-message fallbacks ("Can't reach the server", "Something went wrong") | `CommunityPhotoSection`, `AdminSettings`, `CommunitySettings`, `Profile`                                                                                                       | Component: network error / non-Axios error → that copy shown                                                                                                                          |
| Error/notice states not rendered                                           | `CommunitySettings.tsx:261, 524`, `AdminOverview` empty lists, `CreateCommunity.tsx:217`                                                                                       | Component: the failure or empty response → the state on screen                                                                                                                        |
| In-flight and empty-form guards (`if (busy) return`)                       | `Discussion`, `EditCommentSheet`, `LinkCommentForm`, `RatingSheet`, `InvitePanel`, `MyList`, `Notifications`, `Friends`, `CommunityFeed`, `CompleteProfile`, `CreateCommunity` | Reachable: pressing Enter submits the form while the button is disabled. Component: submit twice → one request                                                                        |
| Remaining branch-only gaps                                                 | ~30 files (`notificationCopy`, `requestCache`, `postLinks`, `supportedLinks`, `useDiscussion`, `Sheet` Shift+Tab wrap, …)                                                      | Covered where a real input reaches it                                                                                                                                                 |

### 4.3. Dead-code candidates — delete only with evidence

Code counts as dead only when nothing reaches it: no caller (grep), an unreachable branch, or a leftover from a removed feature. The search for leftovers of rejected features (password auth, `bcrypt`, `password_resets`, Odesli/Songlink, i18n/RTL switching, email) found **none in `src/` of either package**.

| Candidate                                                                                 | Evidence                                                                                                                                                     | Proposal                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/requestCache.ts:211–212` — `if (leastRecent === undefined) break;`                   | Inside `while (memory.size > MAX_MEMORY_ENTRIES)`, so the map is non-empty and `keys().next().value` is never `undefined`. It exists only to narrow the type | Delete the guard; narrow with a type assertion and a comment saying why it holds                                                                                                                                |
| `ops/backfillBandcampIds.ts` (whole script, its test, the `backfill:bandcamp` npm script) | A one-off; DEVELOPMENT.md records the production run as _waiting on the developer_                                                                           | **Open question (§8):** if the production backfill has run, delete it (it can't run usefully again — every new Bandcamp post gets its id at publish time). If not, keep it and test `readBandcampItemId` (§4.1) |

Nothing else qualifies. In particular the frontend `busy` guards are **not** dead (§4.2), and the E2E stand-in branches in `linkScraper.service.ts:29–30, 151` are live under `E2E_SCRAPER_FIXTURES` and are exercised by the Playwright suite, which coverage does not measure — they stay, uncovered.

### 4.4. Exclusions

**No new exclusions.** The existing ones stay, each already commented: backend `src/index.ts` (bootstrap), `src/generated/**`, `*.d.ts`, tests and `src/test/**` (`backend/vitest.shared.ts`); frontend `src/main.tsx`, `*.d.ts`, tests and `src/test/**` (`frontend/vite.config.ts`).

Accepted uncovered code (left in the report, not excluded): `app.ts:31–37` (request logging, switched off under test by design), `env.ts:155–156` (`process.exit` on bad config at import), the backfill's `main()` if the script stays, and the E2E stand-in branches above. Together under 0.5% of the backend — the 95% floor has room for them, which is the point of not setting it at 99%.

### 4.5. What was tested, and what was left (written after implementation)

Tested, each asserting behaviour:

- **Backend:** the controller `catch → next(error)` paths (admin, auth, avatar, community, invitation, notification, ops, settings) and `requireAuth` / `optionalAuth`; the 413 for a JSON body over 100 kB; an unparseable `CORS_ORIGIN`; a display name of combining marks alone (empty key); a discussion body with a non-printable character; an unparseable cover URL in the metadata fetcher and an unparseable href in the scraper.
- **Frontend:** `api/stats.ts`; `prepareAvatar`'s crop, size, WebP and JPEG fallback and both failures; the PWA matchers as imported; `browser.open`; the shared `requestErrorMessage` (one helper now serves the four screens in §4.2's first row); Community Settings' failed save, offline save and failed Make admin; Admin Overview's empty deployment and image lists; the double-submit guard in the rating sheet and the discussion composer.

Left uncovered, deliberately — each is under the floors' margin and none hides an untested user-visible failure:

- **The other in-flight guards** (`EditCommentSheet`, `LinkCommentForm`, `InvitePanel`, `MyList`, `Notifications`, `Friends`, `CommunityFeed`, `CompleteProfile`, `CreateCommunity`). The same one-line pattern as the two tested; a test per copy would repeat the same assertion nine times.
- **Race-only backend branches:** `linkScraper.service.ts:208` (Chromium finishes launching after the 12 s ceiling), `invite.service.ts:55` (a second token collision in a row), `communityChecks.service.ts:100` (a post deleted between two reads). Reaching them takes timing control a unit test would have to fake line by line.
- **`squareImage.ts:76`** — a 256×256 WebP over 100 kB even at quality 40, which no real image produces.
- **The remaining branch-only gaps** in both packages (the other side of a `??` or ternary).

## 5. Files changed

- `backend/vitest.coverage.config.ts` and `frontend/vite.config.ts` — `thresholds: { lines: 95, branches: 92 }`, comments updated.
- New and extended colocated tests per §4.1–4.2.
- Deletions per §4.3, once approved.
- `CLAUDE.md` §10, `docs/tests.md` **and** `docs/tests.docx` (dual-file rule, §14.1) — the new numbers and the standard behind them.
- `.github/workflows/ci.yml` — no change: the thresholds live in the Vitest configs, which the jobs already run.
- `DEVELOPMENT.md` — a new step entry (§13).

No schema, API or screen changes (§§3, 4, 5 of the template: **None**).

## 6. Edge cases & failure modes

- **A future feature PR dips below 95/92.** CI fails, as intended. The fix is tests for that PR's own code — never a lowered floor in the same PR; lowering it needs a new recorded decision.
- **Coverage differs between a local run and CI** (e.g. a stale Prisma client — seen during this measurement, 115 spurious failures until `npx prisma generate`). The gate is CI's number.

## 7. Test scenarios

Every row in §4.1 and §4.2 is a scenario; each asserts behaviour (a returned value, a status code, an error passed to `next`, text on screen, a request count) — no test exists only to execute a line. Done when:

- ✅ `cd backend && npm run test:coverage` — green, lines ≥ 95, branches ≥ 92.
- ✅ `cd frontend && npm run test:unit` — green, lines ≥ 95, branches ≥ 92.
- ❌ A deliberate local check: dropping a threshold-sized chunk of coverage fails the run (verified once by temporarily raising the floor above the measured value, not committed).

## 8. Open questions

1. ~~Numbers~~ — decided 2026-12-14: 95% lines / 92% branches (§9).
2. ~~The Bandcamp backfill~~ — decided 2026-12-14: not yet run in production, so the script stays and gains tests (§9).

Nothing is unresolved.

## 9. Decisions log

| Date       | Decision                                                                                                                                                                             | Reason                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Floors: **95% lines, 92% branches**, both packages                                                                                                                                   | The developer found 80% too low and left the figure to Claude; 90/85 is already met with ~9 points of slack, so it would not act as a gate (§3)                                             |
| 2026-12-14 | Keep `ops/backfillBandcampIds.ts`; nothing to add                                                                                                                                    | The developer has not run the production backfill yet. On a closer look `readBandcampItemId` was already tested; only `main()`, the hand-run entry point, is uncovered, and §4.4 accepts it |
| 2026-12-14 | One `requestErrorMessage` (`frontend/src/lib/errorMessage.ts`) replaces four identical `messageOf` copies (Admin Settings, Community Settings, Profile, the community photo section) | One tested helper rather than four copies of the same untested lines; no behaviour change                                                                                                   |
| 2026-12-14 | The display-name empty-key branch is reachable                                                                                                                                       | A name of combining marks alone (`\u0301 \u0301`) passes the character rule and leaves an empty key, so it is tested, not deleted                                                           |
