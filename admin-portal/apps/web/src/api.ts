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

export type InviteRole = 'orgAdmin' | 'manager';
export type MemberRole = 'orgAdmin' | 'manager' | 'operator';

/** What the invite link shows before sign-in: the address is masked, the link is the credential. */
export interface InviteView {
  id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  role: InviteRole;
  establishments: string[];
  accountName: string;
  invitedBy: string;
  email: string;
  expiresAt: string;
}

/** `GET /api/me`: the account in use, every account the person belongs to, and invitations waiting. */
export interface Me {
  uid: string;
  email: string | null;
  active: { orgId: string; role: string; sites: string[] } | null;
  memberships: { orgId: string; accountName: string; role: MemberRole; sites: string[] }[];
  invites: {
    id: string;
    orgId: string;
    accountName: string;
    role: InviteRole;
    expiresAt: string;
  }[];
}

export interface CreatedInvite {
  id: string;
  renewed: boolean;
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
  /** `ownAccount` asks for a new account although an invitation is waiting. */
  createAccount: (ownAccount?: boolean) => Promise<AccountSetup>;
  /** `siteId` names the establishment; left out, an account's first (starter) one is used. */
  pair: (code: string, siteId?: string) => Promise<PairedTv>;
  /** Puts a TV in another establishment; its own layout screen goes. */
  moveTv: (deviceUid: string, siteId: string) => Promise<void>;
  /** Admins: adds an establishment with its default screen. */
  createEstablishment: (site: { name: string; timeZone: string }) => Promise<{ siteId: string }>;
  unpair: (deviceUid: string) => Promise<void>;
  me: () => Promise<Me>;
  /** Makes another of the person's accounts the one their sign-in describes; refresh the token after. */
  switchActive: (orgId: string) => Promise<void>;
  createInvite: (invite: {
    email: string;
    role: InviteRole;
    siteIds?: string[];
  }) => Promise<CreatedInvite>;
  /** No sign-in needed: the page says who invites before it asks to sign in. */
  describeInvite: (id: string) => Promise<InviteView>;
  acceptInvite: (id: string) => Promise<void>;
  declineInvite: (id: string) => Promise<void>;
  cancelInvite: (id: string) => Promise<void>;
  changeMember: (uid: string, change: { role: InviteRole; sites?: string[] }) => Promise<void>;
  /** An admin removes anyone; anyone removes themselves (leaves) from the account in use. */
  removeMember: (uid: string) => Promise<void>;
}

export function createApi(
  baseUrl: string,
  getToken: () => Promise<string>,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Api {
  async function call(
    method: string,
    path: string,
    body?: unknown,
    signedIn = true,
  ): Promise<Response> {
    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(signedIn && { Authorization: `Bearer ${await getToken()}` }),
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
    async createAccount(ownAccount = false) {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await call('POST', '/api/account', {
        ...(timeZone && { timeZone }),
        locale: navigator.language || 'en',
        ...(ownAccount && { ownAccount }),
      });
      return (await res.json()) as AccountSetup;
    },
    async pair(code, siteId) {
      const res = await call('POST', '/api/pair', { code, ...(siteId && { siteId }) });
      return (await res.json()) as PairedTv;
    },
    async moveTv(deviceUid, siteId) {
      await call('POST', `/api/devices/${encodeURIComponent(deviceUid)}/move`, { siteId });
    },
    async createEstablishment(site) {
      return (await (await call('POST', '/api/sites', site)).json()) as { siteId: string };
    },
    async unpair(deviceUid) {
      await call('DELETE', `/api/devices/${encodeURIComponent(deviceUid)}`);
    },
    async me() {
      return (await (await call('GET', '/api/me')).json()) as Me;
    },
    async switchActive(orgId) {
      await call('POST', '/api/me/active', { orgId });
    },
    async createInvite(invite) {
      return (await (await call('POST', '/api/invites', invite)).json()) as CreatedInvite;
    },
    async describeInvite(id) {
      const res = await call('GET', `/api/invites/${encodeURIComponent(id)}`, undefined, false);
      return (await res.json()) as InviteView;
    },
    async acceptInvite(id) {
      await call('POST', `/api/invites/${encodeURIComponent(id)}/accept`);
    },
    async declineInvite(id) {
      await call('POST', `/api/invites/${encodeURIComponent(id)}/decline`);
    },
    async cancelInvite(id) {
      await call('DELETE', `/api/invites/${encodeURIComponent(id)}`);
    },
    async changeMember(uid, change) {
      await call('PATCH', `/api/members/${encodeURIComponent(uid)}`, change);
    },
    async removeMember(uid) {
      await call('DELETE', `/api/members/${encodeURIComponent(uid)}`);
    },
  };
}
