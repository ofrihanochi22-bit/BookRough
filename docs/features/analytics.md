# Feature: Community and personal stats

> Produced in Stage 1 of the feature session (CLAUDE.md §15). Approved by the developer before implementation starts.
> Markdown only — feature specs have no `.docx` companion (CLAUDE.md §14.2).

|               |                                                                    |
| ------------- | ------------------------------------------------------------------ |
| **Use cases** | UC-24 (new): User Views Stats                                      |
| **Phase**     | 6 (Step 6.1z17)                                                    |
| **Branch**    | `feat/analytics`                                                   |
| **Status**    | ☑ Spec approved · ☑ Implemented · ☑ Reviewed · ☑ Tested · ☐ Merged |

---

## 1. Goal

A member can open a community's **Stats** screen and see who shares the most, who rates the most, whose taste the community rates highest and which songs it rated highest. Every user can open **Your stats** and see where they are most active, which friends they exchange the most recommendations with, whose recommendations they love and who loves theirs, and their own totals. The stats are counted from the posts and ratings that already exist, over all time.

## 2. Scope

**In scope**

- A Stats screen per community at `/communities/:id/stats`, opened from a chart icon in the Community Feed header beside the settings icon. Every current member sees it, whatever their role.
- A Your stats screen at `/profile/stats`, opened from a "Your stats" row on My Profile beside "How BookRough works". Only the user themself sees it.
- Five community metrics and seven personal metrics (§4), all-time, computed when the screen is read.
- Two read endpoints (§4) and a new UC-24 in `docs/use cases` (`.md` + `.docx`), two new screens in `docs/frontend screens` (`.md` + `.docx`), and the counts in CLAUDE.md §8–§9.

**Out of scope** — deliberately

