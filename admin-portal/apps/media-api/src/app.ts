import { parsePairingQr } from '@qms/contract';
import { getConnInfo } from '@hono/node-server/conninfo';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createAccount, accountRequestSchema } from './account.js';
import {
  acceptInvite,
  cancelInvite,
  createInvite,
  declineInvite,
  describeInvite,
  inviteRequestSchema,
} from './invites.js';
import { changeMember, memberPatchSchema, removeMember, toResponse } from './members.js';
import { describeMe, switchActive } from './me.js';
import { type Env, activeOf, orgAdminOf, requireVerifiedUser, staffOf } from './auth.js';
import type { Deps } from './deps.js';
import { moveDevice, unpairDevice } from './devices.js';
import { createSite, siteRequestSchema } from './sites.js';
import { ApiError } from './errors.js';
import { pairBox } from './pair.js';
import { RateLimiter } from './rate-limit.js';
import { docIdSchema } from '@qms/contract';
import { z } from 'zod';

export const PAIR_TRIES_PER_HOUR = 10;
export const INVITES_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;

/**
 * The client address: `hops` trusted proxies from the right of X-Forwarded-For, or the socket's
 * own address when there is no proxy (hops 0), so a client cannot pick its own address.
 */
export function clientIp(
  forwardedFor: string | undefined,
  hops: number,
  socketAddress: string | undefined,
): string {
  if (hops === 0) return socketAddress ?? 'unknown';
  const chain = (forwardedFor ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return chain[chain.length - hops] ?? socketAddress ?? 'unknown';
}

function socketAddressOf(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined; // not served by node:http, as in app.request()
  }
}

const pairBodySchema = z.strictObject({
  code: z.string().max(200),
  siteId: docIdSchema.optional(),
});
const moveBodySchema = z.strictObject({ siteId: docIdSchema });
const activeBodySchema = z.strictObject({ orgId: docIdSchema });

async function jsonBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, 'bad_request', 'The request body is not JSON');
  }
}

