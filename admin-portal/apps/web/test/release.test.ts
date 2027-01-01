/** The download buttons' numbers (QUMS-66, part public-page): version and size from GitHub, else the build-time ones. */
import { describe, expect, it } from 'vitest';
import { FALLBACK_APPS, fetchLatestApps, megabytes, parseRelease } from '../src/landing/release';

// The shape of GitHub's releases/latest answer for operator-v2.7.0, trimmed to what the page reads.
const release = (names: Record<string, number>) => ({
  tag_name: 'operator-v2.7.0',
  assets: Object.entries(names).map(([name, size]) => ({ name, size })),
});

describe('parseRelease', () => {
  it('reads the version from the tag and the sizes from the fixed-name files', () => {
    expect(
      parseRelease(
        release({ 'queue-display-tv.apk': 14_912_345, 'queue-operator.apk': 15_100_000 }),
      ),
    ).toEqual({
      display: { version: '2.7.0', bytes: 14_912_345 },
      operator: { version: '2.7.0', bytes: 15_100_000 },
    });
  });

  it('falls back to the versioned names of releases from before the fixed ones', () => {
    expect(
      parseRelease(
        release({
          'queue-display-tv-2.7.0.apk': 14_900_000,
          'queue-operator-2.7.0.apk': 15_100_000,
        }),
      ),
    ).toMatchObject({ display: { bytes: 14_900_000 }, operator: { bytes: 15_100_000 } });
  });

  it('gives nothing for a release without both apps', () => {
    expect(parseRelease(release({ 'queue-display-tv.apk': 1 }))).toBeNull();
    expect(parseRelease({ message: 'Not Found' })).toBeNull();
  });
});

describe('fetchLatestApps', () => {
  it('keeps the build-time numbers when GitHub is unreachable or refuses', async () => {
    expect(await fetchLatestApps(() => Promise.reject(new Error('offline')))).toBe(FALLBACK_APPS);
    expect(await fetchLatestApps(() => Promise.resolve(new Response('{}', { status: 403 })))).toBe(
      FALLBACK_APPS,
    );
  });

  it('uses the newest release when GitHub answers', async () => {
    const body = JSON.stringify(
      release({ 'queue-display-tv.apk': 16_000_000, 'queue-operator.apk': 15_500_000 }),
    );
    const apps = await fetchLatestApps(() => Promise.resolve(new Response(body)));
    expect(apps.display.bytes).toBe(16_000_000);
  });
});

describe('megabytes', () => {
  it('counts 14 900 000 bytes as 14.9 MB', () => {
    expect(megabytes(14_900_000)).toBe('14.9 MB');
  });
});
