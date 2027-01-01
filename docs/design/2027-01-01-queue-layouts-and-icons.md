# Design: queue layouts for display TVs, and more icons

## Status

**Accepted (2027-01-01). All three pieces built.** The owner asked for several
templates for the queues on a display TV, and for more icons. The plan has three pieces because
the portal may offer a layout only after a TV release draws it.

## Context

- The display app showed the M2 debug screen to every claimed box. No template was drawn, yet
  `templates.json` listed four at `minVersionCode` 1.
- Every TV of an account shows its default screen (`queues_only`, every queue).
- `firestore.rules` already let an org admin create and update screens of the site and set a
  device's `screenId` to one of them. No rule change is needed.
- The TV font is Font Awesome 7 Free Solid and holds every solid icon, so more icons is a
  portal-only change.

## Choices

| Question | Choice |
| --- | --- |
| Which layouts | `queues_only` (grid), `queues_board`, `featured_side`, `featured_top` and `single_queue` |
| Layout per TV or per account | Per TV: each display TV gets its own screen |
| Icons | All 1,422 solid icons, with search and Font Awesome categories, today's 24 first |
| Who picks the spotlight queue | The customer, per screen (`zones.queues.featuredQueueId`); unset or deleted = first queue by name |

Out of scope: the media layouts, a clock or ticker in the queue layouts, per-TV queue choice, a
spotlight that follows the last call, chimes, icon uploads, more sites, a Portuguese UI.

## The layouts

Every layout draws on black, inset by the screen's `safeAreaPercent` on every edge, with the
queues of the screen's queues zone in `Queue.BY_NAME` order. With more queues than a page holds,
pages turn every 10 s.

| Template | Drawing | Per page |
| --- | --- | --- |
| `queues_only` | Equal tiles (`QueueTile`), 1x1 up to 6x4 | 24 |
| `queues_board` | One row per queue, number on the right; one column up to 6 queues, then two | 24 |
| `featured_side` | Spotlight on the left 64% of the width, the others as rows on the right | 8 others |
| `featured_top` | Spotlight across the top 64% of the height, the others as tiles along the bottom | 6 others |
| `single_queue` | The spotlight alone over the whole screen | 1 |

The spotlight is `featuredQueueId`, else the first queue by name, and is taken out of the others.
A featured layout with no other queue gives the spotlight the whole screen. A 1080p TV is
960x540 dp at 2x and a 720p one 1280x720 dp at 1x, so tiles scale from their cell's size in dp
and the two look alike.

## Contract

- `TEMPLATE_IDS` and the app's `TemplateId` gain the four new ids (same order).
- `queuesZoneSchema` gains an optional `featuredQueueId`, a queue of the same site. Older TVs
  ignore it (additive).
- `android-tv/contract/templates.json` lists only what the app draws: the five queue layouts, each
  `minVersionCode` 1013 (the release after 2.5.0, versionCode 1012), zones `["queues"]`. The
  three media templates leave the file until drawn.
- `TemplateId.FALLBACK` is now `queues_only`. An unknown or missing template is mapped to it
  and reported as before (`TemplateFallback`); a media template, known but undrawn, is drawn as
  `queues_only` by the registry.
- A `:ui` test holds `templates.json` equal to the `ScreenTemplates` registry; a `:data` test
  holds it a subset of `TemplateId`, which equals `TEMPLATE_IDS`.

## Pieces

1. **more-icons** (`feat(admin-portal)`): the icon picker offers all 1,422 icons. Built.
2. **tv-layouts** (`feat(android-tv)`): this document's contract and display app work. Built:
   goldens per layout at 1920x1080 and 1280x720 with 1, 4, 12 queues and one past a page.
   A default-screen TV now shows every queue, where before it showed the debug list.
3. **layout-picker** (`feat(admin-portal)`): each display TV on Your TVs shows its layout and gets a
   Layout button. Built: the modal (full screen on phones) sketches each layout its app draws with
   the account's real queues, and a spotlight select for the featured ones. Save writes
   `sites/{site}/screens/scr_<deviceUid>` (name from the TV, `zones.queues {chime: true,
   featuredQueueId}`, 1080, safe area 5%), then the device's `screenId`, in that order. An app older
   than a layout's `minVersionCode` is offered none and the modal says it shows new layouts after it
   updates itself, within six hours. Remove (media-api) deletes the TV's own screen. Operator TVs
   have no layout. The portal keeps its own copy of the layout list, held equal to
   `templates.json` by a test, because the portal's image is built without `android-tv/`.
