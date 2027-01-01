import {
  type RouterHistory,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import type { CustomClaims } from '@qms/contract';
import { z } from 'zod';
import type { AuthState } from './auth/context';
import { PORTAL_ROLES, isAdmin, managesTvs, requireRole, safeRedirect } from './auth/guard';
import { AppLayout } from './pages/AppLayout';
import { EstablishmentsPage } from './pages/EstablishmentsPage';
import { HomePage } from './pages/HomePage';
import { InvitationsPage } from './pages/InvitationsPage';
import { InvitePage } from './pages/InvitePage';
import { PeoplePage } from './pages/PeoplePage';
import { PairConfirmPage } from './pages/PairConfirmPage';
import { PairPage } from './pages/PairPage';
import { QueuesPage } from './pages/QueuesPage';
import { NoAccessPage } from './pages/NoAccessPage';
import { SignInPage } from './pages/SignInPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

export interface RouterContext {
  auth: AuthState;
}

/* eslint-disable @typescript-eslint/only-throw-error -- TanStack Router redirects are thrown */

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: ({ context, search }) => {
    if (context.auth.status === 'signedIn') throw redirect({ href: safeRedirect(search.redirect) });
  },
  component: SignInPage,
});

const verifyEmailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/verify-email',
  beforeLoad: ({ context: { auth } }) => {
    if (auth.status !== 'signedIn') throw redirect({ to: '/sign-in' });
    if (auth.access.kind !== 'unverified') throw redirect({ to: '/' });
  },
  component: VerifyEmailPage,
});

const noAccessRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/no-access',
  beforeLoad: ({ context: { auth } }) => {
    if (auth.status !== 'signedIn') throw redirect({ to: '/sign-in' });
    if (auth.access.kind === 'unverified') throw redirect({ to: '/verify-email' });
    if (auth.access.kind === 'invited') throw redirect({ to: '/invitations' });
    if (auth.access.kind === 'staff' && PORTAL_ROLES.includes(auth.access.claims.role)) {
      throw redirect({ to: '/' });
    }
  },
  component: NoAccessPage,
});

/** Open to anyone with the link: the page says who invites, and asks to sign in before it accepts. */
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$id',
  component: InvitePage,
});

const invitationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invitations',
  beforeLoad: ({ context: { auth } }) => {
    if (auth.status !== 'signedIn') throw redirect({ to: '/sign-in' });
    if (auth.access.kind !== 'invited') throw redirect({ to: '/' });
  },
  component: InvitationsPage,
});

/** Everything behind sign-in and a role. */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: ({ context, location }) => ({
    claims: requireRole(context.auth, PORTAL_ROLES, location.href),
  }),
  component: AppLayout,
});

const dashboardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: HomePage,
});

/** Admins and the managers of an establishment: the server refuses operators and platform admins a TV. */
const requireTvManager = ({ context }: { context: { claims: CustomClaims } }) => {
  if (!managesTvs(context.claims)) throw redirect({ to: '/' });
};

/** People are an admin's to manage. */
const requireAdmin = ({ context }: { context: { claims: CustomClaims } }) => {
  if (!isAdmin(context.claims)) throw redirect({ to: '/' });
};

const pairRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/pair',
  beforeLoad: requireTvManager,
  component: PairPage,
});

const pairConfirmRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/pair/$code',
  beforeLoad: requireTvManager,
  component: PairConfirmPage,
});

const queuesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/queues',
  beforeLoad: requireTvManager,
  component: QueuesPage,
});

const establishmentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/establishments',
  beforeLoad: requireAdmin,
  component: EstablishmentsPage,
});

const peopleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/people',
  beforeLoad: requireAdmin,
  component: PeoplePage,
});

/* eslint-enable @typescript-eslint/only-throw-error */

export const routeTree = rootRoute.addChildren([
  signInRoute,
  verifyEmailRoute,
  noAccessRoute,
  inviteRoute,
  invitationsRoute,
  appRoute.addChildren([
    dashboardRoute,
    queuesRoute,
    establishmentsRoute,
    peopleRoute,
    pairRoute,
    pairConfirmRoute,
  ]),
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history && { history }),
    defaultPreload: false,
    // Set by <RouterProvider context> from the AuthProvider.
    context: { auth: { status: 'loading' } },
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
