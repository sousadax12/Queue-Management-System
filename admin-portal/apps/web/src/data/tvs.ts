import {
  type Firestore,
  type Timestamp,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useDb } from './context';
import { screenDoc, tvScreenId } from './layouts';

export interface TvRow {
  uid: string;
  name: string;
  online: boolean;
  /** Epoch millis; null when the box has not reported yet. */
  lastSeenMs: number | null;
  /** Operator TVs show one queue and have no layout; a box that reports no app is a display. */
  app: 'display' | 'operator';
  /** Null until the box has reported its version. */
  appVersionCode: number | null;
  siteId: string | null;
  screenId: string | null;
}

/** A box reports every `heartbeatSec` (default 600) and counts as offline after 2.5 missed beats. */
const OFFLINE_AFTER_BEATS = 2.5;
const DEFAULT_HEARTBEAT_SEC = 600;

export function toTvRow(uid: string, data: Record<string, unknown>, nowMs: number): TvRow {
  const lastSeen = data.lastSeenAt as Timestamp | null | undefined;
  const lastSeenMs = typeof lastSeen?.toMillis === 'function' ? lastSeen.toMillis() : null;
  const heartbeat = (data.info as { heartbeatSec?: unknown } | undefined)?.heartbeatSec;
  const beatSec =
    typeof heartbeat === 'number' && heartbeat > 0 ? heartbeat : DEFAULT_HEARTBEAT_SEC;
  const info = data.info as { app?: unknown; appVersionCode?: unknown } | undefined;
  const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
  return {
    uid,
    app: info?.app === 'operator' ? 'operator' : 'display',
    appVersionCode: typeof info?.appVersionCode === 'number' ? info.appVersionCode : null,
    siteId: str(data.siteId),
    screenId: str(data.screenId),
    name: typeof data.name === 'string' && data.name !== '' ? data.name : 'TV',
    online: lastSeenMs !== null && nowMs - lastSeenMs <= OFFLINE_AFTER_BEATS * beatSec * 1000,
    lastSeenMs,
  };
}

export function lastSeenText(lastSeenMs: number | null, nowMs: number): string {
  if (lastSeenMs === null) return 'Not seen yet';
  const sec = Math.max(0, Math.round((nowMs - lastSeenMs) / 1000));
  if (sec < 60) return 'Seen just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `Seen ${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 48) return `Seen ${hours} h ago`;
  return `Seen ${Math.round(hours / 24)} days ago`;
}

export type TvList =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: TvRow[]; nowMs: number };

/**
 * The account's boxes, live; a manager's rules need the query to name their establishments, so
 * `scope` narrows it. Re-evaluates online state every 30 s without a new read.
 */
export function useTvs(orgId: string, scope: string[] | null = null): TvList {
  const db = useDb();
  const [snapshot, setSnapshot] = useState<
    { uid: string; data: Record<string, unknown> }[] | 'error' | null
  >(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const key = scope?.join(',') ?? null;

  useEffect(() => {
    return onSnapshot(
      query(
        collection(db, 'devices'),
        where('orgId', '==', orgId),
        ...(key === null ? [] : [where('siteId', 'in', key.split(','))]),
      ),
      (snap) => {
        setSnapshot(snap.docs.map((d) => ({ uid: d.id, data: d.data() })));
      },
      () => {
        setSnapshot('error');
      },
    );
  }, [db, orgId, key]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      clearInterval(id);
    };
  }, []);

  if (snapshot === 'error') return { status: 'error' };
  if (snapshot === null) return { status: 'loading' };
  const rows = snapshot
    .map((d) => toTvRow(d.uid, d.data, nowMs))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { status: 'ready', rows, nowMs };
}

export async function readAccountName(db: Firestore, orgId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'orgs', orgId));
  const name: unknown = snap.get('name');
  return typeof name === 'string' ? name : null;
}

/** What a screen says about its layout: its template and spotlight queue. */
export interface ScreenLayout {
  template: string;
  featuredQueueId: string | null;
}

export type ScreenLayouts = Map<string, ScreenLayout>;

/**
 * The screens of a site by id, live; empty until the first read. The rules read `orgId` from each
 * screen, so the query must filter on it to be allowed.
 */
export function useScreens(orgId: string, siteId: string | null): ScreenLayouts {
  const db = useDb();
  const [screens, setScreens] = useState<{ siteId: string; map: ScreenLayouts } | null>(null);
  useEffect(() => {
    if (siteId === null) return;
    return onSnapshot(
      query(collection(db, 'sites', siteId, 'screens'), where('orgId', '==', orgId)),
      (snap) => {
        const map: ScreenLayouts = new Map();
        for (const d of snap.docs) {
          const featured: unknown = d.get('zones.queues.featuredQueueId');
          map.set(d.id, {
            template: String(d.get('template') ?? ''),
            featuredQueueId: typeof featured === 'string' ? featured : null,
          });
        }
        setScreens({ siteId, map });
      },
      () => {
        setScreens(null);
      },
    );
  }, [db, orgId, siteId]);
  return screens?.siteId === siteId ? screens.map : new Map<string, ScreenLayout>();
}

/**
 * Writes the TV's own screen, then points the device at it: the rules need the screen to exist
 * before `screenId` can name it.
 */
export async function saveTvLayout(
  db: Firestore,
  who: { orgId: string; uid: string },
  tv: { uid: string; name: string; siteId: string },
  choice: { template: Parameters<typeof screenDoc>[0]['template']; featuredQueueId: string | null },
): Promise<void> {
  const screenId = tvScreenId(tv.uid);
  await setDoc(
    doc(db, 'sites', tv.siteId, 'screens', screenId),
    screenDoc({
      orgId: who.orgId,
      tvName: tv.name,
      template: choice.template,
      featuredQueueId: choice.featuredQueueId,
      uid: who.uid,
    }),
  );
  await updateDoc(doc(db, 'devices', tv.uid), {
    screenId,
    updatedAt: serverTimestamp(),
    updatedBy: who.uid,
  });
}
