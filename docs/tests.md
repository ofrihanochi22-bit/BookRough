### System Testing Strategy & Conventions

### 1. Overview

The testing architecture follows the classic "Testing Pyramid." The base consists of many fast, isolated Unit Tests. The middle contains Integration and Component Tests to verify connected systems. The peak consists of a few slower, highly valuable End-to-End (E2E) tests that simulate real user behavior.

### 2. Types of Tests & Recommended Frameworks

### 2.1. Unit Testing (Backend & Frontend)

- **Description:** The smallest level of testing. You isolate a single function, class, or utility and test it independently from the rest of the application. It verifies that core logic works in a vacuum.
- **Target Areas:** Password hashing utilities, JWT generation functions, data formatting helpers, and complex frontend state reducers.
- **Recommended Framework:Vitest** (or **Jest**). Vitest is highly recommended if you are using modern build tools like Vite for your React app, as it is incredibly fast and shares the exact same API as Jest.

### 2.2. Component Testing (Frontend)

- **Description:** Testing individual React components in a simulated browser environment. You verify that the component renders correctly given specific props and that it responds appropriately to simulated user interactions (like clicking a button).
- **Target Areas:** The Star Rating UI, the "Create Community" form validation, and the Post Card display.
- **Recommended Framework:React Testing Library (RTL)** paired with **Vitest/Jest**. RTL is the industry standard because it encourages you to test your components exactly how a user interacts with them (e.g., finding a button by its text, not by its CSS class).

### 2.3. Integration Testing (Backend)

- **Description:** Testing how different parts of your backend work together. Instead of isolating a function, you test the entire request lifecycle: a request hits the API router, triggers the controller, queries a test database, and returns a JSON response.
- **Target Areas:** Database queries, authentication middleware, and API endpoint responses.
- **Recommended Framework:Supertest** paired with **Vitest/Jest**. Supertest allows you to simulate HTTP requests (GET, POST) directly against your Node/Express application without actually starting a live web server.

### 2.4. End-to-End (E2E) Testing (Full System)

- **Description:** The ultimate sanity check. These tests launch a real browser, navigate to your frontend URL, click buttons, wait for network responses, and verify the final UI state. It tests the frontend, backend, and database all at once.
- **Target Areas:** The core user loops: Logging in, creating a community, and successfully pasting a link to generate a universal recommendation.
- **Recommended Framework:Playwright**. **(Highly Recommended)**. Since you are already installing Playwright to build your backend music link scraper, using it for E2E testing is a massive architectural win. You won't have to learn a new tool (like Cypress), and you keep your dependency weight down.

### 3. Core Testing Conventions

To keep your test suite clean and maintainable, adhere to the following rules:

### 3.1. File Colocation

Keep your tests right next to the code they are testing, rather than burying them in a massive, separate /tests folder. It makes finding and updating them much easier.
- **Backend:** src/services/auth.service.ts -> src/services/auth.service.test.ts
- **Frontend:** src/components/PostCard.tsx -> src/components/PostCard.test.tsx

### 3.2. The "A.A.A." Pattern

Every single test you write must follow the Arrange, Act, Assert pattern to ensure readability.
- **Arrange:** Set up the initial state (e.g., create a mock user, seed the test database).
- **Act:** Execute the function or trigger the event you are testing (e.g., call the login API).
- **Assert:** Check that the outcome matches your expectations (e.g., expect the response status to be 200).
TypeScript
// Example of AAA Pattern
test('should return 400 if email is missing', async () => {
// 1. Arrange
const invalidPayload = { password: 'password123' };

// 2. Act
const response = await request(app).post('/api/auth/register').send(invalidPayload);

// 3. Assert
expect(response.status).toBe(400);
expect(response.body.error).toBe('Email is required');
});

### 3.3. Database State Isolation (Crucial for Integration)

Integration tests must **never** run against your production or local development database.
- Set up a separate test database (e.g., music_app_test_db).
- Before each test suite runs, wipe the database clean and run your schema migrations.
- Tests must not depend on each other. Test A should not fail just because Test B ran first and altered a database row.

### 3.4. Mocking External Boundaries

