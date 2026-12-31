/** The server's `/api/*`, called with the signed-in person's ID token. */
export interface PairedTv {
  deviceUid: string;
  orgId: string;
  siteId: string;
  screenId: string;
  name: string;
}

export interface AccountSetup {
  orgId: string;
  siteId: string;
  status: string;
  created: boolean;
}

/** A refusal from the server: `code` is its machine name, `message` is fit to show a person. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Api {
  createAccount: () => Promise<AccountSetup>;
  pair: (code: string) => Promise<PairedTv>;
  unpair: (deviceUid: string) => Promise<void>;
}

export function createApi(
  baseUrl: string,
  getToken: () => Promise<string>,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Api {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${await getToken()}`,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new ApiError(0, 'network', 'Could not reach the server. Check your connection.');
    }
    if (res.ok) return res;
    const err = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new ApiError(
      res.status,
      err?.error ?? 'unknown',
      err?.message ?? 'Something went wrong. Try again.',
    );
  }

  return {
    async createAccount() {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await call('POST', '/api/account', {
        ...(timeZone && { timeZone }),
        locale: navigator.language || 'en',
      });
      return (await res.json()) as AccountSetup;
    },
    async pair(code) {
      const res = await call('POST', '/api/pair', { code });
      return (await res.json()) as PairedTv;
    },
    async unpair(deviceUid) {
      await call('DELETE', `/api/devices/${encodeURIComponent(deviceUid)}`);
    },
  };
}
