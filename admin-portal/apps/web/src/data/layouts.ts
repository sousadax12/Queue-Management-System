import { SERVER_TIMESTAMP, type TemplateId, screenSchema } from '@qms/contract';
import { serverTimestamp } from 'firebase/firestore';

export interface Layout {
  id: TemplateId;
  label: string;
  blurb: string;
  /** Takes a spotlight queue (`zones.queues.featuredQueueId`). */
  featured: boolean;
  /**
   * The first `appVersionCode` that draws it: the same number as `android-tv/contract/templates.json`,
   * which a test holds equal (the portal's image is built without android-tv/).
   */
  minVersionCode: number;
}

const GRID: Layout = {
  id: 'queues_only',
  label: 'Grid',
  blurb: 'Every queue gets a tile of the same size.',
  featured: false,
  minVersionCode: 1013,
};

export const LAYOUTS: readonly Layout[] = [
  GRID,
  {
    id: 'queues_board',
    label: 'Board',
    blurb: 'One row per queue with the number on the right.',
    featured: false,
    minVersionCode: 1013,
  },
  {
    id: 'featured_side',
    label: 'Featured beside',
    blurb: 'The chosen queue fills two-thirds of the screen; the others are listed beside it.',
    featured: true,
    minVersionCode: 1013,
  },
  {
    id: 'featured_top',
    label: 'Featured above',
    blurb: 'The chosen queue runs across the top; the others are tiles below.',
    featured: true,
    minVersionCode: 1013,
  },
  {
    id: 'single_queue',
    label: 'Single queue',
    blurb: 'The chosen queue fills the screen and no other shows.',
    featured: true,
    minVersionCode: 1013,
  },
];

export function layoutOf(template: unknown): Layout {
  return LAYOUTS.find((l) => l.id === template) ?? GRID;
}

/** The layouts a TV's app draws. A box that has not reported its version is offered none. */
export function layoutsFor(appVersionCode: number | null): Layout[] {
  if (appVersionCode === null) return [];
  return LAYOUTS.filter((l) => appVersionCode >= l.minVersionCode);
}

/** The screen id of a TV's own screen; Remove deletes the same one (media-api). */
export const tvScreenId = (deviceUid: string) => `scr_${deviceUid}`;

/** The spotlight is the chosen queue, else the first by name: `queues` is in the TVs' order. */
export function spotlightOf<Q extends { id: string }>(
  queues: readonly Q[],
  featuredQueueId: string | null,
): Q | undefined {
  return queues.find((q) => q.id === featuredQueueId) ?? queues[0];
}

/** The screen doc a TV's Layout button writes, checked by the contract's `screenSchema`. */
export function screenDoc(input: {
  orgId: string;
  tvName: string;
  template: TemplateId;
  featuredQueueId: string | null;
  uid: string;
}) {
  const featured = layoutOf(input.template).featured && input.featuredQueueId !== null;
  const fields = screenSchema.parse({
    orgId: input.orgId,
    name: input.tvName,
    template: input.template,
    zones: {
      queues: { chime: true, ...(featured && { featuredQueueId: input.featuredQueueId }) },
    },
    maxVideoHeight: 1080,
    safeAreaPercent: 5,
    updatedAt: SERVER_TIMESTAMP,
    updatedBy: input.uid,
  });
  return { ...fields, updatedAt: serverTimestamp() };
}
