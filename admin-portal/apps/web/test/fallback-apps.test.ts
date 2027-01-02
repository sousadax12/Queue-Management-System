/** The build's fallback numbers come from the newest release (scripts/update-fallback-apps.ts). */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { refreshFallbackApps } from '../scripts/update-fallback-apps.ts';

// operator-v2.7.0 as GitHub answered it: the versioned files only, sizes as published.
const release = {
  tag_name: 'operator-v2.7.0',
  assets: [
    { name: 'queue-display-tv-2.7.0.apk', size: 14_892_090 },
    { name: 'queue-operator-2.7.0.apk', size: 15_114_481 },
  ],
};

const fetcherFor =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

async function tempFile(text: string): Promise<URL> {
  const file = join(await mkdtemp(join(tmpdir(), 'fallback-apps-')), 'fallback-apps.generated.ts');
  await writeFile(file, text);
  return pathToFileURL(file);
}

describe('refreshFallbackApps', () => {
  it('writes the newest release version and sizes into the file', async () => {
    const file = await tempFile('old');
    expect(await refreshFallbackApps(fetcherFor(release), file)).toBe('updated');
    expect(await readFile(file, 'utf8')).toBe(
      [
        '// Written by scripts/update-fallback-apps.ts from the newest operator release. Do not edit.',
        '',
        'export const FALLBACK_APPS = {',
        "  display: { version: '2.7.0', bytes: 14_892_090 },",
        "  operator: { version: '2.7.0', bytes: 15_114_481 },",
        '};',
        '',
      ].join('\n'),
    );
  });

  it('keeps the file when GitHub refuses, and leaves it alone when nothing changed', async () => {
    const before = '// the numbers already in place';
    const file = await tempFile(before);
    expect(await refreshFallbackApps(fetcherFor({ message: 'rate limited' }, 403), file)).toBe(
      'kept',
    );
    expect(await readFile(file, 'utf8')).toBe(before);

    await refreshFallbackApps(fetcherFor(release), file);
    expect(await refreshFallbackApps(fetcherFor(release), file)).toBe('unchanged');
  });
});