- **A time window or toggle.** All time only (developer's choice, Q1).
- **A top commenter metric**, and the main streaming service a user shares from (developer's choice, Q3 and Q6).
- **Seeing another person's stats.** Public User Profile gains nothing; the admin can't see anyone's personal stats either.
- **Stats for people outside the community**, and site-wide stats. Admin → Overview stays as it is.
- **Charts, history, trends or notifications** ("you're now the top rater"). Numbers and short ranked lists only.
- **A stored table, a cache or a background job.** Small groups make live aggregation cheap (§6).
- **Visual design beyond the app's existing components.** The screens reuse the existing card, list row and avatar styles.

## 3. Data model changes

None. Every metric is read from `posts`, `ratings`, `community_members` and `friends`.

The existing indexes cover the reads: `posts(community_id, …)`, `posts(author_id)`, `posts(recipient_id)` and `ratings(post_id)`, `ratings(user_id)`. If implementation finds a read without an index, the index is added in a migration named `add_stats_indexes`, and this section is amended.

## 4. Definitions and API

### 4.1 Rules shared by every metric

- **All time.** Every post and rating that still exists counts, from the first one.
- **Up to three places.** A ranked metric returns at most three entries. Only someone who contributed appears: no entry has a value of 0, and a metric with no contributor returns an empty list (Q4).
- **Ties.** Equal values share a rank (1, 1, 3). Between them, a count metric orders by who reached the value first, the earlier latest contribution first. An average orders by more ratings first, then the same rule. The list is cut at three entries even when the fourth ties with the third.
- **Minimums for averages** (Q5). A post enters a "top-rated" list from **2** ratings. A person enters an average-based list from **3** ratings counted together.
- **Averages** are rounded to one decimal on the server and always come with the number of ratings they're based on.
- **Rank.** Every entry carries its `rank`, so shared places come from the server.
- **People.** A person appears as `{ id, displayName, profilePictureUrl }` (`MemberUser`), built by `toMemberUser`, never a raw Prisma row (CLAUDE.md §5).
- **Posts.** A `StatsPost` is `{ id, author, sourceService, platform, kind, title, artist, coverArtUrl, average, ratingCount, rank }`: the fields a post card's title line and cover need, named as in `PublicPost`, built by `toStatsPost`.

### 4.2 `GET /api/communities/:id/stats`

- **Auth:** required, and the caller must be a current member, any role (Q2).
- **Request:** `:id` is a UUID, parsed by `parseCommunityId`. No body, no query.
- **Success:** `200`

```ts
{
  community: { id, name, photoUrl },                                                // for the screen's heading
  summary: { posts: number, ratings: number, average: number | null },              // average null with no ratings
  topSharers:  { user: MemberUser, count: number, rank: number }[],                 // ≤ 3
  topRaters:   { user: MemberUser, count: number, rank: number }[],                 // ≤ 3
  bestTaste:   { user: MemberUser, average: number, ratingCount: number, rank: number }[], // ≤ 3
  topRated:    StatsPost[],                                                         // ≤ 3
}
```

| Metric       | UI title        | Counts                                                                                                                                     |
| ------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `summary`    | (header row)    | Every post in the community, every rating on them, and their average.                                                                      |
| `topSharers` | Top sharers     | Posts each **current member** published in this community.                                                                                 |
| `topRaters`  | Top raters      | Ratings each current member gave to posts in this community. Nobody can rate their own post, so these are always ratings of others' posts. |
| `bestTaste`  | Best taste      | The average rating each current member's posts in this community received, from 3 ratings.                                                 |
| `topRated`   | Top-rated songs | Posts in this community by their average rating, from 2 ratings. A post by someone who has since left stays here, as it stays in the feed. |

People lists show current members only: someone who left keeps their posts and ratings in the feed and the summary, but isn't ranked. Someone removed has no posts or ratings left to count, because removal deletes them (`post-detail.md` §3).

- **Errors:**
  - `401` — not signed in.
  - `404` "Community not found." — `:id` isn't a UUID, there's no such community, or the caller isn't a member. The same answer for both, so an outsider can't learn that it exists (`communityAccess.ts`, `requireMember`). This replaces the `403` mentioned in the Q2 discussion, to match every other community endpoint.

### 4.3 `GET /api/users/me/stats`

- **Auth:** required. Always the caller's own stats; there is no `:userId` form.
- **Request:** nothing.
- **Success:** `200`

```ts
{
  summary: {
    sent: number,                 // posts the user published: community and direct
    rated: number,                // ratings the user gave
    averageGiven: number | null,
    averageReceived: number | null, // over ratings on the user's posts
    ratingsReceived: number,
  },
  mostActiveIn:  { community: { id, name, photoUrl }, posts: number, ratings: number, rank: number }[], // ≤ 3
  sentMostTo:    { user: MemberUser, count: number, rank: number }[],                                 // ≤ 3
  gotMostFrom:   { user: MemberUser, count: number, rank: number }[],                                 // ≤ 3
  tasteYouLove:  { user: MemberUser, average: number, ratingCount: number, rank: number }[],           // ≤ 3
  biggestFans:   { user: MemberUser, average: number, ratingCount: number, rank: number }[],           // ≤ 3
  yourTopRated:  StatsPost[],                                                           // ≤ 3
}
```

| Metric         | UI title             | Counts                                                                                                                                                               |
| -------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `summary`      | (header row)         | The user's posts and ratings everywhere, and the two averages.                                                                                                       |
| `mostActiveIn` | Most active in       | For each community the user is **currently a member of**: their posts plus their ratings there. Ranked by the sum; the two parts are returned for the row's caption. |
| `sentMostTo`   | You send most to     | Direct recommendations the user sent, by recipient. Archived ones count.                                                                                             |
| `gotMostFrom`  | You get most from    | Direct recommendations the user received, by sender. Archived ones count.                                                                                            |
| `tasteYouLove` | Taste you love       | The average of the ratings the user gave to a friend's posts — direct recommendations **and** posts in communities (Q7) — from 3 ratings.                            |
| `biggestFans`  | Your biggest fans    | The average of the ratings a friend gave to the user's posts, direct and community, from 3 ratings.                                                                  |
| `yourTopRated` | Your top-rated songs | The user's posts by their average rating, from 2 ratings. A direct recommendation has one possible rater, so in practice this list holds community posts.            |

The four friend lists show **current friends only** (accepted `friends` rows). Unfriending takes someone off them; nothing is deleted, and re-friending brings them back with their history.

- **Errors:**
  - `401` — not signed in.
  - `403` "Finish your profile first." — the caller hasn't finished onboarding (`requireOnboarded`, as on every friend endpoint).

  A user with no activity is not an error: zeros, `null` averages and empty lists.

Both endpoints sit behind the existing global rate limit; neither needs its own tier, because each is one read.

## 5. Screens & components

Both screens use the app's existing header with Back, the existing avatar component and list rows, and follow CLAUDE.md §8: mobile-first at 375px, 44px touch targets, user names in `<bdi>`, song titles and artists with `dir="auto"`.

### 5.1 Community Feed (3.1) — changed

A "Stats" chip with a chart icon after the "Settings" chip, in the same row and style, linking to `/communities/:id/stats`. Shown to every member. (The feed has no header icons: its Settings is a chip, so Stats follows it.)

### 5.2 Community Stats (new, 3.6)

At `/communities/:id/stats`. Back ("Community") and the heading "{community name} stats", the name taken from the stats response.

- **Summary row**: three figures: Posts, Ratings, Average rating ("None" with no ratings; the copy rules forbid an em dash).
- **Four sections in order**: Top sharers, Top raters, Best taste, Top-rated songs. Each is a short list of up to three rows: rank, avatar, name and the value ("12 posts", "30 ratings", "8.7 · 4 ratings"). A song row shows the cover, then the title, the artist and "8.7 · 4 ratings" stacked beside it. A person row opens their Public User Profile (yours opens My Profile); a song row opens Post Detail.
- **Loading:** a skeleton of the summary row and four sections.
- **Empty, per section:** one quiet line — "No posts yet.", "No ratings yet.", "Needs 3 ratings on someone's posts.", "Needs a song with 2 ratings."
- **Empty, whole community** (no posts): the summary shows zeros, and a single line "Stats appear once people start sharing." replaces the four sections.
- **Error:** `404` shows the standard not-found page, as Community Feed does; any other failure shows the error state with "Try again".
- **Freshness:** read from the server on every visit, with no client cache key: any post or rating in the community changes the figures, and no write could name a key to invalidate.
- **Offline:** the last loaded copy, through the existing `NetworkFirst` API cache (`pwa-offline.md`); never loaded and offline shows the app's offline state.

### 5.3 My Profile (4.3) — changed

A "Your stats" row with a chevron, beside "How BookRough works", linking to `/profile/stats`.

### 5.4 Your Stats (new, 4.4)

At `/profile/stats`. Back ("Profile") and the heading "Your stats".

- **Summary**: Sent, Rated, Average you give, Average you get ("None" when there's none).
- **Six sections in order**: Most active in, You send most to, You get most from, Taste you love, Your biggest fans, Your top-rated songs. Rows as in §5.2; the direct counts read "4 songs"; a community row shows its cover, then its name with "5 posts · 12 ratings" under it, and opens the Community Feed.
- **Loading, error, freshness, offline:** as in §5.2. There is no `404`.
- **Empty, per section:** "Join a community to see this.", "Send a friend a song to see this.", "No recommendations from friends yet.", "Needs 3 ratings for one friend.", "Needs 3 ratings from one friend.", "Needs a song with 2 ratings."
- **Empty, new user** (nothing sent, rated or received): the summary shows zeros, and "Share or rate a song to start your stats." replaces the six sections.

## 6. Edge cases & failure modes

- **Scale.** Each request aggregates one community's or one user's rows. At a friend group's size that is hundreds of rows, read with narrow Prisma `select`s and combined in the service (`statsRanking.ts` holds the shared rules, pure). No raw SQL. If a single read can't be expressed in Prisma, implementation records why here before writing it.
- **A member is removed while someone is looking.** The next load drops them; their posts and ratings were deleted with the removal.
- **The caller leaves or is removed while on Community Stats.** The next load is `404` and shows the not-found page.
- **A friend is removed.** They leave the four friend lists on the next load.
- **A user with no display name** can't happen: stats are behind onboarding, like every tabbed screen.
- **Pending and link-only posts** count as posts like any other. A pending post with no title shows "Shared from {service}" in a song row, as the feed does.
- **A rating is edited.** The average uses the current score; there's no history.
- **Two equal averages with equal rating counts and equal times** (only in tests): ordered by user or post id, so the order is stable.
- **Malformed `:id`** → `400`; never reaches the database.

## 7. Test scenarios

**Unit — `stats.service`**

- ✅ Community summary counts posts, ratings and their average; `average` is `null` with no ratings.
- ✅ Top sharers ranks by posts, returns at most three, and leaves out members with none.
- ✅ Top sharers leaves out a person who left, while their posts still count in the summary.
- ✅ Top raters counts only ratings on posts in this community.
- ✅ Best taste needs 3 ratings: a member with 2 is left out, one with 3 is in.
- ✅ Top-rated songs needs 2 ratings, and includes a post by someone who left.
- ✅ Ties share a rank; the earlier latest contribution comes first; the list is cut at three.
- ✅ An average ties break on more ratings first.
- ✅ Averages round to one decimal.
- ✅ Personal summary: sent counts community and direct posts; both averages; `null` without ratings.
- ✅ Most active in sums posts and ratings, and leaves out a community the user left.
- ✅ Sent most to / got most from count direct recommendations only, archived included, and leave out ex-friends.
- ✅ Taste you love counts the user's ratings on a friend's direct and community posts, from 3 ratings.
- ✅ Biggest fans counts a friend's ratings on the user's posts, from 3 ratings, and leaves out ex-friends.
- ✅ Your top-rated songs needs 2 ratings.
- ✅ A new user gets zeros, `null` averages and six empty lists.
- ❌ Community stats for a non-member throws `AppError` 404 "Community not found."
- ❌ Community stats for a missing community throws the same 404.
- ❌ Personal stats before onboarding throws `AppError` 403 "Finish your profile first."

**Unit — `statsRanking`**

- ✅ Counts per key; a key with no row is absent.
- ✅ Averages per key, kept only from the minimum, rounded to one decimal.
- ✅ Ranks: higher first; equal values share a rank; ties order by more ratings, then the earlier latest contribution, then the key; cut at three.

**Integration — endpoints**

- ✅ `GET /api/communities/:id/stats` as a member returns `200` and the §4.2 shape; as an admin and as the owner, the same.
- ✅ A person in the response carries only `id`, `displayName` and `profilePictureUrl` (no `googleSub`, no `role`).
- ❌ `404` for a malformed id.
- ❌ `401` without a session.
- ❌ `404` for a non-member, for a removed member, and for a missing community.
- ✅ `GET /api/users/me/stats` returns `200` and the §4.3 shape, with seeded direct and community activity.
- ✅ A new user gets `200` with zeros and empty lists.
- ❌ `401` without a session.
- ❌ `403` for a user who hasn't finished onboarding.
- (Community stats have no `403`: no role is refused, and a non-member is `404` by design.)

**Component**

- ✅ Community Stats renders the summary and four sections, with ranks, values and "8.7 · 4 ratings".
- ✅ A person row links to their profile and a song row to Post Detail.
- ✅ Each empty section shows its line; a community with no posts shows the single empty line.
- ✅ Loading shows the skeleton.
- ❌ A `404` shows the not-found page; another failure shows "Try again", and Try again reloads.
- ✅ Your Stats renders the summary and six sections; the empty new-user state; loading and error as above.
- ✅ Community Feed shows the Stats icon linking to `/communities/:id/stats`; My Profile shows the "Your stats" row.

**E2E** — none. The stats aren't part of a golden loop, and integration tests prove the endpoints.

## 8. Open questions

None.

## 9. Decisions log

| Date       | Decision                                                                                                                                    | Reason                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-29 | Q1: all time, no toggle.                                                                                                                    | Data builds up slowly in a small group; one figure per metric is simplest.                                                   |
| 2026-11-29 | Q2: every current member sees a community's stats.                                                                                          | Every figure counts posts and ratings members already see in the feed and on Post Detail.                                    |
| 2026-11-29 | Q3: five community metrics; top commenter dropped.                                                                                          | Developer's choice.                                                                                                          |
| 2026-11-29 | Q4: up to three places, contributors only, never a 0 row.                                                                                   | More members see themselves; a filler row of 0 is meaningless (developer's addition).                                        |
| 2026-11-29 | Q5: averages from 2 ratings per post and 3 per person.                                                                                      | Stops a single 10 from winning, without leaving a quiet community empty.                                                     |
| 2026-11-29 | Q6: seven personal metrics; main streaming service dropped.                                                                                 | Developer's choice.                                                                                                          |
| 2026-11-29 | Q7: the taste metrics count direct and community ratings; friend lists show current friends only; personal stats are private.               | Most ratings happen in communities; the last two were proposed defaults the developer kept.                                  |
| 2026-11-29 | Q8–Q9: each set of stats gets its own screen, from the Community Feed header and from My Profile.                                           | Keeps the feed and My Profile short; a sixth tab would break the 44px rule at 375px.                                         |
| 2026-11-29 | A non-member gets `404`, not the `403` mentioned while discussing Q2.                                                                       | Matches `requireMember` and every other community endpoint, so a community's existence isn't confirmed.                      |
| 2026-11-29 | A new use case, UC-24, rather than an amendment.                                                                                            | Stats are a capability of their own, not a change to an existing flow.                                                       |
| 2026-11-29 | Stage 2: a malformed `:id` is `404`, not `400`; every entry carries `rank`; lists use `count`; community stats return the community's name. | Matches `parseCommunityId`; shared ranks come from one place; one heading needs no second request.                           |
| 2026-11-29 | Stage 2: personal stats answer `403` before onboarding.                                                                                     | `requireOnboarded`, as every friend endpoint does.                                                                           |
| 2026-11-29 | Stage 2: Stats is a chip beside Settings, not a header icon; "None" replaces "—".                                                           | The feed has no header icons; the copy lint forbids an em dash.                                                              |
| 2026-11-29 | Stage 3: a song's average and a community's caption sit under the name, not on the right; the new-user line also needs nothing received.    | `/code-review` and the check at 375px: on the right they truncated the name; a user who had only received songs saw no data. |
