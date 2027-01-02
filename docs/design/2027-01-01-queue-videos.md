# Design: a video per queue, on repeat or as a YouTube playlist

## Status

**Accepted (2027-01-01). Pieces 1, 2 and 3 built; piece 4 not yet.** The owner asked for videos on the
queue screens: YouTube playlists, or videos that repeat. The epic is
[#79](https://github.com/sousadax12/Queue-Management-System/issues/79). The work is split into
pieces because piece 1 helps operator TVs with no app release, while the portal may offer a video
layout only after a TV release draws it.

## Context

- Every queue doc already has `videoURL` and `videoVolume`, kept from the Flutter app, and
  `firestore.rules` (`validQueue`) already accept both. No rule or contract change is needed.
- The operator TV at a counter plays the selected queue's link on repeat (`LegacyVideoZone` in the
  shared `:ui` module). Display TVs draw no video.
- Until now only a hand edit in Firestore could set a link: the Queues page had no video field.
- Video stays on the queue, as asked: one per queue. The 2026-11-15 display design planned
  per-screen playlists instead; that plan is not built and this replaces it for now.

## Choices

| Question | Choice |
| --- | --- |
| Which queue's video a display TV plays | The TV's spotlight queue (`zones.queues.featuredQueueId`) |
| Layouts with video | `queues_video` (queues in a column on the left quarter, video on the rest), `featured_video` (spotlight large on the left, its video on the right) and `video_strip` (video across the top, a numbers strip below; offered, not recommended) |
| YouTube sound | A Video sound switch on each queue, off by default, for YouTube too |
| Uploads of own video files | Plan them now, beside these pieces, as a separate design, tracked as #83 |
| Review | Each of the first three pieces gets an independent review before it merges |

## What YouTube allows

Read on 2027-01-01 (Portugal version of the terms):

- The Terms of Service allow the embeddable player but forbid publicly screening videos. A waiting
  room is a public place, so the form tells the customer to use videos they own or may show in
  public.
- The API Developer Policies forbid caching and offline playback, so YouTube is never cached.
- Required Minimum Functionality allows one autoplaying player per screen, nothing drawn over it,
  at least 200x200 px, and a `Referer` header (the app already sends one).
- The WebView already plays without a tap, so sound is feasible; it needs a check on a box.
- YouTube goes black offline and retries from 10 s up to 5 min. Direct files stream with no disk
  cache today.

## The video layouts

Piece 2 draws these on display TVs (`minVersionCode` 1014 in `android-tv/contract/templates.json`,
the release that draws them; the portal offers them to TVs that report that version, piece 3).

| Template | Drawing |
| --- | --- |
| `queues_video` | Every queue as a row in a column on the left quarter (12 to a page, turning every 10 s as the board does), the video on the other three quarters |
| `featured_video` | The spotlight queue's tile on the left 36%, its own video on the right 64% |
| `video_strip` | The video across the top 78%, every queue's tile in a strip below (6 to a page) |

Each has exactly one video area, which plays the spotlight queue's own `videoURL` through the shared
`LegacyVideoZone`, and nothing is drawn over it. The spotlight queue is
`zones.queues.featuredQueueId`, else the first queue by name (`QueuesZone.videoQueue`). A spotlight
queue with no playable link shows its number large in the area instead of a black hole.

- **Sound.** `LegacyVideoZone` unmutes the YouTube page when `videoVolume` is 1, in the display and
  the operator app alike; a change of the switch starts the player again. If the WebView blocks
  autoplay with sound, the page mutes the player and plays on (`onAutoplayBlocked`), so the worst case
  is the muted video of before. Whether a given box allows it is a check on that box.
- **Offline.** Direct video files (not HLS or DASH, which are segmented and may be live) read through a
  Media3 `CacheDataSource` keyed by URL, on a `SimpleCache` in `filesDir/video-cache`, least recently
  used out past 1 GB. A looping file plays offline after one full play. YouTube is never cached, so it
  stays black offline and retries as before. Nothing revalidates a cached file, so a file replaced
  at the same link keeps playing the old copy on every TV that cached it: a changed video needs a new link.
