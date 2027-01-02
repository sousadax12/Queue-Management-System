# Design: a less crowded navigation on phones

## Status

**Accepted (2027-01-02). Built in one piece.** The owner found the phone's bottom bar too
crowded and asked for a side menu or something like it. Tracked in issue #99.

## Context

- Below 768 px wide the portal showed its links as a bar under the thumb. An account admin had
  five text-only tabs (Your TVs, Queues, Add a TV, Establishments, People) in 12 px labels.
- A manager has three tabs and staff one. The operator app on the TV boxes has no bottom menu.
- Every new page would have made the bar worse.

## Choices

| Question | Choice |
| --- | --- |
| Which design | A side menu (drawer) behind a burger button |
| Other designs weighed | A bottom bar with icons and a More tab (three tabs one tap away, 64 px tall); tabs under the header (every page one tap away, but far from the thumb and partly off screen at 360 px) |
| Cost | One extra tap to change page; the bar's 56 px is free |
| Icons | Every link gets a Font Awesome icon through `Glyph`, in the computer sidebar too |
| A role with one page | No burger; Sign out stays in the header |

Out of scope: new pages, a Portuguese UI, changes to the operator app, the computer sidebar's
width (still 220 px).

## The pieces

One piece, `phone-navigation`, in `admin-portal/apps/web/src/pages/AppLayout.tsx`:

- Below Mantine's `sm` breakpoint the footer bar and its compact styles are gone.
- A Burger labelled "Open the menu" sits at the header's left and opens a 280 px left Drawer
  with the same links as the computer sidebar. At its foot are the signed-in email and Sign out.
- A link, the dimmed page, Escape and any route change close the drawer.
- On phones the header's Sign out lives in the drawer; on computers it stays in the header.
- Icons: Your TVs (f26c), Queues (f0cb), Add a TV (f029), Establishments (f54e), People (f0c0).

## Checks

- `e2e/queues-phone.spec.ts` opens Queues from the menu, sees Sign out in it, and sees the menu
  close after the link.
- The shared `signInWithGoogle` helper now accepts the burger as proof the portal loaded,
  because Sign out is in a closed drawer on a phone (the closed drawer is not in the page).
- Pictures at 412 px and 320 px, before and after, are on the pull request.
