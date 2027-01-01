import { Center, Loader, MantineProvider } from '@mantine/core';
import { RouterProvider } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from './auth/context';
import { LandingPage } from './pages/LandingPage';
import { type AppRouter, createAppRouter } from './router';
import { theme } from './theme';

/**
 * The router, re-running its guards whenever the auth state changes. A signed-out visitor at `/`
 * gets the public page instead of the router, so the sign-in guard never runs for it and a
 * signed-in one never sees the page: nothing is drawn until the auth state is known.
 */
export function AppRouterView({ router }: { router: AppRouter }) {
  const { state } = useAuth();
  const path = useSyncExternalStore(
    (notify) => router.history.subscribe(notify),
    () => router.history.location.pathname,
  );
  const landing = state.status === 'signedOut' && path === '/';
  // The guards would send a visitor to /sign-in before the page could show: while the auth state
  // is unknown they see the placeholder context, and at `/` a signed-out visitor is not guarded.
  useEffect(() => {
    if (!landing && state.status !== 'loading') void router.invalidate();
  }, [router, state, landing]);
  if (state.status === 'loading') {
    return (
      <Center h="100vh">
        <Loader aria-label="Loading" />
      </Center>
    );
  }
  if (landing) {
    return (
      <LandingPage
        onSignIn={() => {
          router.history.push('/sign-in');
        }}
      />
    );
  }
  return <RouterProvider router={router} context={{ auth: state }} />;
}

export function Shell({ children }: { children: React.ReactNode }) {
  return <MantineProvider theme={theme}>{children}</MantineProvider>;
}

export function App() {
  const [router] = useState(() => createAppRouter());
  return <AppRouterView router={router} />;
}
