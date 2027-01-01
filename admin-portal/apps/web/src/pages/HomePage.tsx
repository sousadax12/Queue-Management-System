import { getRouteApi } from '@tanstack/react-router';
import { managerSiteOf, managesTvs } from '../auth/guard';
import { DashboardPage } from './DashboardPage';
import { TvsPage } from './TvsPage';

const appRoute = getRouteApi('/app');

/** Those who manage TVs land on them; everyone else keeps the dashboard. */
export function HomePage() {
  const { claims } = appRoute.useRouteContext();
  return managesTvs(claims) ? (
    <TvsPage orgId={claims.org} managerSite={managerSiteOf(claims)} />
  ) : (
    <DashboardPage />
  );
}
