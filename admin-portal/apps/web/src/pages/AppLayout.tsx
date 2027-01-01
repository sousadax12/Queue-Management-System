import { AppShell, Badge, Button, Group, NavLink, Text } from '@mantine/core';
import { Link, Outlet, getRouteApi } from '@tanstack/react-router';
import { ROLE_LABELS, useAuth } from '../auth/context';
import { isAdmin, managesTvs } from '../auth/guard';
import { EstablishmentMenu } from './EstablishmentMenu';

const appRoute = getRouteApi('/app');

/**
 * Header around every signed-in page, with the navigation in a sidebar on wide screens and a
 * bar under the thumb on phones.
 */
export function AppLayout() {
  const { claims } = appRoute.useRouteContext();
  const auth = useAuth();
  const email = auth.state.status === 'signedIn' ? auth.state.user.email : null;
  const customer = managesTvs(claims);

  const links = (
    <>
      <NavLink
        component={Link}
        to="/"
        label={customer ? 'Your TVs' : 'Dashboard'}
        activeOptions={{ exact: true }}
      />
      {customer && <NavLink component={Link} to="/queues" label="Queues" />}
      {customer && <NavLink component={Link} to="/pair" label="Add a TV" />}
      {isAdmin(claims) && <NavLink component={Link} to="/establishments" label="Establishments" />}
      {isAdmin(claims) && <NavLink component={Link} to="/people" label="People" />}
    </>
  );

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 220, breakpoint: 'sm', collapsed: { mobile: true } }}
      footer={{ height: 'calc(56px + env(safe-area-inset-bottom))' }}
      padding={{ base: 'md', sm: 'lg' }}
    >
      <AppShell.Header pt="env(safe-area-inset-top)" h="calc(56px + env(safe-area-inset-top))">
        <Group h="56" px="md" justify="space-between" wrap="nowrap">
          {customer ? (
            <EstablishmentMenu claims={claims} />
          ) : (
            <Text fw={700}>Queue Management</Text>
          )}
          <Group gap="sm" wrap="nowrap">
            {!customer && <Badge variant="light">{ROLE_LABELS[claims.role]}</Badge>}
            <Text size="sm" c="dimmed" visibleFrom="sm">
              {email}
            </Text>
            <Button size="xs" variant="default" onClick={() => void auth.signOut()}>
              Sign out
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="sm">{links}</AppShell.Navbar>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
      <AppShell.Footer hiddenFrom="sm" pb="env(safe-area-inset-bottom)">
        <Group h={56} grow gap={0} wrap="nowrap">
          {links}
        </Group>
      </AppShell.Footer>
    </AppShell>
  );
}