export function createApp(deps: Deps): Hono<Env> {
  const app = new Hono<Env>();
  const pairByUid = new RateLimiter(PAIR_TRIES_PER_HOUR, HOUR_MS);
  const pairByIp = new RateLimiter(PAIR_TRIES_PER_HOUR, HOUR_MS);
  const inviteByOrg = new RateLimiter(INVITES_PER_HOUR, HOUR_MS);
  const verified = requireVerifiedUser(deps);

  if (deps.config.corsOrigins.length > 0) {
    app.use(
      '/api/*',
      cors({ origin: deps.config.corsOrigins, allowHeaders: ['Authorization', 'Content-Type'] }),
    );
  }
  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 4096,
      onError: () => {
        throw new ApiError(400, 'bad_request', 'The request body is too large');
      },
    }),
  );

  app.get('/healthz', (c) => c.text('ok\n'));

  app.post('/api/account', verified, async (c) => {
    const input = accountRequestSchema.safeParse(await jsonBody(c.req.raw));
    if (!input.success) throw new ApiError(400, 'bad_request', input.error.message);
    const result = await createAccount(deps, c.get('caller'), input.data);
    return c.json(result, result.created ? 201 : 200);
  });

  app.post('/api/pair', verified, async (c) => {
    const caller = c.get('caller');
    const ip = clientIp(
      c.req.header('X-Forwarded-For'),
      deps.config.trustProxyHops,
      socketAddressOf(c),
    );
    const now = deps.now();
    const okUid = pairByUid.take(caller.uid, now);
    const okIp = pairByIp.take(ip, now);
    if (!okUid || !okIp) {
      throw new ApiError(429, 'too_many_tries', 'Too many tries. Wait an hour and try again');
    }
    const staff = staffOf(caller);
    const body = pairBodySchema.safeParse(await jsonBody(c.req.raw));
    // A scanned link or a typed code both work; the QR payload is what the TV shows.
    const code = body.success ? parsePairingQr(body.data.code) : null;
    if (code === null) throw new ApiError(400, 'invalid_code', 'That is not a pairing code');
    // A manager pairs into a site of theirs: the one named, or their only one.
    let siteId = body.success ? body.data.siteId : undefined;
    if (staff.role === 'manager') {
      siteId ??= staff.sites.length === 1 ? staff.sites[0] : undefined;
      if (siteId === undefined) {
        throw new ApiError(400, 'site_required', 'Choose the establishment to pair the TV into');
      }
      if (!staff.sites.includes(siteId)) {
        throw new ApiError(403, 'not_site_manager', 'You do not manage that site');
      }
    }
    const r = await pairBox(deps, { code, orgId: staff.orgId, by: caller.uid, siteId });
    return c.json({
      deviceUid: r.uid,
      orgId: r.orgId,
      siteId: r.siteId,
      screenId: r.screenId,
      name: r.name,
    });
  });

  app.post('/api/devices/:uid/move', verified, async (c) => {
    const caller = c.get('caller');
    const staff = staffOf(caller);
    const body = moveBodySchema.safeParse(await jsonBody(c.req.raw));
    if (!body.success) throw new ApiError(400, 'bad_request', body.error.message);
    const moved = await moveDevice(deps, {
      uid: c.req.param('uid'),
      siteId: body.data.siteId,
      orgId: staff.orgId,
      by: caller.uid,
      sites: staff.role === 'manager' ? staff.sites : null,
    });
    return c.json(moved);
  });

  app.post('/api/sites', verified, async (c) => {
    const caller = c.get('caller');
    const orgId = orgAdminOf(caller);
    const input = siteRequestSchema.safeParse(await jsonBody(c.req.raw));
    if (!input.success) throw new ApiError(400, 'bad_request', input.error.message);
    const created = await createSite(deps, staffOf(caller), caller.uid, input.data);
    return c.json({ orgId, ...created }, 201);
  });

  app.delete('/api/devices/:uid', verified, async (c) => {
    const caller = c.get('caller');
    const staff = staffOf(caller);
    await unpairDevice(deps, {
      uid: c.req.param('uid'),
      orgId: staff.orgId,
      by: caller.uid,
      sites: staff.role === 'manager' ? staff.sites : null,
    });
    return c.body(null, 204);
  });

  app.get('/api/me', verified, async (c) => c.json(await describeMe(deps, c.get('caller'))));

  app.post('/api/me/active', verified, async (c) => {
    const body = activeBodySchema.safeParse(await jsonBody(c.req.raw));
    if (!body.success) throw new ApiError(400, 'bad_request', body.error.message);
    return c.json(await switchActive(deps, c.get('caller'), body.data.orgId));
  });

  app.post('/api/invites', verified, async (c) => {
    const caller = c.get('caller');
    const orgId = orgAdminOf(caller);
    if (!inviteByOrg.take(orgId, deps.now())) {
      throw new ApiError(429, 'too_many_invites', 'Too many invitations. Try again in an hour');
    }
    const input = inviteRequestSchema.safeParse(await jsonBody(c.req.raw));
    if (!input.success) throw new ApiError(400, 'bad_request', input.error.message);
    const r = await createInvite(deps, caller, staffOf(caller), input.data);
    return c.json(
      { ...r.invite, renewed: r.renewed, link: `/invite/${r.invite.id}` },
      r.renewed ? 200 : 201,
    );
  });

  // No sign-in: the page shows who invites you to what before you pick an account. The link is the credential.
  app.get('/api/invites/:id', async (c) => c.json(await describeInvite(deps, c.req.param('id'))));

  app.post('/api/invites/:id/accept', verified, async (c) => {
    const active = await acceptInvite(deps, c.get('caller'), c.req.param('id'));
    return c.json(active);
  });

  app.post('/api/invites/:id/decline', verified, async (c) => {
    await declineInvite(deps, c.get('caller'), c.req.param('id'));
    return c.body(null, 204);
  });

  app.delete('/api/invites/:id', verified, async (c) => {
    const caller = c.get('caller');
    orgAdminOf(caller);
    await cancelInvite(deps, staffOf(caller), c.req.param('id'));
    return c.body(null, 204);
  });

  app.patch('/api/members/:uid', verified, async (c) => {
    const caller = c.get('caller');
    orgAdminOf(caller);
    const patch = memberPatchSchema.safeParse(await jsonBody(c.req.raw));
    if (!patch.success) throw new ApiError(400, 'bad_request', patch.error.message);
    const member = await changeMember(deps, staffOf(caller), c.req.param('uid'), patch.data);
    return c.json(toResponse(member));
  });

  // An admin removes anyone; anyone may remove themselves, from the account they are working in.
  app.delete('/api/members/:uid', verified, async (c) => {
    const caller = c.get('caller');
    const uid = c.req.param('uid');
    const active = activeOf(caller);
    if (active === null) throw new ApiError(403, 'no_account', 'You are not working in an account');
    if (uid !== caller.uid) orgAdminOf(caller);
    await removeMember(deps, active.orgId, uid);
    return c.body(null, 204);
  });

  app.notFound((c) => c.json({ error: 'not_found', message: 'No such endpoint' }, 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: err.code, message: err.message }, err.status);
    }
    console.error(err);
    return c.json({ error: 'internal', message: 'Something went wrong' }, 500);
  });
  return app;
}
