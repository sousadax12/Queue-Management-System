import {
  type Firestore,
  type Timestamp,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useDb } from './context';

export interface TvRow {
  uid: string;
  name: string;
  online: boolean;
  /** Epoch millis; null when the box has not reported yet. */
  lastSeenMs: number | null;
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
  return {
    uid,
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

/** The account's boxes, live. Re-evaluates online state every 30 s without a new read. */
export function useTvs(orgId: string): TvList {
  const db = useDb();
  const [snapshot, setSnapshot] = useState<
    { uid: string; data: Record<string, unknown> }[] | 'error' | null
  >(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'devices'), where('orgId', '==', orgId)),
      (snap) => {
        setSnapshot(snap.docs.map((d) => ({ uid: d.id, data: d.data() })));
      },
      () => {
        setSnapshot('error');
      },
    );
  }, [db, orgId]);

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
