import { QUEUE_DEFAULTS, queueSchema } from '@qms/contract';
import {
  type Firestore,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useDb } from './context';
import { rewriteVideoLink } from './video';

/** Font Awesome 7 Free Solid icons a customer can pick; all are in the TVs' bundled font. */
export const QUEUE_ICONS = [
  { codePoint: 0xf007, name: 'Person' },
  { codePoint: 0xf0c0, name: 'People' },
  { codePoint: 0xf193, name: 'Wheelchair' },
  { codePoint: 0xf77c, name: 'Baby' },
  { codePoint: 0xf484, name: 'Pills' },
  { codePoint: 0xf0f1, name: 'Stethoscope' },
  { codePoint: 0xf5c9, name: 'Tooth' },
  { codePoint: 0xf09d, name: 'Credit card' },
  { codePoint: 0xf153, name: 'Euro sign' },
  { codePoint: 0xf543, name: 'Receipt' },
  { codePoint: 0xf466, name: 'Box' },
  { codePoint: 0xf0d1, name: 'Truck' },
  { codePoint: 0xf0e0, name: 'Envelope' },
  { codePoint: 0xf095, name: 'Phone' },
  { codePoint: 0xf05a, name: 'Information' },
  { codePoint: 0xf059, name: 'Question' },
  { codePoint: 0xf005, name: 'Star' },
  { codePoint: 0xf004, name: 'Heart' },
  { codePoint: 0xf015, name: 'House' },
  { codePoint: 0xf07a, name: 'Shopping cart' },
  { codePoint: 0xf2e7, name: 'Utensils' },
  { codePoint: 0xf7b6, name: 'Hot drink' },
  { codePoint: 0xf0c4, name: 'Scissors' },
  { codePoint: 0xf2c2, name: 'ID card' },
] as const;

export const QUEUE_SWATCHES = [
  { hex: '#2D5B9F', name: 'Blue' },
  { hex: '#2F9E44', name: 'Green' },
  { hex: '#E8590C', name: 'Orange' },
  { hex: '#C92A2A', name: 'Red' },
  { hex: '#862E9C', name: 'Purple' },
  { hex: '#0C8599', name: 'Teal' },
  { hex: '#FAB005', name: 'Yellow' },
  { hex: '#343A40', name: 'Dark grey' },
] as const;

export const MAX_QUEUE_NAME = 40;

/** What the add and edit form holds: colours as `#RRGGBB`, sound as on or off. */
export interface QueueForm {
  name: string;
  icon: number;
  backgroundColor: string;
  foregroundColor: string;
  sound: boolean;
  /** A link TVs play on repeat; empty = no video. */
  videoURL: string;
  videoSound: boolean;
}

export interface QueueRow {
  id: string;
  name: string;
  icon: number;
  backgroundColor: number;
  foregroundColor: number;
  sound: boolean;
  number: number;
  videoURL: string;
  videoSound: boolean;
}

/** Unsigned ARGB as the contract stores it (Flutter's `Color.value`), opaque. */
export function hexToArgb(hex: string): number {
  return (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;
}

export function argbToHex(argb: number): string {
  return `#${(argb & 0xffffff).toString(16).padStart(6, '0').toUpperCase()}`;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or black, whichever reads better on `backgroundHex` (WCAG contrast ratio). */
export function contrastText(backgroundHex: string): '#FFFFFF' | '#000000' {
  const l = luminance(backgroundHex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#FFFFFF' : '#000000';
}

export function formFields(form: QueueForm) {
  return {
    name: form.name.trim(),
    icon: form.icon,
    backgroundColor: hexToArgb(form.backgroundColor),
    foregroundColor: hexToArgb(form.foregroundColor),
    soundVolume: form.sound ? 1 : 0,
    videoURL: rewriteVideoLink(form.videoURL),
    videoVolume: form.videoSound ? 1 : 0,
  };
}

export function formOf(row: QueueRow): QueueForm {
  return {
    name: row.name,
    icon: row.icon,
    backgroundColor: argbToHex(row.backgroundColor),
    foregroundColor: argbToHex(row.foregroundColor),
    sound: row.sound,
    videoURL: row.videoURL,
    videoSound: row.videoSound,
  };
}

export const NEW_QUEUE_FORM: QueueForm = {
  name: '',
  icon: QUEUE_DEFAULTS.icon,
  backgroundColor: argbToHex(QUEUE_DEFAULTS.backgroundColor),
  foregroundColor: argbToHex(QUEUE_DEFAULTS.foregroundColor),
  sound: true,
  videoURL: '',
  videoSound: false,
};

export function toQueueRow(id: string, data: Record<string, unknown>): QueueRow {
  const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback);
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    icon: num(data.icon, QUEUE_DEFAULTS.icon),
    backgroundColor: num(data.backgroundColor, QUEUE_DEFAULTS.backgroundColor),
    foregroundColor: num(data.foregroundColor, QUEUE_DEFAULTS.foregroundColor),
    sound: num(data.soundVolume, 1) !== 0,
    number: num(data.number, 0),
    videoURL: typeof data.videoURL === 'string' ? data.videoURL : '',
    videoSound: num(data.videoVolume, 0) !== 0,
  };
}

/** The TVs' order (Queue.BY_NAME): plain UTF-16 string order, then id; never locale-aware. */
export function sortQueues(rows: QueueRow[]): QueueRow[] {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...rows].sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id));
}

