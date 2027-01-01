import {
  QUEUE_DEFAULTS,
  SERVER_TIMESTAMP,
  type OrgDoc,
  type QueueDoc,
  type ScreenDoc,
  type SiteDoc,
  orgSchema,
  queueSchema,
  screenSchema,
  siteSchema,
} from '@qms/contract';

/** TVs an account may pair; the hosted portal shares one free Firebase plan. */
export const SIGNUP_MAX_DEVICES = 3;

/**
 * Doc ids come from the uid, so a repeated sign-up finds what an earlier one made. A person
 * removed from their first account gets a later generation, a new account beside the old one.
 */
export const starterIds = (uid: string, generation = 1) => {
  const tail = generation === 1 ? uid : `${uid}_${generation}`;
  return { org: `org_${tail}`, site: `site_${tail}`, screen: `scr_${tail}`, queue: `q_${tail}` };
};

export interface StarterInput {
  uid: string;
  generation?: number;
  accountName: string;
  timeZone: string;
  locale: string;
}

export interface SiteDocsInput {
  orgId: string;
  screenId: string;
  name: string;
  timeZone: string;
  locale: string;
  by: string;
}

/** An establishment and its default screen, which shows every queue of the site. */
export function buildSiteDocs(input: SiteDocsInput): { site: SiteDoc; screen: ScreenDoc } {
  const audit = { updatedAt: SERVER_TIMESTAMP, updatedBy: input.by };
  return {
    site: siteSchema.parse({
      orgId: input.orgId,
      name: input.name,
      timeZone: input.timeZone,
      locale: input.locale,
      defaultScreenId: input.screenId,
      ticker: { feedUrls: [], speedDpPerSec: 60, refreshMinutes: 15 },
      chime: { enabled: true, volume: 1 },
      maintenanceHour: 3,
      ...audit,
    }),
    screen: screenSchema.parse({
      orgId: input.orgId,
      name: 'Main screen',
      template: 'queues_only',
      zones: { queues: { chime: true } },
      maxVideoHeight: 1080,
      safeAreaPercent: 5,
      ...audit,
    }),
  };
}

export interface StarterDocs {
  org: OrgDoc;
  site: SiteDoc;
  screen: ScreenDoc;
  queue: QueueDoc;
}

/**
 * The account a new customer starts with: an org, one site, its default screen and one queue
 * carrying every legacy field, so a paired TV shows something at once. Parsed through the
 * contract schemas, so what is written is what the TV and the portal read.
 */
export function buildStarterDocs(input: StarterInput): StarterDocs {
  const ids = starterIds(input.uid, input.generation);
  const audit = { updatedAt: SERVER_TIMESTAMP, updatedBy: input.uid };
  return {
    org: orgSchema.parse({
      name: input.accountName,
      status: 'active',
      createdAt: SERVER_TIMESTAMP,
      starterSiteId: ids.site,
      maxDevices: SIGNUP_MAX_DEVICES,
      ...audit,
    }),
    ...buildSiteDocs({
      orgId: ids.org,
      screenId: ids.screen,
      name: input.accountName,
      timeZone: input.timeZone,
      locale: input.locale,
      by: input.uid,
    }),
    queue: queueSchema.parse({
      ...QUEUE_DEFAULTS,
      orgId: ids.org,
      siteId: ids.site,
      name: 'Queue 1',
      ...audit,
    }),
  };
}
