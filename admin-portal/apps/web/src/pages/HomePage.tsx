import { getRouteApi } from '@tanstack/react-router';
import { DashboardPage } from './DashboardPage';
import { TvsPage } from './TvsPage';

const appRoute = getRouteApi('/app');

/** Customers land on their TVs; platform admins, who belong to no account, keep the dashboard. */
export function HomePage() {
  const { claims } = appRoute.useRouteContext();
  return claims.org === null ? <DashboardPage /> : <TvsPage orgId={claims.org} />;
}
