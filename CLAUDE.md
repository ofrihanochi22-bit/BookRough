# CLAUDE.md — BookRough Working Agreement

This file is the working contract between the developer and Claude. Read it before touching any code in this repository. The full feature roadmap lives in [DEVELOPMENT.md](DEVELOPMENT.md).

---

## 1. Project overview

**BookRough** is a social platform that lets friend groups share, rate, and discuss music recommendations across different streaming services. The "magic" feature is automatic universal-link conversion: a user pastes a Spotify link, and a friend on Apple Music sees an Apple Music link in the same post. Conversion is performed server-side via a Playwright headless browser scraping `squigly.link`.

**Audience and delivery target.** This is a portfolio / learning project that is also intended for genuine use by a small group of friends. It therefore has to end up as a real, deployed website that works in two forms:

1. A desktop browser experience.
2. An **installable PWA** — added to the iPhone home screen from Safari and launched full-screen, with no browser chrome.

"It works on my machine" is not the finish line. Every decision should keep a real deployment reachable.

---

## 2. Tech stack

**Frontend** (`frontend/`)

- React + Vite + TypeScript
- Tailwind CSS for styling
- Zustand for global state (auth session, preferred streaming service)
- `@react-oauth/google` for the Google login popup
- React Router for routing
- Axios for HTTP
- `vite-plugin-pwa` (Workbox under the hood) for the installable, offline-capable PWA — see §16

**Backend** (`backend/`)

- Node.js + Express + TypeScript
- Prisma ORM on PostgreSQL
- `jsonwebtoken` for app session tokens (HttpOnly cookie)
- `google-auth-library` for verifying Google identity tokens server-side — the only auth mechanism; `bcrypt` has been removed from the stack because no passwords exist (§5)
- `playwright` (headless Chromium) for the link-conversion scraper
- `p-limit` to cap concurrent Chromium instances — see §7
- `express-rate-limit` for four request-limit tiers, counted in each instance's memory — see docs/features/production-hardening.md
- `sharp` to re-encode an uploaded photo — a user's or a community's — to a 256×256 WebP without metadata, the one image-processing dependency (docs/features/avatar-upload.md, docs/features/community-photo.md)
- Pino for structured logging
- Zod for request validation

**Database**

- PostgreSQL (single instance, separate `music_app_test_db` for integration tests)

**Tests**

- Vitest as test runner
- React Testing Library for components
- Supertest for backend integration tests
- Playwright for E2E

**Code quality (repo root)**

- ESLint + Prettier, shared config across both packages
- Husky + `lint-staged` — pre-commit hook runs lint and format on staged files only
- `commitlint` with `@commitlint/config-conventional` — a commit-msg hook rejects any message that is not a valid Conventional Commit, so §11 is enforced mechanically rather than by discipline
- `gitleaks` (a pinned Docker image) scans the full git history in CI's `secrets` job; reviewed false positives are listed by fingerprint in `.gitleaksignore`

**Infra**

