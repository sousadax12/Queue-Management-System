import { getRouteApi } from '@tanstack/react-router';
import { isCustomer } from '../auth/guard';
import { DashboardPage } from './DashboardPage';
import { TvsPage } from './TvsPage';

const appRoute = getRouteApi('/app');

/** Customers land on their TVs; staff, who manage no TVs of their own, keep the dashboard. */
export function HomePage() {
  const { claims } = appRoute.useRouteContext();
  return isCustomer(claims) ? <TvsPage orgId={claims.org} /> : <DashboardPage />;
}
