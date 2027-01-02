import { FALLBACK_APPS as BUILT_APPS } from './fallback-apps.generated.ts';

/** What the download buttons say about an app: the release's version and the file's size. */
export interface AppFile {
  version: string;
  bytes: number;
}

export interface LatestApps {
  display: AppFile;
  operator: AppFile;
}

/**
 * Shown until GitHub answers, and kept if it does not. The build writes these numbers from the
 * newest `operator-v*` release (scripts/update-fallback-apps.ts); a stale number only shows an
 * older version.
 */
export const FALLBACK_APPS: LatestApps = BUILT_APPS;

export const LATEST_RELEASE_API =
  'https://api.github.com/repos/sousadax12/Queue-Management-System/releases/latest';

interface ReleaseJson {
  tag_name?: unknown;
  assets?: unknown;
}

/**
 * Reads a GitHub release. The files are found by the fixed name the short addresses use, or by
 * the versioned name older releases carry. Null when the release has no such file.
 */
export function parseRelease(json: unknown): LatestApps | null {
  const { tag_name: tag, assets } = json as ReleaseJson;
  if (typeof tag !== 'string' || !Array.isArray(assets)) return null;
  const version = tag.replace(/^operator-v/, '');
  const sizeOf = (stem: string): number | null => {
    for (const asset of assets as { name?: unknown; size?: unknown }[]) {
      if (
        (asset.name === `${stem}.apk` || asset.name === `${stem}-${version}.apk`) &&
        typeof asset.size === 'number'
      ) {
        return asset.size;
      }
    }
    return null;
  };
  const display = sizeOf('queue-display-tv');
  const operator = sizeOf('queue-operator');
  if (display === null || operator === null) return null;
  return { display: { version, bytes: display }, operator: { version, bytes: operator } };
}

/** The newest release, or the build-time numbers when GitHub is unreachable or answers oddly. */
export async function fetchLatestApps(
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<LatestApps> {
  try {
    const response = await fetcher(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      ...(signal && { signal }),
    });
    if (!response.ok) return FALLBACK_APPS;
    return parseRelease(await response.json()) ?? FALLBACK_APPS;
  } catch {
    return FALLBACK_APPS;
  }
}

/** 14 900 000 bytes as "14.9 MB", the way the release page counts. */
export function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
