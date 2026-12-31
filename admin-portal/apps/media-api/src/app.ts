import { parsePairingQr } from '@qms/contract';
import { getConnInfo } from '@hono/node-server/conninfo';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createAccount, accountRequestSchema } from './account.js';
import { type Env, orgAdminOf, requireVerifiedUser } from './auth.js';
import type { Deps } from './deps.js';
import { unpairDevice } from './devices.js';
import { ApiError } from './errors.js';
import { pairBox } from './pair.js';
import { RateLimiter } from './rate-limit.js';
import { z } from 'zod';

export const PAIR_TRIES_PER_HOUR = 10;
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

const pairBodySchema = z.strictObject({ code: z.string().max(200) });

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
    const orgId = orgAdminOf(caller);
    const body = pairBodySchema.safeParse(await jsonBody(c.req.raw));
    // A scanned link or a typed code both work; the QR payload is what the TV shows.
    const code = body.success ? parsePairingQr(body.data.code) : null;
    if (code === null) throw new ApiError(400, 'invalid_code', 'That is not a pairing code');
    const r = await pairBox(deps, { code, orgId, by: caller.uid });
    return c.json({
      deviceUid: r.uid,
      orgId: r.orgId,
      siteId: r.siteId,
      screenId: r.screenId,
      name: r.name,
    });
  });

  app.delete('/api/devices/:uid', verified, async (c) => {
    const caller = c.get('caller');
    await unpairDevice(deps, {
      uid: c.req.param('uid'),
      orgId: orgAdminOf(caller),
      by: caller.uid,
    });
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
