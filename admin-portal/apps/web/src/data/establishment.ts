import {
  type Firestore,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useDb } from './context';

export const MAX_ESTABLISHMENT_NAME = 60;

/** An establishment is a site of the account: where TVs and queues are put. */
export interface Establishment {
  id: string;
  name: string;
  timeZone: string;
}

export type EstablishmentList =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; sites: Establishment[] };

export function toEstablishment(id: string, data: Record<string, unknown>): Establishment {
  const str = (v: unknown, fallback: string) => (typeof v === 'string' && v !== '' ? v : fallback);
  return { id, name: str(data.name, 'Establishment'), timeZone: str(data.timeZone, 'UTC') };
}

export const byName = (a: Establishment, b: Establishment) =>
  a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1);

/**
 * The establishments the person works in, live, by name. An admin reads the account's by its
 * `orgId`; a manager's rules allow only a site they manage, so each of theirs is read by id.
 */
export function useEstablishments(orgId: string, scope: string[] | null): EstablishmentList {
  const db = useDb();
  const [state, setState] = useState<EstablishmentList>({ status: 'loading' });
  const key = scope?.join(',') ?? null;
  useEffect(() => {
    if (key === null) {
      return onSnapshot(
        query(collection(db, 'sites'), where('orgId', '==', orgId)),
        (snap) => {
          setState({
            status: 'ready',
            sites: snap.docs.map((d) => toEstablishment(d.id, d.data())).sort(byName),
          });
        },
        () => {
          setState({ status: 'error' });
        },
      );
    }
    const ids = key.split(',');
    const read = new Map<string, Establishment | null>();
    const publish = () => {
      if (read.size < ids.length) return;
      const sites = [...read.values()].flatMap((s) => s ?? []);
      setState({ status: 'ready', sites: sites.sort(byName) });
    };
    const stops = ids.map((id) =>
      onSnapshot(
        doc(db, 'sites', id),
        (snap) => {
          read.set(id, snap.exists() ? toEstablishment(id, snap.data()) : null);
          publish();
        },
        () => {
          setState({ status: 'error' });
        },
      ),
    );
    return () => {
      stops.forEach((stop) => {
        stop();
      });
    };
  }, [db, orgId, key]);
  return state;
}

/** Every IANA zone the browser knows, for the time zone choice. */
export function timeZones(current?: string): string[] {
  const all = Intl.supportedValuesOf('timeZone');
  return current && !all.includes(current) ? [current, ...all] : all;
}

/**
 * Renames an establishment: admins only. An account with a single establishment shares its name
 * with the account (the switcher and the invite page show the account's), so that rename moves
 * both in one write; with several the account keeps its own name.
 */
export async function renameEstablishment(
  db: Firestore,
  who: { orgId: string; siteId: string; uid: string },
  name: string,
  alsoAccount: boolean,
): Promise<void> {
  const audit = { updatedAt: serverTimestamp(), updatedBy: who.uid };
  const batch = writeBatch(db);
  batch.update(doc(db, 'sites', who.siteId), { name, ...audit });
  if (alsoAccount) batch.update(doc(db, 'orgs', who.orgId), { name, ...audit });
  await batch.commit();
}
