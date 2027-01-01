import { type Firestore, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useDb } from './context';

export const MAX_ESTABLISHMENT_NAME = 60;

/** The establishment's name, live; null until read or when the site has none. */
export function useEstablishmentName(siteId: string | null): string | null {
  const db = useDb();
  const [read, setRead] = useState<{ siteId: string; name: string | null } | null>(null);
  useEffect(() => {
    if (siteId === null) return;
    return onSnapshot(
      doc(db, 'sites', siteId),
      (snap) => {
        const name: unknown = snap.get('name');
        setRead({ siteId, name: typeof name === 'string' && name !== '' ? name : null });
      },
      () => {
        setRead({ siteId, name: null });
      },
    );
  }, [db, siteId]);
  return read?.siteId === siteId ? read.name : null;
}

/**
 * Renames the establishment. Each account has one for now, and the switcher and the invite page
 * show the account's name, so an admin's rename moves both in one write; a manager's rules reach
 * the site only.
 */
export async function renameEstablishment(
  db: Firestore,
  who: { orgId: string; siteId: string; uid: string; admin: boolean },
  name: string,
): Promise<void> {
  const audit = { updatedAt: serverTimestamp(), updatedBy: who.uid };
  const batch = writeBatch(db);
  batch.update(doc(db, 'sites', who.siteId), { name, ...audit });
  if (who.admin) batch.update(doc(db, 'orgs', who.orgId), { name, ...audit });
  await batch.commit();
}
