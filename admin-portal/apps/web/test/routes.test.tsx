import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppRouterView, Shell } from '../src/App';
import { type Api, ApiError, type InviteView } from '../src/api';
import type { Access } from '../src/auth/access';
import { type AuthActions, AuthContext, type AuthState } from '../src/auth/context';
import { safeRedirect } from '../src/auth/guard';
import { createAppRouter } from '../src/router';

// The pages below read Firestore, which the Playwright journeys cover on the emulators: here they
// only show what the route handed them, so the guards and the site a manager's queries must name are read.
vi.mock('../src/pages/TvsPage', () => ({
  TvsPage: ({ scope }: { scope: string[] | null }) => (
    <h2>{`Your TVs (site ${scope?.join('+') ?? 'all'})`}</h2>
  ),
}));
vi.mock('../src/pages/QueuesPage', () => ({
  QueuesPage: () => <h2>Queues page</h2>,
}));
vi.mock('../src/pages/PairPage', () => ({
  PairPage: () => <h2>Add a TV</h2>,
}));
vi.mock('../src/pages/EstablishmentsPage', () => ({
  EstablishmentsPage: () => <h2>Establishments page</h2>,
}));
vi.mock('../src/pages/PeoplePage', () => ({
  PeoplePage: () => <h2>People page</h2>,
}));
vi.mock('../src/pages/EstablishmentMenu', () => ({
  EstablishmentMenu: () => <span>Establishment menu</span>,
}));

function actions(): AuthActions {
  return {
    signInWithGoogle: vi.fn(() => Promise.resolve()),
    signInWithPassword: vi.fn(() => Promise.resolve()),
    signUpWithPassword: vi.fn(() => Promise.resolve()),
    sendPasswordReset: vi.fn(() => Promise.resolve()),
    sendVerificationEmail: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
  };
}

const notUsed = () => Promise.reject(new Error('not used'));
const noApi: Api = {
  createAccount: notUsed,
  pair: notUsed,
  moveTv: notUsed,
  createEstablishment: notUsed,
  unpair: notUsed,
  me: notUsed,
  switchActive: notUsed,
  createInvite: notUsed,
  describeInvite: notUsed,
  acceptInvite: notUsed,
  declineInvite: notUsed,
  cancelInvite: notUsed,
  changeMember: notUsed,
  removeMember: notUsed,
};

const user = { uid: 'uid_1', email: 'ana@example.com', displayName: 'Ana' };
const signedIn = (access: Access): AuthState => ({ status: 'signedIn', user, access });

function renderAt(path: string, state: AuthState, acts = actions(), api: Api = noApi) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(
    <Shell>
      <AuthContext.Provider value={{ state, api, redirectError: null, ...acts }}>
        <AppRouterView router={router} />
      </AuthContext.Provider>
    </Shell>,
  );
  return { router, acts };
}

