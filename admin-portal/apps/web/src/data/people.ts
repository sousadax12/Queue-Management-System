import type { Timestamp } from 'firebase/firestore';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import type { InviteRole, MemberRole } from '../api';
import { ROLE_LABELS } from '../auth/context';
import { useDb } from './context';

export interface MemberRow {
  uid: string;
  email: string;
  displayName: string | null;
  role: MemberRole;
  /** Establishments of a manager or box sign-in; empty for an admin. */
  sites: string[];
}

export interface InviteRow {
  id: string;
  email: string;
  role: InviteRole;
  /** Establishments a manager is invited to; empty for an admin. */
  siteIds: string[];
  expiresAtMs: number;
}

export type Live<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: T[] };

const byEmail = (a: { email: string }, b: { email: string }) => a.email.localeCompare(b.email);

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const MEMBER_ROLES: readonly string[] = ['orgAdmin', 'manager', 'operator'];

export function toMemberRow(data: Record<string, unknown>): MemberRow | null {
  const { uid, email, displayName, role } = data;
  if (typeof uid !== 'string' || typeof email !== 'string') return null;
  if (typeof role !== 'string' || !MEMBER_ROLES.includes(role)) return null;
  return {
    uid,
    email,
    displayName: typeof displayName === 'string' && displayName !== '' ? displayName : null,
    role: role as MemberRole,
    sites: strings(data.sites),
  };
}

/** A pending invite that is still open: expiry is not stored, it is a pending invite past its date. */
export function toInviteRow(
  id: string,
  data: Record<string, unknown>,
  nowMs: number,
): InviteRow | null {
  const expires = data.expiresAt as Timestamp | undefined;
  const expiresAtMs = typeof expires?.toMillis === 'function' ? expires.toMillis() : null;
  const { email, role } = data;
  if (data.status !== 'pending' || expiresAtMs === null || expiresAtMs <= nowMs) return null;
  if (typeof email !== 'string' || (role !== 'orgAdmin' && role !== 'manager')) return null;
  return { id, email, role, siteIds: strings(data.siteIds), expiresAtMs };
}

/** The account's people, live. Only admins may read them: the rules need the query to name the account. */
export function useMembers(orgId: string): Live<MemberRow> {
  const db = useDb();
  const [state, setState] = useState<Live<MemberRow>>({ status: 'loading' });
  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'members'), where('orgId', '==', orgId)),
      (snap) => {
        const rows = snap.docs.flatMap((d) => toMemberRow(d.data()) ?? []);
        setState({ status: 'ready', rows: rows.sort(byEmail) });
      },
      () => {
        setState({ status: 'error' });
      },
    );
  }, [db, orgId]);
  return state;
}

/** The account's invitations still waiting for an answer, live. */
export function usePendingInvites(orgId: string): Live<InviteRow> {
  const db = useDb();
  const [state, setState] = useState<Live<InviteRow>>({ status: 'loading' });
  useEffect(() => {
    return onSnapshot(
      query(
        collection(db, 'invites'),
        where('orgId', '==', orgId),
        where('status', '==', 'pending'),
      ),
      (snap) => {
        const now = Date.now();
        const rows = snap.docs.flatMap((d) => toInviteRow(d.id, d.data(), now) ?? []);
        setState({ status: 'ready', rows: rows.sort(byEmail) });
      },
      () => {
        setState({ status: 'error' });
      },
    );
  }, [db, orgId]);
  return state;
}

/** The names the portal gives the roles, with the box sign-ins People lists apart. */
export const ROLE_NAMES: Record<MemberRole, string> = { ...ROLE_LABELS, operator: 'Box sign-in' };

export function inviteLink(origin: string, id: string): string {
  return `${origin}/invite/${id}`;
}

/** "Porto, Lisboa": the names of the establishments, in the order given; a removed one is skipped. */
export function siteNames(ids: readonly string[], names: ReadonlyMap<string, string>): string {
  return ids.flatMap((id) => names.get(id) ?? []).join(', ');
}