- Docker (backend image is based on `node:24.21.0-bookworm-slim` plus only Chromium's headless shell and its system libraries, installed by the `playwright` package so the browser always matches it — kept small because every Vercel deployment stores a copy; non-root, `tini` as PID 1, migrations on start — docs/deployment.md §3.5, docs/features/deployment-storage.md)
- GitHub Actions for CI — see §10 for exactly what gates a merge
- Vercel (Hobby) hosts the site on one origin — the Vite build plus the backend `Dockerfile` on its Container Runtime, routed by `vercel.json` — and Neon (Free) holds production Postgres, both in Frankfurt (§16)

**Explicitly rejected alternatives** (do not reintroduce without a new decision):

- **Odesli / Songlink API** for link conversion. The service has been degraded for months and does not return links for most platforms. `squigly.link` + Playwright is the chosen path. (`docs/general.md` originally suggested Odesli; that has been corrected.)
- **MongoDB.** The data is relational. PostgreSQL + Prisma, full stop.
- **i18n / RTL.** The UI is English-only — see §8.
- **Uploads beyond two photos.** A user's own photo and a community's photo (since 2026-11-22) are the only uploads, both re-encoded server-side and stored in Postgres — see §8. No storage bucket or CDN.
- **Email/password login, and any second identity provider.** Google Sign-In only — see §5. `bcrypt` and `password_resets` are gone.
- **Storing user email addresses.** Deliberate data minimisation — see §5. Do not add an email column back without a new recorded decision.

---

## 3. Repository layout

```
/
├── backend/
│   ├── prisma/             ← schema.prisma, migrations
│   ├── src/
│   │   ├── routes/         ← thin HTTP route definitions (+ their *.integration.test.ts)
│   │   ├── controllers/    ← Zod validation + service calls
│   │   ├── services/       ← business logic, no req/res
│   │   ├── middleware/     ← auth, error handler
│   │   ├── utils/          ← AppError, response wrappers, logger, public mappers
│   │   ├── config/         ← environment parsing
│   │   ├── db/             ← Prisma client, migrate-on-start
│   │   ├── ops/            ← CI-run scripts (pruneDeployments.ts)
│   │   ├── test/           ← test setup and helpers, not tests
│   │   ├── types/          ← ambient type declarations
│   │   ├── app.ts          ← Express app
│   │   └── index.ts        ← bootstrap
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── pages/          ← screen-level components (one per UC screen)
│   │   ├── components/     ← reusable UI
│   │   ├── stores/         ← Zustand stores
│   │   ├── api/            ← axios client + per-resource API modules
│   │   ├── hooks/          ← React hooks
│   │   ├── lib/            ← pure helpers, no React
│   │   ├── pwa/            ← service-worker configuration
│   │   ├── test/           ← test setup and helpers, not tests
│   │   └── App.tsx
│   ├── public/             ← PWA manifest + icon set (see §16)
│   ├── scripts/            ← hand-run tools (render-icons.mjs), never in the build
│   ├── index.html
│   └── vite.config.ts
├── e2e/                    ← Playwright end-to-end suite, its own package (§10)
├── docs/
│   ├── <spec>.docx         ← foundational specs: .docx + parallel .md (see §14.1)
│   ├── <spec>.md
│   ├── features/           ← per-feature specs, Markdown only (see §14.2, §15)
│   │   ├── _TEMPLATE.md
│   │   └── <feature>.md
│   └── manual-tests/       ← manual test session logs, Markdown only
├── docker/postgres-init/   ← creates music_app_test_db in the local Postgres
├── .github/workflows/      ← pr.yml (gates merge) + main.yml (adds E2E and the Docker image), both calling ci.yml — see §10
├── .claude/skills/         ← project skills (/vercel-usage, /vercel-image-cleanup — §16)
├── .husky/                 ← pre-commit (lint-staged) + commit-msg (commitlint)
├── docker-compose.yml      ← local Postgres only; never a deployment artifact
├── vercel.json             ← production routing: /api/* to the backend container, the rest to the Vite build (§16)
├── package.json            ← root: quality tooling only, not an npm workspace
├── CLAUDE.md               ← you are here
├── DEVELOPMENT.md          ← step-by-step roadmap (UPDATE THIS)
├── HANDOFF.md              ← where the project stands, for picking it up after a break
└── README.md
```

---

## 4. Architecture conventions

### Backend layering (strict)

```
Router → Controller → Service → Prisma
```

- **Router**: route definition only. No logic.
- **Controller**: parses + validates `req.body` / `req.params` with Zod, calls a service, formats the response. Handles `req` / `res`.
- **Service**: business logic. **Never sees `req` or `res`.** Takes raw arguments, returns raw data, throws `AppError` on failure.
- **Prisma client** is the only thing that touches the DB. Never write raw SQL unless the query genuinely cannot be expressed in Prisma.

### Errors

- One `AppError` class extending `Error` with `(message: string, statusCode: number)`.
- One central Express error-handling middleware registered last. Every controller calls `next(err)` instead of writing error responses inline.
- Convert Prisma errors (e.g. unique constraint `P2002`) into friendly `AppError`s. **Never leak raw DB errors to the client.**

### API response shape

Every JSON response uses one of these two shapes:

```json
// success
{ "status": "success", "data": { ... } }

// error
{ "status": "error", "code": 404, "message": "Community not found." }
```

### Frontend conventions

- One axios instance with an interceptor that:
  - On `401`: clears the auth store and redirects to `/` (the Welcome screen). There is no `/login` route — sign-in lives on Welcome (§5, §8).
  - On any `4xx`/`5xx`: shows a toast with the backend's `message`.
- Wrap the routed app in a React Error Boundary so a component crash shows a localized fallback instead of a white screen.

### Logging

- Pino, with levels `ERROR` / `WARN` / `INFO` / `DEBUG`.
- Every log line includes `timestamp`, `level`, `context` (module name), `message`.
- Include `userId` in metadata when relevant. **Never log passwords, tokens, or raw PII.**
- `console.log` is banned in committed code.

---

## 5. Authentication conventions

Full detail in [docs/auth.md](docs/auth.md) (companion `docs/auth.docx`).

- **Google Sign-In is the only authentication method.** No email/password login, no password hashing, no password recovery. Sign-up and login are **two choices** — "Sign in" and "Create account" — above one Google button (reversed from "the same button" on 2026-11-08, manual-test note N9; docs/features/sign-in-sign-up.md).
- The account key is the Google **`sub` claim**, stored as `users.google_sub` (unique). Not the email.
- Flow:
  1. Frontend uses `@react-oauth/google` `<GoogleLogin>` to obtain a Google identity token.
  2. Frontend `POST`s the token to `/api/auth/google`, with the chosen `intent` (`signin` / `signup`).
  3. Backend verifies the token with `google-auth-library` (audience = `GOOGLE_CLIENT_ID`).
  4. Backend reads `sub` and `picture`, looks up the user by `google_sub`, and creates a row if none exists — unless the intent is `signin`, which never creates: it answers `404` and the frontend offers "Create account". The picture is kept only until onboarding, or afterwards if the user chose it (docs/features/onboarding.md §3) — including re-choosing it later on My Profile with a fresh Google sign-in (docs/features/profile-settings.md §4).
  5. Backend issues the app JWT as an `HttpOnly`, `Secure` cookie named `token`, plus `needsOnboarding`.
  6. Users needing onboarding are routed to **Complete Your Profile** to set `display_name` and `preferred_service` before the dashboard is reachable.
- **Account collision cannot occur.** One provider, one unique key, no merge logic.

### 🔴 The email address is never stored

The Google identity token carries an `email` claim. **Read it for verification, then discard it.** It is never written to the database, never logged, and never returned by any endpoint — including the admin area (§17).

This is a deliberate data-minimisation decision by the product owner. Accepted consequences:

- The application can **never send email** to a user.
- A user who loses their Google account **cannot be recovered**, and support cannot identify them.
- There is no address to leak, so a database breach exposes no personal contact data.

**Honest limit:** this reduces _incidental_ exposure and removes a class of breach. It is **not** a cryptographic guarantee against the operator, who runs the server and can change the code. The protection is that the data does not exist.

**Enforcement rule:** never return a raw Prisma user object. Every endpoint serialises through an explicit `toPublicUser` mapper, field by field, so a column added later cannot leak by accident.

---

## 6. Database

The schema is defined in `backend/prisma/schema.prisma`. The full table-by-table contract is in [docs/tables.md](docs/tables.md) (companion `docs/tables.docx`). **Eighteen tables** in total:

`users`, `communities`, `community_members`, `community_bans`, `friends`, `posts`, `ratings`, `bookmarks`, `app_settings`, `setting_changes`, `community_invitations`, `notifications`, `user_avatars`, `comments`, `ops_snapshots`, `daily_app_opens`, `community_post_checks`, `community_photos`.

- `community_members.role` is `OWNER` / `ADMIN` / `MEMBER`, with exactly one `OWNER` per community enforced by a hand-written partial unique index in a migration (Prisma cannot express it). Use migrations only — `prisma db push` would drop that index.
- `ratings.score` is limited to 1–10 by the hand-written CHECK `ratings_score_range` in the `add_ratings` migration — likewise invisible to Prisma and to `prisma migrate diff` (docs/features/rate-post.md §3).
- `friends` holds one row per pair of users in either direction, guarded by two hand-written objects in the `add_friends` migration: the unique index `friends_one_per_pair` (on the LEAST and GREATEST of the two ids) and the CHECK `friends_not_self` — likewise invisible to Prisma (docs/features/friend-requests.md §3).
- `community_bans` holds people removed from a community; it is what stops them rejoining through an invite link (docs/features/communities-membership.md).
- `community_invitations` holds pending in-app invitations from a community's admins to their friends; a ban blocks them too (docs/features/invite-friends.md).
- `posts` holds community posts and direct recommendations: `community_id` is nullable, and exactly one of it and `recipient_id` is set, guarded by two hand-written CHECKs in the `add_direct_recommendations` migration, `posts_one_target` and `posts_not_self` — likewise invisible to Prisma. `recipient_id` must stay `Cascade`, because `SetNull` would break the first (docs/features/direct-recommendations.md §3).

- `posts` also holds **link-only posts** (Bandcamp, SoundCloud, YouTube videos): exactly one of `source_service` and `link_platform` is set, guarded by the hand-written CHECK `posts_one_source`, and `posts_link_only_unconverted` keeps a link-only post never pending and without universal links — both in the `add_link_only_posts` migration, invisible to Prisma (docs/features/link-only-posts.md §3).

- `notifications` is the in-app inbox (UC-21): the hand-written partial unique index `notifications_one_open_group` keeps one unread `COMMUNITY_POSTS` group per reader and community — it is the target of the grouping upsert, which is raw SQL because Prisma cannot target a partial index — and the CHECK `notifications_count_positive` guards `count`; both in the `add_notifications` migration, invisible to Prisma. What a reader sees is filtered when read, never by deleting (docs/features/notifications.md §3). A `COMMUNITY_REMOVED` row carries the deleted community's name in `community_name` and no community or post, guarded by the hand-written CHECK `notifications_removed_shape` in the `add_community_removed_notification` migration, likewise invisible to Prisma (docs/features/admin-delete.md §3).

- `user_avatars` holds an uploaded profile photo — only the server's own 256×256 WebP re-encode, never the uploaded bytes — and reaches clients through `users.profile_picture_url` = `/api/users/<id>/avatar?v=<ms>` (docs/features/avatar-upload.md §3).

- `comments` holds the discussion on a post (UC-22): a post comment, or a reply in one flat thread under a review (`rating_id`) or a post comment (`parent_id`). The hand-written CHECKs `comments_one_thread` and `comments_body_or_deleted` in the `add_comments` migration, and the partial unique index `notifications_one_open_reply_group` in `add_comment_reply_group` (the target of the reply-grouping upsert), are invisible to Prisma (docs/features/discussion-threads.md §3).

- `ops_snapshots` holds what the ops tools read (Vercel's storage meters, the deployments, the registry images) for Admin → Overview, kept 90 days; `daily_app_opens` is one row per UTC day of anonymous app-open counts, with no column that refers to a person. Their CHECKs `ops_snapshots_deleted_nonneg` and `daily_app_opens_nonneg`, in the `add_ops_overview` migration, are invisible to Prisma (docs/features/admin-overview.md §3).

- `community_photos` holds a community's uploaded photo, through the same pipeline as `user_avatars`; clients see `/api/communities/<id>/photo?v=<ms>`, built from `communities.photo_updated_at`, which is written with the row in one transaction (docs/features/community-photo.md §3).

- `community_post_checks` holds the community posts a user has checked, one row per user and post; `users.community_checks_since` is the clean start before which no post counts as unchecked (docs/features/community-unchecked.md §3).

- `posts.bandcamp_item_id` holds a Bandcamp post's album or track id for its embedded player, read from the page at publish time and never serialised except inside `embed.url`; the hand-written CHECK `posts_bandcamp_item_id_shape` (digits only, and only on a Bandcamp post), added in `add_bandcamp_item_id` and corrected in `fix_bandcamp_item_id_check` to compare with `IS NOT DISTINCT FROM` so a NULL `link_platform` can't pass it, is invisible to Prisma (docs/features/in-app-player.md §3).

- `posts.auto_retry_count` counts the automatic conversion attempts the sender's app has used on a pending post, at most 4, guarded by the hand-written CHECK `posts_auto_retry_count_range` in the `add_post_auto_retry_count` migration, invisible to Prisma; clients see `autoRetriesLeft` (docs/features/conversion-auto-retry.md §3).

- `password_resets` **was removed** — no passwords, no email, nothing to reset (§5, withdrawn UC-17).
- `users` has **no `email`, no `password_hash`, and no `username`**. The one user-chosen name is `display_name` — any language, editable, unique through a hidden `display_name_key` (docs/features/google-auth.md §3). The account key is `google_sub`; `role` (`USER` / `ADMIN`) gates the admin area and is set directly in the database, never through an API. Three nullable timestamps — `walkthrough_seen_at`, `save_tip_seen_at`, `list_tip_seen_at` — record the onboarding tutorial, and reach only the user themself as `tutorial` flags in the session (docs/features/onboarding-tutorial.md).
- `app_settings` holds the admin area's three presentation settings (one row per setting ever changed; a missing row is the default) and `setting_changes` their history, which outlives the admin's account (docs/features/admin-panel.md §3.2).

Always create migrations via `npx prisma migrate dev --name <descriptive-name>`. Never edit a migration after it has been applied; create a new one.

---

## 7. Link converter (Playwright)

- Lives in `backend/src/services/linkScraper.service.ts`.
- Headless Chromium with `--no-sandbox --disable-setuid-sandbox --disable-dev-shm-usage`.
- Block `image`, `stylesheet`, `font`, `media` requests to save memory and time.
- `page.waitForSelector` timeout = **8 seconds**, not the default 30.
- Browser is closed in a `finally` block — always.
- **Fail gracefully**: if scraping throws, save the post with `original_url` only and a `conversion_pending` flag. Don't drop the user's content. Only a link we can tell is wrong is refused (UC-11 `422`): one that is not a track or album on a supported service — checked before Chromium launches — or one squigly.link answers "could not be found" for (docs/features/posts-feed.md §4).
- **Links that skip the converter** (docs/features/link-only-posts.md): Bandcamp and SoundCloud links never reach squigly; their title, artist and cover come from SoundCloud oEmbed or the Bandcamp page's `og:` tags — fixed hosts only, no redirects followed, 4 s per request, a byte cap — and only the platform's own "not found" refuses one. A YouTube link still converts: a result with no service but YouTube (a live session, KEXP, Tiny Desk) is kept as a video post, and a YouTube "could not be found" is saved as a video unless YouTube oEmbed confirms it is gone.
- **Concurrency cap**: wrap the scrape in `p-limit(2)`. Each Chromium instance costs real memory, and the deployment target is a small/free tier. Two simultaneous posts is the ceiling; the third waits — and its wait counts toward the 12-second ceiling below. With two already waiting, a new conversion is answered `busy` at once and the post is saved pending; the sender's app then retries it on its own, at most four times (docs/features/conversion-auto-retry.md).
- Production runs inside the backend Docker image: a slim Node base with Chromium's headless shell and its system libraries, nothing more (docs/features/deployment-storage.md).

### Latency budget and posting UX

Scraping a live site in a headless browser takes **3–8 seconds**. That is inherent to the approach and cannot be optimised away.

- The original PRD non-functional requirement of "conversion under 2 seconds" was **written for the Odesli API and is void**. The replacement budget is: **p95 under 10 seconds end-to-end, hard ceiling 12 seconds** before the request is abandoned and the post is saved as `conversion_pending`.
- **The posting flow is synchronous and blocking.** The user presses Submit, sees a spinner with progress copy, and the post is born complete. We are not doing optimistic insert + background job + polling; the extra machinery is not worth it at this scale.
- Because the wait is long and visible, the spinner is a designed state, not a default one: show what is happening ("Finding this track on other services…"), and never leave the button in an ambiguous state.
- If the ceiling is hit, the post still saves. The user sees the post with their original link and a quiet "other services unavailable" note — not an error dialog, and never a lost draft.

---

## 8. Frontend screens

The full screen catalog is in [docs/frontend screens.md](<docs/frontend screens.md>) (companion `docs/frontend screens.docx`). **Nineteen screens**, five groups:

- **Auth & Onboarding**: Welcome (a "Sign in" / "Create account" switch above one Google button), Complete Your Profile.
- **Main Navigation & Social**: Communities Dashboard (home), Global Search, Friends & Requests, Public User Profile, Recommendations (direct, friend to friend), Notifications (from the bell on Home).
- **Community & Music**: Community Feed, Create Community, Community Settings & Members, Post Detail / Feedback, Join Community (invite preview), Community Stats.
- **Personal**: My List (Listen Later), Submit Rating modal, My Profile / Settings, Your Stats.
- **Administration**: the Admin screen (users, communities, settings) — admins only (§17).

Registration, Login, Forgot Password, and Create New Password screens were **withdrawn** when email/password auth was dropped (§5).

### UI conventions

- **Language: English only.** All UI copy, labels, errors, and empty states are in English. There is **no i18n layer and no RTL support** — do not add `react-i18next`, do not add `dir` switching, do not write translation keys. A hardcoded English string is the correct implementation.
- **User-written text keeps its own direction** (approved 2026-11-22, docs/features/manual-test-fixes-1122.md §5.1). This is the one exception to "no `dir` switching": a paragraph of user text (description, comment, review, song title or artist) gets `dir="auto"`, a name in a row or an English sentence is wrapped in `<bdi>` (or `isolate()` from `lib/bidi.ts` when the sentence is a string), and free-text inputs get `dir="auto"`. It lays out user content only; the UI's own direction never changes, and no `dir` goes on the page root.
- **Mobile-first.** Write the base Tailwind classes for a phone viewport and add `sm:` / `md:` / `lg:` upward. The primary target device is an iPhone running the installed PWA; the desktop browser is the secondary layout. Verify at 375px width before anything else.
- **Touch targets** are at least 44×44px, because the primary surface is a phone. **One declared exception:** the rating sheet's row of ten stars, about 34×44px each at 375px — the developer's choice for the Mixtape redesign (2026-11-09), mitigated by an edge-to-edge row, dragging across it, arrow keys, and an "N/10" readout before Submit (docs/features/ui-redesign.md §5.10). No other control may go below the rule without its own recorded decision.
- **Two uploads: a user's photo and a community's photo.** Profile pictures default to **generated avatars**: initials derived from the display name over a background colour derived deterministically from the entity's id, so the same user or community always renders the same colour. A user may instead choose their Google photo (during onboarding, or later with a fresh Google sign-in), or **upload a photo on My Profile** — reversed from "no uploads" on 2026-11-08, manual-test note N10. The browser shrinks it, the server re-encodes it with `sharp` to a 256×256 WebP without metadata, and it is stored in Postgres (docs/features/avatar-upload.md). Community covers are generated too, unless a community's admins **upload a photo** in Community Settings or on Create Community — reversed from "covers stay generated" on 2026-11-22, parked idea D5 — through the same pipeline (docs/features/community-photo.md). There is no other upload, and no storage bucket.
- **Loading is a designed state.** Every screen that waits on the network has an explicit skeleton or spinner, not a blank area. This matters most on the post-submit flow (§7), where the wait is genuinely several seconds.

---

## 9. Use cases

The full UC list (UC-1 through UC-20) is in [docs/use cases.md](<docs/use cases.md>) (companion `docs/use cases.docx`). **Every feature must trace back to a UC.** Cite the UC number in commit messages, PR descriptions, and DEVELOPMENT.md entries.

- **UC-17 is withdrawn** (password reset). Its number is kept, not reused, so UC-18 keeps its identity.
- **UC-19 is new**: the administrative area — see §17.
- **UC-20 is new**: direct recommendations between friends, side by side with community posting (docs/features/direct-recommendations.md).
- **UC-21 is new**: the in-app notification center — new community posts, direct recommendations, ratings, friend requests and invitations (docs/features/notifications.md). No push, no email.
- **UC-22 is new**: discussing a recommendation — comments on a post and replies in a flat thread under a review or a comment, with the person replied to notified (docs/features/discussion-threads.md).
- **UC-23 is new**: listening to a recommendation inside the app — "Play here" on a Bandcamp, SoundCloud or YouTube video post opens the platform's official player in one bar docked above the router, so the song keeps playing across screens; converted songs are out of scope, and background audio on iOS is not guaranteed (docs/features/in-app-player.md).
- **UC-24 is new**: viewing stats — a community's top sharers, raters, best taste and top-rated songs for every member, and a user's own most active community, friend exchanges and taste, seen only by them. All-time, computed when read, no new table (docs/features/analytics.md).
- **UC-19 and UC-21 were amended** so the admin can delete a user or a community, whose members are told with a `COMMUNITY_REMOVED` notification (docs/features/admin-delete.md). No new UC number.
- **UC-9 and UC-19 were amended** for community photos: admins upload one on Create Community or in Settings, and the site admin can remove it (docs/features/community-photo.md). No new UC number.
- **UC-19 was amended** with Admin → Overview: a read-only page of storage limits, deployments, images, last deletions and app counts, fed by the ops tools' snapshots and by Postgres (docs/features/admin-overview.md). No new UC number.
- **UC-20 was amended** with a third Recommendations list, "Communities": other members' community posts the user hasn't checked yet (docs/features/community-unchecked.md). No new UC number.
- **UC-20 was amended** again: the recipient archives a received item in place of hiding it, and can unarchive it from an archive at the top of Received (docs/features/archive-recommendations.md). No new UC number.
- **UC-11 was amended** for link-only posts: Bandcamp, SoundCloud and live YouTube videos, shared without conversion in both posting targets (docs/features/link-only-posts.md). No new UC number.

---

## 10. Testing rules

- **File colocation**: `auth.service.ts` → `auth.service.test.ts` next to it. No global `/tests` folder.
- **AAA pattern**: every test reads as Arrange → Act → Assert.
- **Test database**: integration tests run against `music_app_test_db`, wiped and migrated before each suite. Never against the dev DB.
- **Mock external boundaries** in unit/integration: mock `google-auth-library`, mock the Playwright scraper. Save real browser interaction for E2E.
- Pyramid: many unit tests, fewer integration tests, a small handful of E2E tests covering the golden user loops (register → login → create community → post link → rate).

### What a feature must cover before it is Done

A feature is not finished when it works. It is finished when the following exist, each exercising **both the happy path and the failure paths**:

| Layer       | Tool         | Required coverage                                                                                                                 |
| ----------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | Vitest       | Every service function: the success case **and** every `AppError` branch it can throw.                                            |
| Integration | Supertest    | Every new endpoint: success, `400`/`422` invalid payload, `401` unauthenticated, `403` wrong permissions, `404` missing resource. |
| Component   | Vitest + RTL | Every new interactive screen or form: renders, validates, and shows the error state.                                              |
| E2E         | Playwright   | Golden loops only. Do not write an E2E test for something an integration test already proves.                                     |

Bad-path tests are not optional padding — for this project they are the point. A PR with only happy-path tests gets sent back.

### Coverage threshold

- **95% line coverage and 92% branch coverage are enforced in CI** in both packages via the Vitest coverage reporter, and a drop below either fails the build and blocks the merge. The bar sits above the "exemplary" 90% of Google's published coverage guidance and a few points under where both packages stand, so it trips on real erosion and not on a normal feature (docs/features/coverage-threshold.md, decided 2026-12-14). Lowering it needs a new recorded decision, never a change inside a feature PR. It is measured over **every suite that exercises a package**, not one of them: the backend's floor runs both its unit and integration suites in a single pass (`backend/vitest.coverage.config.ts`), because measuring either alone reports 0% for files the other covers. Full reasoning in `docs/tests.md` §4.1.
- The threshold is a floor to catch untested branches, **not a target to game**. Never write an assertion-free test that merely executes a line to lift the number. If a file is genuinely not worth testing (generated Prisma client, config barrels, `main.tsx`), exclude it in the Vitest config with a comment explaining why — do not pad it with fake tests.

### CI gates (GitHub Actions)

Two workflows. The five shared jobs are defined once in the reusable `ci.yml`, which both call, so they show as `checks / <job>`:

**`pr.yml` — runs on every pull request. All five jobs must be green to merge:**

1. `lint` — ESLint across both packages.
2. `typecheck` — `tsc --noEmit` across both packages.
3. `test:unit` — Vitest unit tests, both packages. The frontend's coverage threshold is applied here.
4. `test:integration` — Supertest against a `postgres:16` service container running `music_app_test_db`, then the backend's coverage threshold over both of its suites.
5. `secrets` — `gitleaks` over every commit reachable from the PR; it also fails when it scans no commits.

Target wall-clock for the whole PR workflow is **under ~3 minutes**, so the feedback loop stays usable.

**`main.yml` — runs on push to `main` and on a nightly schedule:**

- Everything in `pr.yml`, plus `test:e2e` — the full Playwright suite against a built frontend and a live backend — and `test:docker`, which builds the backend image and runs it against an empty Postgres (health, migrations, security headers, graceful shutdown) — and `prune-deployments`, which keeps only the live Vercel production deployment and its rollback target (a dry run until the repository variable `PRUNE_DEPLOYMENTS` is `delete`; docs/features/deployment-pruning.md).

E2E is deliberately kept off the PR path: installing browsers plus running real flows costs many minutes and is the flakiest layer. Catching a regression at merge time rather than at PR time is the accepted trade-off. **If a nightly or post-merge E2E run goes red, fixing it takes priority over starting the next feature.**

---

## 11. Git workflow

### 🔴 Claude owns git entirely. The developer runs no git commands.

Every git and GitHub operation in this project is Claude's responsibility: creating branches, staging, committing, pushing, opening pull requests, filling in the PR body, **merging, and deleting branches**. The developer never types `git` anything.

**The developer's role is to decide _when_. Claude's role is to execute.** The developer says "merge it" or "close that branch"; Claude does the rest.

- **Never tell the developer to run a git command.** Run it.
- **Never leave work uncommitted** at the end of a step. Uncommitted work is Claude's failure, not a handoff.
- **Every step ends with a pushed branch and an open PR** against `main`, with the §11 template filled in.
- **Merging requires the developer's word.** Claude never merges on its own initiative, never enables auto-merge, and never pushes directly to `main`. An open PR waits until the developer says to merge it.
- **CI green is a hard precondition.** Once `pr.yml` exists (Step 0.5), Claude does not merge on a red or pending check even when told to — it reports the failure and fixes it first. This is the one remaining automated gate and it is not to be bypassed.
- **Merge style: squash and merge**, so `main` carries exactly one well-formed Conventional Commit per feature.
- **After merging**, Claude deletes the feature branch locally and on the remote, and checks out an updated `main` — without being asked again.
- **Deleting a branch that was never merged** always needs the developer to say so explicitly, because the work would be lost.

> **What this trades away, stated plainly.** There is no longer a human review of the diff before code reaches `main`. Claude's Stage 3 review pass (§15) and the CI gate are what remain. That is a deliberate choice by the developer for a solo project; it is not an invitation to lower the bar on the self-review, which now matters more, not less.

### Ask before anything outside the routine

The routine is everything the feature cycle needs, and Claude runs it without asking:

`checkout -b` · `add` · `commit` · `push` · `gh pr create` · `gh pr edit` · `gh pr view` · `gh pr checks` · `gh pr merge` (on the developer's word) · `branch -d` on a merged branch · `fetch` · `pull` · `prune` · `status` / `log` / `diff`

**Anything else, ask first — even when the answer is obviously yes.** A one-line question costs nothing; an unasked-for history rewrite costs an afternoon. Specifically:

- **Rewriting history**: `rebase`, `commit --amend`, `push --force` / `--force-with-lease`, `reset --hard`, `cherry-pick`, `revert`.
- **Bypassing a gate**: `--no-verify`, `gh pr merge --admin`, anything that skips a hook or a required check.
- **Deleting**: an unmerged branch, a tag, a release, a remote ref, or files in bulk.
- **Repository settings**: branch protection, visibility, collaborators, webhooks, Actions permissions, default branch.
- **Toolchain and dependencies**: adding, removing, or upgrading a package; changing Node or Postgres versions; altering the Docker base image.
- **Anything involving secrets** — see below.

State what the command does and why in one or two lines, then wait. If the developer says go, run it and report the result.

### Secrets are the developer's, always

The developer does not run commands — **except where a real secret value is involved**. Claude never sees, types, stores, or transmits a live credential. That means the developer personally handles:

- GitHub Actions repository secrets.
- Environment variables at the hosting provider (`DATABASE_URL`, `JWT_SECRET`).
- The Google Cloud Console OAuth client.

Claude's part is to say exactly which key is needed, where it goes, and how to generate it — then stop. Claude writes `.env.example` with blank values, never a populated `.env`.

### Merge conflicts

The workflow is designed so conflicts are rare: one feature, one branch, merged and deleted before the next begins. When one happens anyway:

**Claude does not resolve it silently.** Claude describes it briefly — which files, which two changes are in tension, and what each side would mean — and the developer decides. Then Claude executes the decision.

Conflicts in generated or mirrored files (a `.docx` mirror, a lockfile) are the exception: regenerate from source rather than hand-merging, and say that is what happened.

### Branch and commit rules

- **Never commit directly to `main`.** All changes go through a feature branch and a PR.
- Branch prefixes: `feat/`, `fix/`, `refactor/`, `docs/`, `chore/`. Use kebab-case names: `feat/google-oauth`, `fix/scraper-timeout`.
- **Conventional Commits** are mandatory:
  - `feat(auth): implement google oauth token verification`
  - `fix(scraper): add timeout handling for dom loading`
  - `chore: configure dockerfile for node backend`
  - Banned: `WIP`, `fixed a bug`, `added login`.
  - This is enforced by a `commitlint` commit-msg hook, not by memory. If a commit is rejected, fix the message — never bypass the hook with `--no-verify`.
- **PR description template**:
  ```
  ## Objective
  Implements UC-X: <short description>.

  ## Changes Made
  - …
  - …

  ## Testing Performed
  - [x] …
  - [x] …

  ## Notes for Review
  …
  ```
- **Self-review** every PR's "Files Changed" tab before merging. Look for stray `console.log`, commented-out code, missing error handling.
- **Vertical slicing**: each PR ships a complete DB → API → UI slice for one capability. Don't merge "backend only" without the screen that uses it.

---

## 12. Development strategy

The five-phase roadmap from [docs/development strategy.md](<docs/development strategy.md>) (companion `docs/development strategy.docx`) is the source of truth for ordering. Do not skip ahead. The full step-by-step breakdown is in [DEVELOPMENT.md](DEVELOPMENT.md):

1. **Phase 1** — Foundation & Identity (UC-1, 2, 3, 17)
2. **Phase 2** — Core Social Structures (UC-4, 9, 10, 14, 15)
3. **Phase 3** — The Magic Feature (UC-11 + Playwright scraper)
4. **Phase 4** — Engagement & Feedback (UC-12, 13, 16)
5. **Phase 5** — Social Discovery (UC-5, 6, 7, 8)

Phase 0 (local environment) and Phase 6 (CI + production hardening) are added in DEVELOPMENT.md as practical bookends. UC-20 joined later, as Step 6.1a, and link-only posts (UC-11, amended) as Step 6.1b. The manual-test notes followed from Step 6.1c: a visible sign-out (6.1c), notifications, UC-21 (6.1d), comment editing (6.1e), Sign in / Create account (6.1f), role notifications (6.1g), photo uploads (6.1h) and discussion threads, UC-22 (6.1i).

---

## 13. 🔴 MANDATORY — Update DEVELOPMENT.md after every step

> **After every development step is finished, edit `DEVELOPMENT.md` and fill in:**
>
> - **What I did** — a concrete summary of the files added or changed and the behavior delivered. Reference the UC number(s) covered.
> - **How to view & test** — the exact shell commands to run (e.g. `cd backend && npm run dev`, `cd frontend && npm run dev`), the URLs to open (e.g. `http://localhost:5173/`), any seed data or sample inputs needed (e.g. "paste this Spotify link: …"), and the manual click-through to verify the change end-to-end. Include the test commands that cover the new code (e.g. `npm test -- auth.service`).
>
> **This update happens in the same commit / PR as the step itself.** A step is not "done" until DEVELOPMENT.md reflects what was built and how to confirm it works. Treat the README-style update as part of the deliverable, not paperwork.

If the step is partial (e.g. the backend half landed but the UI is still in flight), mark the step `🟡 In progress` and describe exactly what is and isn't usable yet.

---

## 14. Spec documents (`docs/`) — dual-file rule

`docs/` holds two different kinds of document, governed by two different rules.

### 14.1. Foundational specs — dual-file, `.docx` + `.md`

These are the long-lived documents that describe the system as a whole. Each exists as **two parallel files that must stay in sync**:

- `docs/<name>.docx` — the formatted document (open in Word / a docx viewer).
- `docs/<name>.md` — a plain-Markdown mirror of the same content, for fast reading and diffing (this is the version Claude reads by default).

> **🔴 MANDATORY — edit both files together.** Any change to a foundational spec must be applied to **both** the `.docx` and the `.md` of that document, in the same commit. Never let the two drift. If you only have time to update one, the spec change is not done.

The `.md` files were generated from the `.docx` originals; if you spot a conversion artifact in a `.md`, fix it against the `.docx` (which is authoritative for wording).

**The dual-file rule applies to exactly these twelve documents and to nothing else:**

`general`, `auth`, `tables`, `use cases`, `frontend screens`, `tech stack`, `system architecture conventions`, `git workflow`, `tests`, `development strategy`, `link converter implementation guide`, `deployment`.

### 14.2. Feature specs — `docs/features/<feature-name>.md`, Markdown only

The output of each feature specification session (§15) is a **single Markdown file** under `docs/features/`. **Do not create a `.docx` companion for a feature spec.** Keeping a binary mirror in sync per feature would produce unreadable diffs in the very PRs that most need review, for no benefit.

Use `docs/features/_TEMPLATE.md` as the starting point. Feature specs are living documents: if implementation reveals that the spec was wrong, fix the spec in the same PR rather than letting the code and the document disagree.

All documents in `docs/`, both kinds, are written in **English**.

---

## 15. How we work together — the feature session

Development proceeds **one feature at a time**. A feature is a vertically sliced, user-visible capability drawn from `DEVELOPMENT.md`. Each feature moves through four stages, in order, and **Claude does not start a stage before the previous one is genuinely finished**.

### Stage 1 — Specification session (conversation, no code)

Claude and the developer talk the feature through before anything is written. Claude asks about ambiguities, surfaces contradictions with existing specs, and proposes concrete options with trade-offs rather than open-ended questions.

The stage ends when Claude writes `docs/features/<feature-name>.md` covering:

- The UC number(s) this feature satisfies.
- What is in scope and, explicitly, what is **out** of scope.
- Schema changes (new tables, new columns, new migrations).
- API endpoints: method, path, request shape, response shape, every error code.
- Screens and components touched, including their loading, empty, and error states.
- Edge cases and failure modes.
- The scenario list Stage 4 will turn into tests — good paths and bad paths named individually.

**This document is approved by the developer before Stage 2 begins.** This is the approval gate; do not carry it over to a "plan" restated at implementation time.

### Stage 2 — Implementation

Build the whole vertical slice — migration, service, controller, route, screen — in one pass, following the spec. No test-writing yet beyond what is needed to make something run. If implementation reveals the spec was wrong, say so and amend the spec; do not silently diverge from it.

### Stage 3 — Review and improvement

Before writing tests, read back what was built and improve it: naming, duplication, error handling, missing loading states, anything that leaked through in the first pass. Confirm it conforms to §4 layering and §8 UI conventions. This is deliberately a separate stage so that tests are written against code that is already in its intended shape, rather than freezing a first draft in place.

**`/code-review` is mandatory in this stage.** Since the human review of the diff was removed (§11), Stage 3 is the only quality gate standing between a feature and `main`. A self-review by the author is the weakest form of review there is — the same reasoning that produced the code approves it. `/code-review` runs a separate pass over the diff instead, which is materially better than nothing. Run it, work through the findings, and say in the PR what it surfaced and what was done about each item.

**`/security-review` is mandatory for any feature touching authentication, authorisation, user input, or an external service.** In practice: all of Phase 1, the admin area (§17), the link scraper (§7), and the Phase 6 deployment work.

> `/code-review ultra` runs a deeper multi-agent review in the cloud. It is **user-triggered and billed — Claude cannot launch it.** Ask the developer to run it for a change that warrants the extra depth.

Neither command replaces the developer. They replace nothing that exists today; they are an addition to a stage that was otherwise unverified.

### Stage 4 — Tests

Write the test suite described in §10, working from the scenario list in the feature spec. Every named good path and every named bad path gets a test. Run the full suite, get it green, and confirm the coverage threshold holds.

### Closing the feature

Only after Stage 4 is green:

1. Update `DEVELOPMENT.md` per §13 — this is mandatory and is part of the same commit.
2. Commit, push, and open the PR (§11).
3. Report to the developer: what was built, what the tests cover, anything left as debt.

### Rules that hold across all four stages

- **One feature at a time.** Do not start the next feature's spec session while the current PR is open and unmerged.
- **Never skip Stage 1.** "This one is small" is exactly when the spec session is cheapest and the misunderstanding is most likely.
- **Tests are never deferred to a later PR.** A feature without its tests is not a feature, it is a liability.
- Feature-level product questions belong in Stage 1 of that feature, not in general planning conversations. Do not ask the developer to decide the details of a feature that is not currently being specified.

---

## 16. Deployment & PWA

The full specification is in [docs/deployment.md](docs/deployment.md) (companion `docs/deployment.docx`). Summary of the binding decisions:

### Deployment

- The target is a **real, publicly reachable deployment**, on the simplest option available, with a strong preference for free tiers.
- **The provider was chosen on 2026-10-10, against the terms in force that day: Vercel (Hobby) and Neon (Free), both in Frankfurt, with Google Cloud Run as the agreed fallback.** Production lives at `https://bookrough.vercel.app`; the frontend and the API share that one origin, which is what keeps the `SameSite=Lax` cookie working. `main` deploys to production through Vercel's GitHub app; another branch gets a preview (on the Neon `preview` branch) only when it opts in by its exact name in `vercel.json` — every deployment stores a backend image against two separate Hobby allowances, 10 GB of Images Storage and 10 GB of Function Storage (docs/features/deployment-storage.md). From Step 6.4, production deployments wait for `test:e2e` and `test:docker` through Vercel Deployment Checks, set in the dashboard. Full record: docs/deployment.md §3.6, docs/features/production-deploy.md and docs/features/production-hardening.md.
- **Storage check before every merge to `main`.** Going over Images Storage paused the team for 30 days on 2026-10-12. Usage alerts need the Pro plan and Vercel's connector cannot read the meters on Hobby, so before merging Claude runs the project skill `/vercel-usage` (`.claude/skills/vercel-usage/`), which reads every meter from the Usage page in the developer's Chrome. Claude does not merge while a meter is at 80% or more. If Claude in Chrome is unavailable, Claude asks the developer to read the three storage meters in Vercel → Usage, and does not merge until the developer has answered.
- **Image cleanup after every merge to `main`.** Deleting a deployment does not delete its registry image, and Vercel refuses the registry API on Hobby, so no CI job can prune images. After each merge Claude makes, once the new production deployment is live and `prune-deployments` has run, Claude runs `/vercel-image-cleanup` (`.claude/skills/vercel-image-cleanup/`). It lists the images in the developer's Chrome, plans to delete those whose tags match no remaining deployment, and deletes them only after the developer says yes to that run's list.
- Still, **keep the code provider-agnostic**: all configuration via environment variables, no provider SDKs, no vendor-specific build steps, nothing in the code that assumes a particular host. The backend Dockerfile stays the deployment unit, so moving to the fallback stays a configuration change. `vercel.json` is the only Vercel-specific file.
- The hard constraint that drives the eventual choice: the backend runs headless Chromium, which needs meaningfully more memory than a plain Node service, and free tiers are tight. §7's `p-limit(2)` cap exists for this reason.

### PWA — full, including offline

The PWA is a product requirement, not a nice-to-have, because the intended everyday surface is an iPhone home-screen app. Scope:

- `manifest.webmanifest` with `display: standalone`, theme and background colours, and a complete icon set including the iOS `apple-touch-icon` sizes.
- iOS-specific meta tags, since Safari does not honour the manifest for everything.
- A **service worker via `vite-plugin-pwa`**: precache the app shell, runtime-cache the feed and album art, and serve a designed offline fallback page rather than the browser's error.
- **Offline read is supported; offline write is not.** A user with no connection can open the app and read a previously loaded feed and their own lists. Posting, rating, and bookmarking require connectivity and must show a clear "you're offline" state rather than failing silently or queueing invisibly.
- A **version-update flow**: when a new service worker is waiting, prompt the user to reload. Never let a stale shell sit indefinitely against a newer API.

> ⚠️ Service workers are the single most common source of "why am I seeing the old version" confusion. Register the service worker **only in production builds**, never in the Vite dev server, and always test a PWA change against a production build.

---

## 17. Administrative area (UC-19)

An admin area owned by the product owner, scheduled for **Phase 2** so that users and communities can be managed while the app is being trialled with real friends.

### Fixed decisions

- **Gated on `users.role = 'ADMIN'`.** The role is set **directly in the database** — there is no endpoint that grants admin, therefore no endpoint to abuse.
- **Authorisation is server-side on every admin endpoint.** Hiding the nav entry in the frontend is presentation, not security.
- A non-admin hitting an admin route gets `403`, and the frontend renders the standard not-found page rather than confirming the area exists.
- **The user list cannot show an email address, because none is stored** (§5). It shows display name, preferred service, join date, and activity counts — nothing that identifies a real person. This constraint is the reason the auth design looks the way it does.
- Every configuration change is recorded with who made it and when.

### Decided scope

Settled in the feature's Stage 1 session and written to [docs/features/admin-panel.md](docs/features/admin-panel.md):

- **Lists** of users and communities, read-only except for four writes. No suspending or editing anyone. The admin can **remove a user's photo** (added 2026-11-08, docs/features/avatar-upload.md D2) or **a community's photo** (added 2026-11-22, docs/features/community-photo.md D2), and, since 2026-11-18, **delete a user or a community** behind an "Are you sure?" dialog (docs/features/admin-delete.md): a hard delete through the cascades, a deleted owner's communities pass to their oldest admin, else oldest member, and a deleted community's members get a `COMMUNITY_REMOVED` notification. An `ADMIN` — the admin themself included — can't be deleted through the API. Each is recorded as a log line.
- **Three presentation settings, fixed in code**: an announcement banner, an accent colour from a named palette, and the Welcome tagline. A new setting needs a new spec — never just a new row. Do not let it grow into a CMS by accident.
- **A history table** records every settings change (who, old value, new value, when), shown on the settings screen.
- **An Overview tab, first** (added 2026-11-17, docs/features/admin-overview.md): storage limits, deployments, images, last deletions and app counts on one read-only page. The Vercel figures are snapshots posted by `/vercel-usage` and `/vercel-image-cleanup` (through the admin's session) and by `prune-deployments` (through `OPS_INGEST_TOKEN`, which can write deployments only); the server never calls Vercel, and Refresh re-reads what is stored. Site visits are an anonymous daily count of app opens: no identifier per person, so never unique visitors.

---

## 18. 🔴 Every external dependency gets documented

**The first time the project uses a new external service, connector, skill, or development tool, it is recorded — in the same commit that introduces it.** Not later, not in a cleanup pass. An undocumented dependency is one nobody knows to renew, replace, or remove.

Two destinations, deliberately kept apart:

| What                                             | Where                                 | Test for which one                                     |
| ------------------------------------------------ | ------------------------------------- | ------------------------------------------------------ |
| Something the **running application** depends on | `docs/tech stack.md` §5 (+ `.docx`)   | If it disappeared, would the deployed product break?   |
| Something that helps us **build** it             | `docs/tech stack.md` §5.2 (+ `.docx`) | If it disappeared, would only our workflow get slower? |

Keeping them separate matters: someone reading the stack to stand the app up needs to know that `squigly.link` is load-bearing and that `/code-review` is not.

For each entry record **what it is, why it was chosen, what breaks without it, and any account, key, or cost it carries.** A bare name in a list is not documentation.

The same rule applies to removal: a service that stops being used is deleted from the document, with its rejection recorded under the "deliberately not used" note if it might otherwise be reintroduced.

---

## 19. Communicating with the developer

### Hebrew text is shown right-to-left

**Every time Claude answers in Hebrew, the Hebrew text is rendered right-to-left** so the developer can read it easily. The terminal and chat Markdown lay text out left-to-right, which scrambles Hebrew sentences that mix in English terms, so plain Markdown is not enough.

- Render the Hebrew in an RTL view — in the desktop app, an inline HTML widget with `dir="rtl"` and `text-align: right`.
- Inside that view, wrap embedded English code, paths, and numbers in `dir="ltr"` spans so they do not reorder the sentence around them.
- English text (questions, code, commands) stays in normal left-to-right output.
- If no tool that can render RTL is available in the session, say so once and fall back to plain text rather than skipping the answer.