When writing unit or integration tests, **do not make actual network requests to third-party services.** * If testing the Google OAuth flow, mock the google-auth-library to return a fake verified token.
- Routes that convert a link mock `convertLink` (`services/linkScraper.service.ts`) so it instantly returns a fixed result instead of booting a headless browser; the converter's own unit tests mock Playwright at module level. (Save the real browser interaction for your E2E tests.)
- **E2E and Google sign-in.** E2E cannot sign in with a real Google account (automation is blocked, and it would need a real password in CI). It uses a **Google stand-in** instead: Playwright replaces Google's sign-in script with a stub whose button returns an ID token signed with a throwaway key committed in `e2e/fixtures/`, and the API, started with `E2E_GOOGLE_PUBLIC_KEY`, verifies that token with the same checks it applies to Google's (signature, audience, issuer, expiry). Everything after verification is the real code path. **The API refuses to start with `E2E_GOOGLE_PUBLIC_KEY` set unless `NODE_ENV=test`**, and a unit test proves it. Detail: `docs/features/auth-flow-e2e.md`.
- **E2E and squigly.link.** E2E uses a **scraper stand-in**: the API, started with `E2E_SCRAPER_FIXTURES` pointing at `e2e/fixtures/scraper-stand-in.json`, returns canned conversions, and any link the file does not list behaves like an outage. **The API refuses to start with it set unless `NODE_ENV=test`.** One link is listed under `live` and goes to the real converter; the only test that sends it is skipped unless `RUN_LIVE_E2E=1`, which `main.yml` sets on the nightly schedule only. Detail: `docs/features/posts-feed.md` §4.2.

### 3.5. Test Both the Good Path and the Bad Path

This is the convention that matters most in this project, and the one most often skipped.

For every unit of behaviour, the happy path is the **cheapest** test to write and the **least** informative. Production breaks on the paths nobody exercised: the malformed payload, the expired token, the resource deleted between load and click, the third-party service that timed out.

The rule: **every scenario named in the feature specification gets a test, and the failure scenarios are named explicitly, one by one.** A feature specification that lists "handles errors" has not specified anything. It must list *which* errors, *what triggers* each, and *what the user sees*.

A pull request containing only happy-path tests is sent back for revision, regardless of its coverage percentage.

### 3.6. Coverage Threshold

- **95% line coverage and 92% branch coverage are enforced in CI** in both packages, via the Vitest coverage reporter (v8 provider). Falling below either fails the build and blocks the merge. It is measured over *every* suite that exercises a package, not one of them — see §4.1.
- **Why these numbers.** Google's published code-coverage guidance calls roughly 60% acceptable, 75% commendable and 90% exemplary. Measured on 2026-12-14, both packages already stood near 99% of lines, so a 90% floor would never have tripped. The floor sits a few points below the measured level instead: a normal feature PR, tested as §3 requires, moves the total by tenths of a point, while real erosion fails the build. The branch floor exists because uncaught error branches are exactly what §3.6 cares about. Lowering either number needs a new recorded decision (docs/features/coverage-threshold.md).
- The threshold is a **floor that catches untested branches, not a target to be gamed**. Never write an assertion-free test whose only purpose is to execute a line and lift the number. Such a test is worse than no test: it consumes maintenance effort and provides false confidence.
- Files genuinely not worth testing — the generated Prisma client, configuration barrels, `main.tsx` — are excluded in the Vitest config, each with a comment explaining why. Excluding a file is honest; padding it is not.

### 4. Continuous Integration & Delivery

CI is enforced through two GitHub Actions workflows. The split exists because different test layers have very different costs, and a pull-request pipeline that takes ten minutes stops being used.

### 4.1. `pr.yml` — gates every Pull Request

Triggered on every pull request targeting `main`. **All five jobs must pass before the PR can be merged**, enforced through a GitHub branch protection rule on `main`, not merely by convention.

| Job | Command | Purpose |
|---|---|---|
| `lint` | `npm run lint` | ESLint across both packages |
| `typecheck` | `tsc --noEmit` | Type errors caught before runtime |
| `test:unit` | `npm run test:unit` | Unit tests, both packages. The frontend's floors (95% lines, 92% branches) are applied here, because the frontend has a single suite |
| `test:integration` | `npm run test:integration` + `npm run test:coverage` | Supertest against a `postgres:16` service container running `music_app_test_db`, freshly migrated — followed by the backend's floors (95% lines, 92% branches), measured over both backend suites together |
| `secrets` | `gitleaks git` (pinned Docker image) | Every commit reachable from the PR scanned for keys and tokens; reviewed false positives by fingerprint in `.gitleaksignore`; fails on zero commits scanned (`docs/features/production-hardening.md` §3.6) |

