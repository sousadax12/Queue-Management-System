/**
 * Writes src/landing/fallback-apps.generated.ts from the newest operator release, so the public
 * page's build-time numbers follow each release. Runs before every build (`prebuild`). When GitHub
 * cannot be read, the file already in place is kept and the build goes on.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { type LatestApps, LATEST_RELEASE_API, parseRelease } from '../src/landing/release.ts';

export const GENERATED_FILE = new URL('../src/landing/fallback-apps.generated.ts', import.meta.url);

/** The file's text, in the format prettier keeps, so `pnpm lint` passes on it. */
export function render({ display, operator }: LatestApps): string {
  const line = (name: string, app: LatestApps['display']) =>
    `  ${name}: { version: '${app.version}', bytes: ${groupDigits(app.bytes)} },`;
  return [
    '// Written by scripts/update-fallback-apps.ts from the newest operator release. Do not edit.',
    '',
    'export const FALLBACK_APPS = {',
    line('display', display),
    line('operator', operator),
    '};',
    '',
  ].join('\n');
}

function groupDigits(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '_');
}

/** Returns what happened to the file: updated, unchanged, or kept because GitHub gave no release. */
export async function refreshFallbackApps(
  fetcher: typeof fetch = fetch,
  file: URL = GENERATED_FILE,
): Promise<'updated' | 'unchanged' | 'kept'> {
  let apps: LatestApps | null;
  try {
    const response = await fetcher(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    apps = response.ok ? parseRelease(await response.json()) : null;
  } catch {
    apps = null;
  }
  if (apps === null) {
    console.warn(`No release to read the fallback from; keeping ${file.pathname}.`);
    return 'kept';
  }
  const text = render(apps);
  const current = await readFile(file, 'utf8').catch(() => '');
  if (current === text) return 'unchanged';
  await writeFile(file, text);
  return 'updated';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`Fallback apps: ${await refreshFallbackApps()}`);
}
