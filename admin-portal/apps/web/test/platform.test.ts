/** Task: popup sign-in on desktop; redirect on phones and installed apps. */
import { describe, expect, it } from 'vitest';
import { prefersRedirectSignIn } from '../src/auth/platform';

const desktop =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const pixel =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';

describe('prefersRedirectSignIn', () => {
  it('keeps the popup on a desktop browser', () => {
    expect(
      prefersRedirectSignIn({ standalone: false, coarsePointer: false, userAgent: desktop }),
    ).toBe(false);
  });

  it.each([
    ['an iPhone', { standalone: false, coarsePointer: true, userAgent: iphone }],
    ['an Android phone', { standalone: false, coarsePointer: true, userAgent: pixel }],
    [
      'an installed app on a desktop',
      { standalone: true, coarsePointer: false, userAgent: desktop },
    ],
    ['an iPhone home-screen app', { standalone: true, coarsePointer: true, userAgent: iphone }],
  ])('redirects on %s', (_name, env) => {
    expect(prefersRedirectSignIn(env)).toBe(true);
  });
});
