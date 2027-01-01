import { type VideoClass, classifyVideoUrl } from '@qms/contract/video';

/** What a TV plays for a link that `checkVideoLink` accepts. */
export type PlayableClass = 'youtube' | 'youtube-playlist' | 'file' | 'link';

export const VIDEO_LABELS: Record<PlayableClass, string> = {
  youtube: 'YouTube video, on repeat',
  'youtube-playlist': 'YouTube playlist, in order, then again',
  file: 'Video file, on repeat',
  // Not .mp4, .m3u8 or .mpd: the TV hands it to its player and shows black unless that is a raw video.
  link: 'A link TVs try as a video file. Check it plays on a TV.',
};

const REFUSALS: Partial<Record<VideoClass, string>> = {
  http: 'TVs block http:// links. Use an https:// link.',
  malformed: 'This is not a web link. Paste a full link that starts with https://.',
  'youtube-no-id':
    'This YouTube link has no video or playlist id. Copy the link from the video page.',
};

const MIX_REFUSAL =
  'This is a YouTube mix, which YouTube makes for each viewer. Use a playlist link instead.';

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const WRAPPED_ID = /^\/(?:shorts|embed|live)\/([^/]+)\/?$/;

const isYoutube = (url: URL) => {
  const host = url.hostname.toLowerCase();
  return host === 'youtube.com' || host.endsWith('.youtube.com');
};

const isYoutuBe = (url: URL) => {
  const host = url.hostname.toLowerCase();
  return host === 'youtu.be' || host.endsWith('.youtu.be');
};

/** Not `URL.canParse`: the portal's build targets browsers that lack it. */
function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * Shorts, embed and live links carry the id in the path, which TVs already out there do not
 * read: they get the `watch?v=` link they do. Any other link comes back trimmed and unchanged.
 */
export function rewriteVideoLink(raw: string): string {
  const trimmed = raw.trim();
  const url = parseUrl(trimmed);
  if (!url) return trimmed;
  const id = isYoutube(url) ? WRAPPED_ID.exec(url.pathname)?.[1] : undefined;
  // `embed/videoseries` is an embedded playlist and happens to be 11 characters long.
  if (!id || id === 'videoseries' || !YOUTUBE_ID.test(id)) return trimmed;
  const watch = new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v', id);
  const list = url.searchParams.get('list');
  if (list) watch.searchParams.set('list', list);
  return watch.toString();
}

export type VideoCheck =
  { ok: true; url: string; kind: 'none' | PlayableClass } | { ok: false; reason: string };

/** Accepts what TVs play, as the contract classifies it, and gives the reason for the rest. */
export function checkVideoLink(raw: string): VideoCheck {
  const url = rewriteVideoLink(raw);
  if (url === '') return { ok: true, url, kind: 'none' };
  const parsed = parseUrl(url);
  // A mix with a video of its own classifies as that video; the TV would play it alone.
  if (
    parsed &&
    (isYoutube(parsed) || isYoutuBe(parsed)) &&
    parsed.searchParams.get('list')?.startsWith('RD')
  ) {
    return { ok: false, reason: MIX_REFUSAL };
  }
  const cls = classifyVideoUrl(url);
  switch (cls) {
    case 'empty':
      return { ok: true, url: '', kind: 'none' };
    case 'youtube':
    case 'youtube-playlist':
      return { ok: true, url, kind: cls };
    case 'mp4':
    case 'hls-dash':
      return { ok: true, url, kind: 'file' };
    case 'other':
      return { ok: true, url, kind: 'link' };
    default:
      return { ok: false, reason: REFUSALS[cls] ?? MIX_REFUSAL };
  }
}