Jobs run in parallel. Target wall-clock for the whole workflow is **under roughly three minutes**, so the feedback loop stays fast enough to actually use.

**Why the backend's floor is measured in the integration job rather than the unit job.** The backend's two suites run separately and deliberately so: they have very different costs, and only one of them needs a database. But coverage measured over one suite alone misrepresents the other — `app.ts`, the middleware and the route files are fully exercised by Supertest and report 0% under the unit config. A floor applied to that number would fail the build on correct code, and the tempting way out, excluding those files, is precisely the gaming §3.6 forbids. So the gate runs both suites in one pass, in the job that already has Postgres, through `backend/vitest.coverage.config.ts`. The frontend has one suite and needs none of this.

### 4.2. `main.yml` — runs after merge and nightly

Triggered on pushes to `main` and on a nightly schedule. Runs everything in `pr.yml`, plus:

| Job | Command | Purpose |
|---|---|---|
| `test:e2e` | `playwright test` | The full end-to-end suite against a built frontend and a live backend |
| `test:docker` | `docker build` + `docker run` | Builds the backend image, runs it against an empty Postgres, and checks health, migrations, the security headers, that Chromium launches inside it, and graceful shutdown (`docs/features/backend-docker.md` §5) |
| `prune-deployments` | `node backend/src/ops/pruneDeployments.ts` | After both suites, on push and nightly: keeps only the live production deployment and its rollback target; a dry run until `PRUNE_DEPLOYMENTS=delete` (`docs/features/deployment-pruning.md`) |

**Why E2E is deliberately kept off the pull-request path:** installing browser binaries and driving real user flows costs several minutes, and E2E is by a wide margin the flakiest layer. A flaky test that blocks every merge gets ignored or disabled, which is worse than having no test. Catching a regression at merge time rather than at PR time is the accepted trade-off, and it is the standard arrangement in the industry for exactly this reason.

The nightly run exists because the scraper depends on a live external site. A layout change at squigly.link can break the core feature without a single line of our code changing, and the nightly E2E run is what discovers it: on the schedule it sets `RUN_LIVE_E2E=1`, enabling the one test that posts a known track through the real squigly.link (Chromium project only).

The E2E job sets `RATE_LIMITS_DISABLED=true`, because the suite signs in dozens of times from one address; the API accepts it only under `NODE_ENV=test`. Backend suites run with the limits off too, and `rateLimits.integration.test.ts` switches them back on (`docs/features/production-hardening.md` §3.1). It also sets `TUTORIAL_ENABLED=false`, so the golden loops never meet the onboarding walkthrough or its tips; those are covered by component and integration tests (`docs/features/onboarding-tutorial.md` §7).

**A red `main` or a red nightly run takes priority over starting the next feature.** A broken main branch that is allowed to stay broken defeats the entire purpose of the gate.

### 4.3. Continuous Delivery

Deployment is **not** automated from CI at this stage. `main` is kept deployable at all times, and the deploy itself is triggered deliberately. The hosting provider and the eventual deploy mechanism are a Phase 6 decision — see `docs/deployment.md` §3.

### 5. Definition of Done for a Feature

A feature is Done only when **all** of the following hold:

- Unit tests cover every service function's success case and every error branch it can throw.
- Integration tests cover every new endpoint's success case plus `400`/`422`, `401`, `403`, and `404` as applicable.
- Component tests cover every new interactive screen: renders, validates, shows its error state.
- E2E tests cover the feature only if it forms part of a golden user loop. Do not duplicate at the E2E layer what an integration test already proves.
- Every scenario listed in the feature specification has a corresponding test.
- The full suite passes and coverage is at or above the threshold.
- `DEVELOPMENT.md` has been updated with what was built and how to verify it.

Tests are never deferred to a follow-up pull request. A feature merged without its tests is not a delivered feature; it is a liability that someone has agreed to pay for later.

