# Fix: A new post shows in the offline feed

> Produced in Stage 1 of the feature session (CLAUDE.md §15). Approved by the developer before implementation starts.
> Markdown only — feature specs have no `.docx` companion (CLAUDE.md §14.2).

|               |                                                                    |
| ------------- | ------------------------------------------------------------------ |
| **Use cases** | UC-11 (posting), with the PWA's offline read (CLAUDE.md §16)       |
| **Phase**     | 6                                                                  |
| **Branch**    | `fix/offline-feed-new-post`                                        |
| **Status**    | ☑ Spec approved · ☑ Implemented · ☑ Reviewed · ☑ Tested · ☐ Merged |

---

## 1. Goal

Found in check O3 on 2026-12-07 (pwa-offline.md §7). The developer posted a Spotify link, closed the app, turned on airplane mode and relaunched. The feed opened offline, but the new post wasn't in it.

**Cause.** The feed keeps a copy in two places, and posting refreshed neither of them:

1. **The client cache** (client-cache.md §3). `createPost` invalidates `feed:<id>`, so the device's copy is removed. The new post lives only in the feed screen's own state (`onPosted`).
2. **The service worker's `api` cache** (pwa-offline.md §3). It is NetworkFirst with no timeout, so offline it answers the feed's GET with the last saved response, which was fetched before the post. The app treats that answer as a success.

Offline, the relaunched feed therefore shows the page from before the post.

## 2. Scope

**In scope**

- After a post succeeds, `createPost` re-reads the community's first feed page once, in the background (`listPosts(communityId)`). The fresh answer:
  - passes through the service worker, which saves it to the `api` cache, so offline read gets it;
  - is written to the client cache under `feed:<id>` (persisted). It uses a sequence number taken after the post's own invalidation, so it is skipped if another write made the feed stale in the meantime (client-cache.md §5.1).
- The re-read is fire-and-forget. If it fails (connection lost, 404 because access was lost), nothing is shown, and the post itself has already succeeded.
- It covers both posting paths, because both call `createPost`: the feed's composer and the Share sheet's "Post it to a group's feed".

**Out of scope**

- Other writes that leave the offline copy stale (a rating, a bookmark, a comment, deleting a post). Their screens re-read on the next online visit as before. If the developer wants them covered too, that needs a separate spec.
- Direct recommendations (UC-20). Sent items are not part of the O3 check.
- Offline write, which stays unsupported (CLAUDE.md §16).

## 3. Data model changes

None.

## 4. API

None. The re-read is the existing `GET /api/communities/:id/posts` with no cursor.

## 5. Screens & components

No visible change. The feed screen keeps showing the new post at the top from its own state, as it does today. Nothing re-renders when the background re-read lands, so the post can't appear twice. The next time the feed opens, it starts from the fresh copy.

## 6. Edge cases & failure modes

- **The connection drops right after the post:** the re-read fails quietly. The offline feed is then still stale, which is the current behaviour, and no worse.
- **Another write to the feed before the re-read answers** (for example, deleting the post): the client cache refuses the older answer, because of the sequence check.
- **The user is removed from the community during the re-read:** the GET answers 404 and the re-read ignores it. The feed screen's own handling is unchanged.
- **Sign-out during the re-read:** `wipeCache` records an invalidation of everything, so the answer is not stored.

## 7. Test scenarios

**Unit (`api/posts.test.ts`)**

- ✅ After `createPost` succeeds, the first feed page is fetched once, and the answer is stored under `feed:<id>` as persisted.
- ✅ A failed re-read doesn't reject `createPost` and doesn't store anything.
- ✅ An invalidation of `feed:<id>` between the post and the re-read's answer means the answer isn't stored.
- ✅ A failed post (422, for example) doesn't trigger a re-read.

**Manual (O3 again, on the iPhone)**

- Post a link in a community, close the app fully, turn on airplane mode and relaunch. The feed shows the new post at the top.
