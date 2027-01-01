import { SERVER_TIMESTAMP, paths } from '@qms/contract';
import { toFirestore } from '@qms/contract/admin';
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