- **Failures.** A video file, HLS or DASH link that fails (no network yet, an outage) goes black and
  starts again after the same pause as YouTube: 10 s, doubling up to 5 minutes, and back to 10 s once
  it plays (#97).

The plan also described two other ways to pick the queue, rotating through the queues with a link and
following the queue whose number changed last. The answer chose the spotlight queue and the contract has
no field to pick a mode, so they are not built.

## Contract

- `videoURL` (`''` = no video) and `videoVolume` (1 or 0) of `queues/{id}`, unchanged.
- The portal accepts exactly what TVs play. It classifies a link with the contract's
  `classifyVideoUrl` (`admin-portal/packages/contract/src/audit/queues.ts`), kept in step with
  android-tv `LegacyVideo.kt`, which the web app reaches through the new `@qms/contract/video`
  export.
- Accepted: a YouTube video ("YouTube video, on repeat"), a YouTube playlist ("YouTube playlist,
  in order, then again") and a direct file, MP4, HLS or DASH ("Video file, on repeat"). A direct
  link with another extension is accepted too, with its own line, "A link TVs try as a video file.
  Check it plays on a TV.", because the TV stays black unless such a link serves a raw video.
- Refused, each with its reason: `http://` links (release builds block cleartext), YouTube mixes
  (`list=RD...`, which YouTube makes for each viewer), malformed links and YouTube links with no
  id. A link saved earlier and left untouched never blocks another edit.
- Before saving, `youtube.com/shorts/ID`, `/embed/ID` and `/live/ID` become
  `https://www.youtube.com/watch?v=ID` (a `list` parameter is kept), so TVs already out there
  play them.
- The Video sound switch writes `videoVolume` 1 or 0. A TV plays YouTube muted whatever the
  switch says until it runs piece 2's release, so the switch's help says video files and YouTube
  play their sound when on and a TV plays YouTube muted until its app is updated, true before and
  after the update.
- Only changed fields are written. An operator TV plays a new link within seconds, with no app
  update.

## Pieces

1. **queue-video** (`feat(admin-portal)`): the epic, this document and the form. Built: a Video
   link and Video sound switch on the add and edit form, a rights and ads hint, a video glyph on a
   list row. Unit tests (labels, rewrite, form mapping) and Playwright on the emulators (set a
   playlist, set a file link, clear it, refuse `http://`).
2. **tv-video-layouts** (`feat(android-tv)`, independent review): the three layouts above, the
   file cache and the YouTube sound switch. Built. Goldens at 1920x1080 and 1280x720 with 1, 4 and 12
   queues, unit tests of the queue choice, a MockWebServer test of the cache and the registry tests.
3. **layout-video-picker** (`feat(admin-portal)`, independent review): built. The Layout window
   (`LayoutModal`, `data/layouts.ts`) offers the three video layouts to TVs whose
   `info.appVersionCode` reaches their `minVersionCode` (1014); a test holds the portal's list equal to
   `android-tv/contract/templates.json`. Each is sketched with the account's real queues and a video
   placeholder. The spotlight select shows for them, and under it the window says which queue's video
   plays (the spotlight queue, else the first by name) with its kind, that the queue has no link (its
   number shows large), or that its saved link does not play on TVs with the reason (an `http://` or
   mix link kept from before the form), each with a link to Queues to set or change it. When the layout or spotlight picked is not yet
   saved, the link reads Save and set it on Queues and saves the pick before opening Queues, so it is
   not lost. Save writes the TV's screen as before (`template`,
   `zones.queues.featuredQueueId`); there is no new screen field. Unit tests (offered list by app
   version) and Playwright on the emulators (a spotlight queue with a playlist whose saved
   spotlight id is checked, one with none, a refused saved link and a plain link, and Save and set it on Queues saving the pick, and a TV on 1013 not
   offered the video layouts).
4. **upload-plan** (#83): a read-only plan for uploading own video files.

## Out of scope

Uploading files (piece 4 plans it), per-screen playlists, video on a schedule, caching YouTube, a Portuguese UI.
