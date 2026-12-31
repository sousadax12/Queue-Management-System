import {
  type ClaimErrorCode,
  ClaimError,
  type ClaimResult,
  type DeviceDoc,
  type RunClaimTransaction,
  claimPairingCode,
  deviceSchema,
  orgSchema,
  paths,
  siteSchema,
} from '@qms/contract';
import { fromFirestore, toFirestore } from '@qms/contract/admin';
import { FieldValue, type Transaction, Timestamp } from 'firebase-admin/firestore';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

/** How long a freshly paired box flashes its identity overlay. */
export const IDENTIFY_MS = 60_000;

const CLAIM_STATUS: Record<ClaimErrorCode, ConstructorParameters<typeof ApiError>[0]> = {
  invalid_code: 400,
  code_not_found: 404,
  code_expired: 410,
  site_not_found: 409,
  screen_not_found: 409,
  device_not_found: 404,
  device_in_other_org: 409,
  invalid_document: 500,
};

const CLAIM_MESSAGE: Partial<Record<ClaimErrorCode, string>> = {
  invalid_code: 'That is not a pairing code',
  code_not_found: 'No TV is showing that code. Check it, or wait for the TV to show a new one',
  code_expired: 'That code has expired. Use the new code the TV shows',
  device_in_other_org: 'That TV already belongs to another account',
  invalid_document: 'That TV could not be paired',
};

/**
 * Pairs the box behind `code` into the caller's org: the contract's claim transaction on the
 * Admin SDK, with the account's limits checked in the same transaction so two quick pairings
 * cannot both take the last slot.
 */
export async function pairBox(
  deps: Deps,
  input: { code: string; orgId: string; by: string },
): Promise<ClaimResult> {
  const { db, config } = deps;
  const now = deps.now();

  const orgSnap = await db.doc(paths.org(input.orgId)).get();
  if (!orgSnap.exists) throw new ApiError(403, 'no_account', 'There is no account to pair into');
  const org = orgSchema.parse(fromFirestore(orgSnap.data()));
  if (org.status !== 'active') {
    throw new ApiError(403, 'account_not_active', 'This account is waiting for approval');
  }
  if (org.starterSiteId === undefined) {
    throw new ApiError(409, 'no_starter_site', 'This account has no site to pair TVs into');
  }
  const siteId = org.starterSiteId;
  const siteSnap = await db.doc(paths.site(siteId)).get();
  const site = siteSnap.exists ? siteSchema.safeParse(fromFirestore(siteSnap.data())) : null;
  if (!site?.success || site.data.orgId !== input.orgId || site.data.defaultScreenId === null) {
    throw new ApiError(409, 'no_starter_site', 'This account has no site to pair TVs into');
  }
  const screenId = site.data.defaultScreenId;

  const read = async (t: Transaction, path: string): Promise<unknown> => {
    const snap = await t.get(db.doc(path));
    return snap.exists ? fromFirestore(snap.data()) : null;
  };
  const run: RunClaimTransaction = (fn) =>
    db.runTransaction(async (t) => {
      // Reads first: Firestore refuses a read after a write.
      const orgNow = await t.get(db.doc(paths.org(input.orgId)));
      if (orgNow.get('status') !== 'active') {
        throw new ApiError(403, 'account_not_active', 'This account is waiting for approval');
      }
      const maxDevices = orgNow.get('maxDevices') as number | undefined;
      const owned = await t.get(
        db.collection('devices').where('orgId', '==', input.orgId).select(),
      );
      let device: DeviceDoc | undefined;
      return fn({
        getPairingCode: (code) => read(t, paths.pairingCode(code)),
        getSite: (id) => read(t, paths.site(id)),
        getScreen: (sid, id) => read(t, paths.screen(sid, id)),
        getDevice: async (uid) => {
          const raw = await read(t, paths.device(uid));
          const parsed = deviceSchema.safeParse(raw);
          if (parsed.success) device = parsed.data;
          return raw;
        },
        updateDevice: (uid, patch) => {
          const alreadyOurs = owned.docs.some((d) => d.id === uid);
          if (maxDevices !== undefined && !alreadyOurs && owned.size >= maxDevices) {
            throw new ApiError(403, 'device_limit', `This account already has ${maxDevices} TVs`);
          }
          const operator = config.operatorBoxes && device?.info.app === 'operator';
          t.update(db.doc(paths.device(uid)), {
            ...(toFirestore(patch) as Record<string, unknown>),
            identifyUntil: Timestamp.fromMillis(now + IDENTIFY_MS),
            operatorBox: operator ? true : FieldValue.delete(),
          });
        },
        deletePairingCode: (code) => {
          t.delete(db.doc(paths.pairingCode(code)));
        },
      });
    });

  try {
    return await claimPairingCode(run, {
      code: input.code,
      siteId,
      screenId,
      by: input.by,
      now,
    });
  } catch (err) {
    if (err instanceof ClaimError) {
      throw new ApiError(CLAIM_STATUS[err.code], err.code, CLAIM_MESSAGE[err.code] ?? err.message);
    }
    throw err;
  }
}
