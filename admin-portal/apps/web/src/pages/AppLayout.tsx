import {
  AppShell,
  Badge,
  Burger,
  Button,
  Divider,
  Drawer,
  Group,
  NavLink,
  Stack,
  Text,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Link, Outlet, getRouteApi, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { ROLE_LABELS, useAuth } from '../auth/context';
import { isAdmin, managesTvs } from '../auth/guard';
import { EstablishmentMenu } from './EstablishmentMenu';
import { Glyph } from './Glyph';

const appRoute = getRouteApi('/app');

// Font Awesome glyphs differ in width; a fixed box keeps the labels in one column.
const icon = (codePoint: number) => (
  <span style={{ display: 'inline-block', width: 22, textAlign: 'center' }}>
    <Glyph codePoint={codePoint} />
  </span>
);

/**
 * Header around every signed-in page, with the navigation in a sidebar on wide screens and in a
 * drawer behind a burger button on phones.
 */
export function AppLayout() {
  const { claims } = appRoute.useRouteContext();
  const auth = useAuth();
  const email = auth.state.status === 'signedIn' ? auth.state.user.email : null;
  const customer = managesTvs(claims);
  const [opened, { open, close }] = useDisclosure(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Also covers a route change the drawer did not cause, such as the browser's back button.
  useEffect(close, [pathname, close]);

  // A role with one page has nothing to choose from, so it gets no menu.
  const hasMenu = customer || isAdmin(claims);
  const signOut = (
    <Button size="xs" variant="default" onClick={() => void auth.signOut()}>
      Sign out
    </Button>
  );
  const links = (
    <>
      <NavLink
        component={Link}
        to="/"
        label={customer ? 'Your TVs' : 'Dashboard'}
        leftSection={icon(0xf26c)}
        activeOptions={{ exact: true }}
      />
      {customer && (
        <NavLink component={Link} to="/queues" label="Queues" leftSection={icon(0xf0cb)} />
      )}
      {customer && (
        <NavLink component={Link} to="/pair" label="Add a TV" leftSection={icon(0xf029)} />
      )}
      {isAdmin(claims) && (
        <NavLink
          component={Link}
          to="/establishments"
          label="Establishments"
          leftSection={icon(0xf54e)}
        />
      )}
      {isAdmin(claims) && (
        <NavLink component={Link} to="/people" label="People" leftSection={icon(0xf0c0)} />
      )}
    </>
  );

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 220, breakpoint: 'sm', collapsed: { mobile: true } }}
      padding={{ base: 'md', sm: 'lg' }}
    >
      <AppShell.Header pt="env(safe-area-inset-top)" h="calc(56px + env(safe-area-inset-top))">
        <Group h="56" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" miw={0}>
            {hasMenu && (
              <Burger
                hiddenFrom="sm"
                size="sm"
                opened={opened}
                onClick={open}
                aria-label="Open the menu"
              />
            )}
            {customer ? (
              <EstablishmentMenu claims={claims} />
            ) : (
              <Text fw={700}>Queue Management</Text>
            )}
          </Group>
          <Group gap="sm" wrap="nowrap">
            {!customer && <Badge variant="light">{ROLE_LABELS[claims.role]}</Badge>}
            <Text size="sm" c="dimmed" visibleFrom="sm">
              {email}
            </Text>
            {hasMenu ? (
              <Group visibleFrom="sm" wrap="nowrap">
                {signOut}
              </Group>
            ) : (
              signOut
            )}
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="sm">{links}</AppShell.Navbar>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
      {hasMenu && (
        <Drawer
          opened={opened}
          onClose={close}
          size={280}
          padding="sm"
          title="Menu"
          hiddenFrom="sm"
          closeOnEscape
          styles={{ body: { height: 'calc(100% - 60px)' } }}
        >
          <Stack h="100%" justify="space-between" gap="md">
            <div>{links}</div>
            <Stack gap="xs" pb="env(safe-area-inset-bottom)">
              <Divider />
              <Text size="sm" c="dimmed" truncate>
                {email}
              </Text>
              {signOut}
            </Stack>
          </Stack>
        </Drawer>
      )}
    </AppShell>
  );
}
