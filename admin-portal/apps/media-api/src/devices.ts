import { SERVER_TIMESTAMP, paths, siteSchema } from '@qms/contract';
import { fromFirestore, toFirestore } from '@qms/contract/admin';
import { FieldValue } from 'firebase-admin/firestore';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

/**
 * Sends a box of the caller's org (for a manager, of their sites) back to its pairing screen: the same unassigned state the
 * rules let org admins write. A box of another org looks the same as a box that does not exist.
 * The box's own screen (`scr_<uid>`, written by the portal's Layout button) goes with it.
 */
export async function unpairDevice(
  { db }: Deps,
  input: { uid: string; orgId: string; by: string; sites?: string[] | null },
): Promise<void> {
  const ref = db.doc(paths.device(input.uid));
  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists || snap.get('orgId') !== input.orgId) {
      throw new ApiError(404, 'device_not_found', 'No such TV in your account');
    }
    const siteId: unknown = snap.get('siteId');
    // A manager sends back only the boxes of their own sites.
    if (input.sites && !(typeof siteId === 'string' && input.sites.includes(siteId))) {
      throw new ApiError(403, 'not_site_manager', 'You do not manage the site of that TV');
    }
    if (typeof siteId === 'string' && siteId !== '') {
      t.delete(db.doc(paths.screen(siteId, `scr_${input.uid}`)));
    }
    t.update(ref, {
      orgId: null,
      siteId: null,
      screenId: null,
      name: null,
      identifyUntil: null,
      accountName: FieldValue.delete(),
      operatorBox: FieldValue.delete(),
      ...(toFirestore({ updatedAt: SERVER_TIMESTAMP, updatedBy: input.by }) as object),
    });
  });
}

/**
 * Moves a box of the caller's account to another establishment they manage. Its own layout
 * screen (`scr_<uid>`) belongs to the old establishment and goes; the box then shows the new one's
 * default screen. Its name and pairing stay.
 */
export async function moveDevice(
  { db }: Deps,
  input: { uid: string; siteId: string; orgId: string; by: string; sites?: string[] | null },
): Promise<{ siteId: string; screenId: string }> {
  const ref = db.doc(paths.device(input.uid));
  const managed = (siteId: string) => !input.sites || input.sites.includes(siteId);
  return db.runTransaction(async (t) => {
    const [snap, target] = await Promise.all([t.get(ref), t.get(db.doc(paths.site(input.siteId)))]);
    if (!snap.exists || snap.get('orgId') !== input.orgId) {
      throw new ApiError(404, 'device_not_found', 'No such TV in your account');
    }
    const from: unknown = snap.get('siteId');
    if (typeof from !== 'string' || from === '') {
      throw new ApiError(409, 'device_not_paired', 'That TV is not set up yet');
    }
    if (!managed(from)) {
      throw new ApiError(403, 'not_site_manager', 'You do not manage the establishment of that TV');
    }
    const site = target.exists ? siteSchema.safeParse(fromFirestore(target.data())) : null;
    if (!site?.success || site.data.orgId !== input.orgId) {
      throw new ApiError(404, 'site_not_found', 'That establishment is not in your account');
    }
    if (!managed(input.siteId)) {
      throw new ApiError(403, 'not_site_manager', 'You do not manage that establishment');
    }
    if (from === input.siteId) {
      throw new ApiError(400, 'same_site', 'That TV is already in this establishment');
    }
    const screenId = site.data.defaultScreenId;
    if (screenId === null) {
      throw new ApiError(409, 'no_default_screen', 'That establishment has no screen to show yet');
    }
    t.delete(db.doc(paths.screen(from, `scr_${input.uid}`)));
    t.update(ref, {
      siteId: input.siteId,
      screenId,
      ...(toFirestore({ updatedAt: SERVER_TIMESTAMP, updatedBy: input.by }) as object),
    });
    return { siteId: input.siteId, screenId };
  });
}