/** Names are unique within the account, ignoring case and surrounding spaces. */
export function nameTaken(name: string, rows: QueueRow[], selfId?: string): boolean {
  const key = name.trim().toLowerCase();
  return rows.some((r) => r.id !== selfId && r.name.trim().toLowerCase() === key);
}

export type QueueList =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: QueueRow[] };

/**
 * The account's queues, live. A manager's rules match only queries that name their
 * establishment, so `siteId` narrows the query; an admin passes null for the whole account.
 */
export function useQueues(orgId: string, siteId: string | null = null): QueueList {
  const db = useDb();
  const [state, setState] = useState<QueueList>({ status: 'loading' });
  useEffect(() => {
    return onSnapshot(
      query(
        collection(db, 'queues'),
        where('orgId', '==', orgId),
        ...(siteId === null ? [] : [where('siteId', '==', siteId)]),
      ),
      (snap) => {
        setState({
          status: 'ready',
          rows: sortQueues(snap.docs.map((d) => toQueueRow(d.id, d.data()))),
        });
      },
      () => {
        setState({ status: 'error' });
      },
    );
  }, [db, orgId, siteId]);
  return state;
}

export type StarterSite =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'none' }
  | { status: 'ready'; siteId: string };

/**
 * The establishment new queues and TVs go into: a manager's own, else the one sign-up made.
 * `none` means the org doc has no starterSiteId.
 */
export function useEstablishmentSite(
  orgId: string,
  managerSite: string | null = null,
): StarterSite {
  const db = useDb();
  const [site, setSite] = useState<StarterSite>({ status: 'loading' });
  useEffect(() => {
    if (managerSite !== null) return;
    let live = true;
    getDoc(doc(db, 'orgs', orgId))
      .then((snap) => {
        const id: unknown = snap.get('starterSiteId');
        if (live) {
          setSite(
            typeof id === 'string' && id !== ''
              ? { status: 'ready', siteId: id }
              : { status: 'none' },
          );
        }
      })
      .catch(() => {
        if (live) setSite({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [db, orgId, managerSite]);
  return managerSite === null ? site : { status: 'ready', siteId: managerSite };
}

export async function createQueue(
  db: Firestore,
  who: { orgId: string; siteId: string; uid: string },
  form: QueueForm,
): Promise<void> {
  const fields = queueSchema.parse({
    ...QUEUE_DEFAULTS,
    orgId: who.orgId,
    siteId: who.siteId,
    ...formFields(form),
  });
  await addDoc(collection(db, 'queues'), {
    ...fields,
    updatedAt: serverTimestamp(),
    updatedBy: who.uid,
  });
}

/** Writes only what the form changed, leaving everything else as it is, such as another admin's edit. */
export async function updateQueue(
  db: Firestore,
  uid: string,
  before: QueueRow,
  form: QueueForm,
): Promise<void> {
  const next = formFields(form);
  const old = formFields(formOf(before));
  const changed = Object.fromEntries(
    Object.entries(next).filter(([key, value]) => old[key as keyof typeof old] !== value),
  );
  if (Object.keys(changed).length === 0) return;
  await updateDoc(doc(db, 'queues', before.id), {
    ...changed,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });
}

export async function resetQueue(db: Firestore, id: string): Promise<void> {
  await updateDoc(doc(db, 'queues', id), { number: 0 });
}

export async function deleteQueue(db: Firestore, id: string): Promise<void> {
  await deleteDoc(doc(db, 'queues', id));
}