describe('route guard', () => {
  // The public-page plan (QUMS-66, part public-page, home=portal): a signed-out visitor at /
  // sees the page, a signed-in one lands on Your TVs and never sees it.
  it('shows the public page at / to a signed-out visitor, with Entrar and Criar conta opening sign-in', async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetcher);
    const user = userEvent.setup();
    const { router } = renderAt('/', { status: 'signedOut' });
    expect(
      await screen.findByRole('heading', { level: 1, name: /As senhas do seu balcão/ }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/sign-in');

    await user.click(screen.getAllByRole('link', { name: 'Entrar' })[0]!);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    vi.unstubAllGlobals();
  });

  it('keeps a visitor at / once the sign-in state is read as signed out', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));
    const view = (state: AuthState) => (
      <Shell>
        <AuthContext.Provider value={{ state, api: noApi, redirectError: null, ...actions() }}>
          <AppRouterView router={router} />
        </AuthContext.Provider>
      </Shell>
    );
    const { rerender } = render(view({ status: 'loading' }));
    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
    rerender(view({ status: 'signedOut' }));
    expect(await screen.findByRole('link', { name: 'Criar conta' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    vi.unstubAllGlobals();
  });

  it('switches the public page to English', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const user = userEvent.setup();
    renderAt('/', { status: 'signedOut' });
    await user.click(await screen.findByRole('button', { name: 'English' }));
    expect(
      screen.getByRole('heading', { level: 1, name: /Your counter’s queue numbers/ }),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('lands a signed-in account on Your TVs without showing the public page', async () => {
    const manager = signedIn({
      kind: 'staff',
      claims: { role: 'orgAdmin', org: 'org_a', sites: [] },
    });
    const { router } = renderAt('/', manager);
    expect(await screen.findByRole('heading', { name: /^Your TVs/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('link', { name: 'Criar conta' })).not.toBeInTheDocument();
  });

  it('sends a signed-out user from a portal page to sign-in, remembering where they were going', async () => {
    const { router } = renderAt('/queues', { status: 'signedOut' });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toEqual({ redirect: '/queues' });
  });

  it('shows the dashboard to a platform admin', async () => {
    renderAt(
      '/',
      signedIn({ kind: 'staff', claims: { role: 'platformAdmin', org: null, sites: [] } }),
    );
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Platform admin')).toBeInTheDocument();
  });

  it('shows "no access" to a signed-in user without a role, and lets them re-check', async () => {
    const { router, acts } = renderAt('/', signedIn({ kind: 'noRole' }));
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/no-access');
    expect(screen.getByText('uid_1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(acts.refresh).toHaveBeenCalled();
  });

  it("gives a manager their establishment's TVs, Add a TV and Queues, and no People", async () => {
    const manager = signedIn({
      kind: 'staff',
      claims: { role: 'manager', org: 'org_a', sites: ['site_1'] },
    });
    const { router } = renderAt('/', manager);
    expect(
      await screen.findByRole('heading', { name: 'Your TVs (site site_1)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Queues' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a TV' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'People' })).not.toBeInTheDocument();
    await router.navigate({ to: '/queues' });
    expect(await screen.findByRole('heading', { name: 'Queues page' })).toBeInTheDocument();
    await router.navigate({ to: '/pair' });
    expect(await screen.findByRole('heading', { name: 'Add a TV' })).toBeInTheDocument();
  });

  it('sends a manager home from People and Establishments, which only admins have', async () => {
    const manager = signedIn({
      kind: 'staff',
      claims: { role: 'manager', org: 'org_a', sites: ['site_1'] },
    });
    for (const path of ['/people', '/establishments']) {
      const { router } = renderAt(path, manager);
      expect(
        await screen.findByRole('heading', { name: 'Your TVs (site site_1)' }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
      expect(screen.queryByRole('link', { name: 'Establishments' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('names every establishment of a manager of several to their queries', async () => {
    const manager = signedIn({
      kind: 'staff',
      claims: { role: 'manager', org: 'org_a', sites: ['site_1', 'site_2'] },
    });
    renderAt('/', manager);
    expect(
      await screen.findByRole('heading', { name: 'Your TVs (site site_1+site_2)' }),
    ).toBeInTheDocument();
  });

  it('gives an admin the Establishments page', async () => {
    const admin = signedIn({
      kind: 'staff',
      claims: { role: 'orgAdmin', org: 'org_a', sites: [] },
    });
    const { router } = renderAt('/', admin);
    await userEvent.click(await screen.findByRole('link', { name: 'Establishments' }));
    expect(await screen.findByRole('heading', { name: 'Establishments page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/establishments');
  });

  it('shows an admin every TV of the account and the People page', async () => {
    const admin = signedIn({
      kind: 'staff',
      claims: { role: 'orgAdmin', org: 'org_a', sites: [] },
    });
    const { router } = renderAt('/', admin);
    expect(await screen.findByRole('heading', { name: 'Your TVs (site all)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'People' }));
    expect(await screen.findByRole('heading', { name: 'People page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/people');
  });

  it('keeps an operator on the dashboard, off TVs, Queues and People', async () => {
    const operator = signedIn({
      kind: 'staff',
      claims: { role: 'operator', org: 'org_a', sites: ['site_1'] },
    });
    for (const path of ['/queues', '/pair', '/people', '/establishments']) {
      const { router } = renderAt(path, operator);
      expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
      expect(screen.queryByRole('link', { name: 'Queues' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('lists the invitations of a first sign-in beside starting an own account', async () => {
    const { router } = renderAt(
      '/',
      signedIn({
        kind: 'invited',
        invites: [
          {
            id: 'inv_1',
            orgId: 'org_a',
            accountName: 'Santos Pharmacy',
            role: 'manager',
            expiresAt: '2027-01-15T10:00:00.000Z',
          },
        ],
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'You have been invited' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/invitations');
    expect(screen.getByTestId('invitation')).toHaveTextContent('Manage Santos Pharmacy as Manager');
    expect(screen.getByRole('button', { name: 'Start my own account' })).toBeInTheDocument();
  });

  it('starts an own account with ownAccount, then re-reads the token', async () => {
    const api = {
      ...noApi,
      createAccount: vi.fn(() =>
        Promise.resolve({ orgId: 'o', siteId: 's', status: 'active', created: true }),
      ),
    };
    const { acts } = renderAt(
      '/invitations',
      signedIn({ kind: 'invited', invites: [] }),
      actions(),
      api,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Start my own account' }));
    await waitFor(() => {
      expect(api.createAccount).toHaveBeenCalledWith(true);
      expect(acts.refresh).toHaveBeenCalled();
    });
  });

  it("says why a new customer's account could not be set up, and offers to try again", async () => {
    const { acts } = renderAt(
      '/',
      signedIn({ kind: 'setupFailed', message: 'This account has 3 TVs already.' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Account setup failed' }),
    ).toBeInTheDocument();
    expect(screen.getByText('This account has 3 TVs already.')).toBeInTheDocument();
    expect(screen.queryByText(/Ask an admin/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(acts.refresh).toHaveBeenCalled();
  });

  it('asks a password user to verify their email first', async () => {
    const { router } = renderAt('/', signedIn({ kind: 'unverified' }));
    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/verify-email');
  });

  it('moves a staff user off /sign-in and /no-access', async () => {
    const staff = signedIn({
      kind: 'staff',
      claims: { role: 'platformAdmin', org: null, sites: [] },
    });
    const { router } = renderAt('/no-access', staff);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('sign-in page', () => {
  it('signs in with email and password', async () => {
    const { acts } = renderAt('/sign-in', { status: 'signedOut' });
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with email' }));
    await waitFor(() => {
      expect(acts.signInWithPassword).toHaveBeenCalledWith('ana@example.com', 'secret-pass');
    });
  });

  it('signs in with Google', async () => {
    const { acts } = renderAt('/sign-in', { status: 'signedOut' });
    await userEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(acts.signInWithGoogle).toHaveBeenCalled();
  });

  it('shows Firebase errors in plain words', async () => {
    const acts = actions();
    acts.signInWithPassword = vi.fn(() =>
      Promise.reject(Object.assign(new Error('x'), { code: 'auth/invalid-credential' })),
    );
    renderAt('/sign-in', { status: 'signedOut' }, acts);
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with email' }));
    expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument();
  });
});

describe('safeRedirect', () => {
  it('only allows same-origin paths', () => {
    expect(safeRedirect('/orgs?x=1')).toBe('/orgs?x=1');
    expect(safeRedirect('//evil.example')).toBe('/');
    expect(safeRedirect('https://evil.example')).toBe('/');
    expect(safeRedirect(undefined)).toBe('/');
  });
});

describe('invite page', () => {
  const view: InviteView = {
    id: 'inv_1',
    status: 'pending',
    role: 'manager',
    establishments: ['Santos Pharmacy'],
    accountName: 'Santos Pharmacy',
    invitedBy: 'Rita Santos',
    email: 'j***@g***.com',
    expiresAt: '2027-01-15T10:00:00.000Z',
  };
  const apiWith = (over: Partial<Api>): Api => ({
    ...noApi,
    describeInvite: () => Promise.resolve(view),
    ...over,
  });

  it('says who invites to what, and offers Google or a password to someone signed out', async () => {
    renderAt('/invite/inv_1', { status: 'signedOut' }, actions(), apiWith({}));
    expect(
      await screen.findByRole('heading', { name: 'Join Santos Pharmacy' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Rita Santos invited you to manage/)).toBeInTheDocument();
    expect(screen.getByText(/The invitation is for j\*\*\*@g\*\*\*\.com/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
  });

  it('sets a password that returns to the invite after verification', async () => {
    const { acts } = renderAt('/invite/inv_1', { status: 'signedOut' }, actions(), apiWith({}));
    await userEvent.type(await screen.findByLabelText('Email'), 'joao@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'long-enough-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Set a password' }));
    await waitFor(() => {
      expect(acts.signUpWithPassword).toHaveBeenCalledWith(
        'joao@example.com',
        'long-enough-pass',
        '/invite/inv_1',
      );
    });
  });

  it('accepts as the signed-in person and re-reads the token', async () => {
    const acceptInvite = vi.fn(() => Promise.resolve());
    const { acts } = renderAt(
      '/invite/inv_1',
      signedIn({ kind: 'noRole' }),
      actions(),
      apiWith({ acceptInvite }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => {
      expect(acceptInvite).toHaveBeenCalledWith('inv_1');
      expect(acts.refresh).toHaveBeenCalled();
    });
  });

  it("shows the server's reason when the signed-in email is not the invited one", async () => {
    const acceptInvite = vi.fn(() =>
      Promise.reject(
        new ApiError(403, 'wrong_email', 'This invitation is for another email address'),
      ),
    );
    renderAt('/invite/inv_1', signedIn({ kind: 'noRole' }), actions(), apiWith({ acceptInvite }));
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(
      await screen.findByText('This invitation is for another email address'),
    ).toBeInTheDocument();
  });

  it('asks a password sign-up to verify before accepting', async () => {
    renderAt('/invite/inv_1', signedIn({ kind: 'unverified' }), actions(), apiWith({}));
    expect(await screen.findByText(/We sent a verification link/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
  });

  it('says so when the invitation was cancelled or has expired', async () => {
    renderAt(
      '/invite/inv_1',
      { status: 'signedOut' },
      actions(),
      apiWith({ describeInvite: () => Promise.resolve({ ...view, status: 'expired' }) }),
    );
    expect(
      await screen.findByText('This invitation has expired. Ask for a new one.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });

  it('says the link is not valid for an unknown invitation', async () => {
    renderAt(
      '/invite/nope',
      { status: 'signedOut' },
      actions(),
      apiWith({
        describeInvite: () =>
          Promise.reject(new ApiError(404, 'invite_not_found', 'No such invitation')),
      }),
    );
    expect(await screen.findByText(/This invitation link is not valid/)).toBeInTheDocument();
  });
});
