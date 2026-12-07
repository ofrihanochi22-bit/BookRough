# Feature: An accent "Share a song or album" button on the Community Feed

> Produced in Stage 1 of the feature session (CLAUDE.md §15). Approved by the developer before implementation starts.
> Markdown only — feature specs have no `.docx` companion (CLAUDE.md §14.2).

|               |                                                                    |
| ------------- | ------------------------------------------------------------------ |
| **Use cases** | UC-11 (presentation only)                                          |
| **Phase**     | 6                                                                  |
| **Branch**    | `feat/share-button-accent`                                         |
| **Status**    | ☑ Spec approved · ☑ Implemented · ☑ Reviewed · ☑ Tested · ☐ Merged |

---

## 1. Goal

The developer reported during the 2026-12-07 production checks that the collapsed composer on the Community Feed does not read as a button. It is a white `surface` pill in `muted` text, the same white as the post cards below it. After this change it is a solid accent button with a "+" circle, so it is clearly the screen's main action.

## 2. Scope

**In scope**

- The collapsed composer pill in `CommunityFeed.tsx` (`CollapsibleComposer`). Chosen by the developer on 2026-12-07 from three mockups (A solid, B soft with a "+" circle, C dashed), then two color variants of B. The pick was B's layout in a solid accent:
  - background `accent`, text and link icon `on-accent`;
  - a 32px circle at the end, with background `on-accent` and a "+" in `accent`;
  - the label and the button's accessible name stay "Share a song or album";
  - the height stays `min-h-12` (48px), above the 44px touch rule (CLAUDE.md §8).
- The colors follow the admin's accent palette (purple, orange, blue) and dark mode through the existing tokens. No new token.
- `docs/features/ui-redesign.md` §5.2 is updated to describe the new pill.

**Out of scope**

- The expanded composer (`PostComposer`), the share sheet, and the recommendation sheet.
- Any change in behaviour: tapping still expands the composer in place, with focus in the link field.

## 3. Data model changes

None.

## 4. API

None.

## 5. Screens & components

Community Feed only. The pill shows while the composer is collapsed, as today. The feed has no separate loading, empty or error state for the pill: it renders in all of them. The focus ring is `outline-accent` today, which would vanish against an accent fill, so it becomes `outline-ink`.

## 6. Edge cases & failure modes

- **Offline:** the pill still opens the composer, whose own offline note and disabled Post button are unchanged (pwa-offline.md §5.4).
- **Accent palettes:** `on-accent` is the token every palette pairs with its accent, so the contrast is the one already used by every primary button.

## 7. Test scenarios

**Component**

- ✅ The collapsed composer renders a button named "Share a song or album" with the accent fill and `on-accent` text.
- ✅ Tapping it still expands the composer with focus in the link field (existing test).
- ✅ The "+" circle is decorative, hidden from assistive technology, so the button's name stays "Share a song or album".

**Manual**

- At 375px in the light and dark themes, the pill reads as a button above the first post card.
