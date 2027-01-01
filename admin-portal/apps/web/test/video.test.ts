/**
 * The queue form's Video link accepts what TVs play (issue #80): the contract's
 * classifyVideoUrl decides, and Shorts, embed and live links are rewritten for TVs already out.
 */
import { describe, expect, it } from 'vitest';
import { VIDEO_LABELS, checkVideoLink, rewriteVideoLink } from '../src/data/video';

const WATCH = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

describe('rewriteVideoLink', () => {
  it.each([
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', WATCH],
    ['https://youtube.com/embed/dQw4w9WgXcQ?autoplay=1', WATCH],
    ['https://m.youtube.com/live/dQw4w9WgXcQ?feature=share', WATCH],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?list=PL123', `${WATCH}&list=PL123`],
    // Not rewritten: already a watch link, a playlist, a short id, another site.
    [WATCH, WATCH],
    [
      'https://www.youtube.com/embed/videoseries?list=PL123',
      'https://www.youtube.com/embed/videoseries?list=PL123',
    ],
    ['https://www.youtube.com/shorts/short', 'https://www.youtube.com/shorts/short'],
    ['https://example.com/shorts/dQw4w9WgXcQ', 'https://example.com/shorts/dQw4w9WgXcQ'],
    ['  ', ''],
  ])('%j becomes %j', (raw, expected) => {
    expect(rewriteVideoLink(raw)).toBe(expected);
  });
});

describe('checkVideoLink', () => {
  it.each([
    ['', 'none'],
    [WATCH, 'youtube'],
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'youtube'],
    ['https://www.youtube.com/playlist?list=PL123', 'youtube-playlist'],
    [`${WATCH}&list=PL123`, 'youtube-playlist'],
    ['https://cdn.example.com/loop.mp4', 'file'],
    ['https://cdn.example.com/live/index.m3u8', 'file'],
    ['https://vimeo.com/76979871', 'link'],
  ])('%j is %s', (raw, kind) => {
    expect(checkVideoLink(raw)).toMatchObject({ ok: true, kind });
  });

  it('labels what the TV plays', () => {
    expect(VIDEO_LABELS).toEqual({
      youtube: 'YouTube video, on repeat',
      'youtube-playlist': 'YouTube playlist, in order, then again',
      file: 'Video file, on repeat',
      link: 'A link TVs try as a video file. Check it plays on a TV.',
    });
  });

  it.each([
    ['http://cdn.example.com/loop.mp4', 'http://'],
    ['https://www.youtube.com/playlist?list=RDdQw4w9WgXcQ', 'mix'],
    [`${WATCH}&list=RDdQw4w9WgXcQ`, 'mix'],
    ['https://youtu.be/dQw4w9WgXcQ?list=RDdQw4w9WgXcQ', 'mix'],
    ['loop.mp4', 'not a web link'],
    ['https://www.youtube.com/watch?v=short', 'no video or playlist id'],
    ['https://youtu.be/', 'no video or playlist id'],
  ])('refuses %j with a reason that says %s', (raw, words) => {
    const check = checkVideoLink(raw);
    expect(check.ok).toBe(false);
    expect(!check.ok && check.reason).toContain(words);
  });
});
