import { type Target, resolveTarget } from '@qms/contract/admin';

export interface Config {
  port: number;
  target: Target;
  /** Reverse proxies in front of the server; the client IP is that many hops from the right of X-Forwarded-For. */
  trustProxyHops: number;
  /** Browser origins allowed to call the API cross-origin. Empty when the portal proxies `/api`. */
  corsOrigins: string[];
  /** `choose`: an invite is Admin or Manager. `admin`: every invite makes an Admin. */
  roles: 'choose' | 'admin';
  /** `several`: a person joins many accounts and switches. `one`: one account each; accepting replaces an empty own account. */
  accounts: 'several' | 'one';
}

function int(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const v = env[name]?.trim();
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
  return n;
}

function choice<T extends string>(
  env: NodeJS.ProcessEnv,
  name: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const v = env[name]?.trim();
  if (v === undefined || v === '') return fallback;
  if (!(allowed as readonly string[]).includes(v)) {
    throw new Error(`${name} must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}

/**
 * A real project needs `FIREBASE_PROJECT_ID`; without it the server only starts against the
 * emulators, so a missing variable in production fails at start instead of writing to a demo project.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const project = env.FIREBASE_PROJECT_ID?.trim() || undefined;
  if (project === undefined && !env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      'FIREBASE_PROJECT_ID is required (or FIRESTORE_EMULATOR_HOST for a local emulator run)',
    );
  }
  return {
    port: int(env, 'PORT', 8080),
    target: resolveTarget({ project, allowProduction: true, env }),
    trustProxyHops: int(env, 'TRUST_PROXY_HOPS', 1),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o !== ''),
    roles: choice(env, 'INVITE_ROLES', ['choose', 'admin'], 'choose'),
    accounts: choice(env, 'ACCOUNTS', ['several', 'one'], 'several'),
  };
}
