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

/** TVs an account may pair; the hosted portal shares one free Firebase plan (QUMS-8, question 2). */
export const SIGNUP_MAX_DEVICES = 3;

/** Doc ids come from the uid, so a repeated sign-up finds what an earlier one made. */
export const starterIds = (uid: string) => ({
  org: `org_${uid}`,
  site: `site_${uid}`,
  screen: `scr_${uid}`,
  queue: `q_${uid}`,
});

export interface StarterInput {
  uid: string;
  accountName: string;
  approval: boolean;
  timeZone: string;
  locale: string;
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
  const ids = starterIds(input.uid);
  const audit = { updatedAt: SERVER_TIMESTAMP, updatedBy: input.uid };
  return {
    org: orgSchema.parse({
      name: input.accountName,
      status: input.approval ? 'pending' : 'active',
      createdAt: SERVER_TIMESTAMP,
      starterSiteId: ids.site,
      maxDevices: SIGNUP_MAX_DEVICES,
      ...audit,
    }),
    site: siteSchema.parse({
      orgId: ids.org,
      name: 'Main site',
      timeZone: input.timeZone,
      locale: input.locale,
      defaultScreenId: ids.screen,
      ticker: { feedUrls: [], speedDpPerSec: 60, refreshMinutes: 15 },
      chime: { enabled: true, volume: 1 },
      maintenanceHour: 3,
      ...audit,
    }),
    screen: screenSchema.parse({
      orgId: ids.org,
      name: 'Main screen',
      template: 'queues_only',
      zones: { queues: { chime: true } },
      maxVideoHeight: 1080,
      safeAreaPercent: 5,
      ...audit,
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
