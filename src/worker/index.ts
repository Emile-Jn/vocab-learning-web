import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import * as v from 'valibot';
import { USER_HEADER } from '../shared/limits.ts';
import { appConfig, devLoginEnabled, getAuth, warmUpAuth } from './auth.ts';
import { syncRequestSchema } from './schema.ts';
import { syncUser } from './sync.ts';

const MAX_BODY_BYTES = 1_900_000; // D1 accepts at most 2 MB in one parameter.
const DEV_USER = { name: 'Dev User', email: 'dev@example.test', password: 'local-development-only' };

const app = new Hono<{ Bindings: Env }>().basePath('/api');

const originOf = (url: string) => new URL(url).origin;

app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});

// Browsers send Origin with every POST, so this blocks requests made by other sites.
app.use(async (c, next) => {
  const origin = c.req.header('Origin');
  if (c.req.method !== 'GET' && origin && origin !== originOf(c.req.url)) {
    return c.json({ error: 'forbidden_origin' }, 403);
  }
  return next();
});

app.get('/config', (c) => c.json(appConfig(c.env)));

app.on(['GET', 'POST'], '/auth/*', async (c) => {
  const { success } = await c.env.API_LIMITER.limit({ key: `auth:${c.req.header('CF-Connecting-IP') ?? 'local'}` });
  if (!success) return c.json({ error: 'rate_limited' }, 429);
  return getAuth(c.env, originOf(c.req.url)).handler(c.req.raw);
});

if (import.meta.env.DEV) {
  app.post('/dev-login', async (c) => {
    if (!devLoginEnabled(c.env)) return c.json({ error: 'not_found' }, 404);
    const { api } = getAuth(c.env, originOf(c.req.url));
    const { email, password } = DEV_USER;
    const signIn = await api.signInEmail({ body: { email, password }, asResponse: true });
    return signIn.ok ? signIn : api.signUpEmail({ body: DEV_USER, asResponse: true });
  });
}

app.post(
  '/sync',
  bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'too_large' }, 413) }),
  async (c) => {
    const { headers, response: session } = await getAuth(c.env, originOf(c.req.url)).api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    // Pass on the refreshed session cookie, which saves a database read on the next request.
    for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true });
    // The client names the account its local data belongs to, so that data can never
    // end up in another account that happens to be signed in to the same browser.
    if (!session || c.req.header(USER_HEADER) !== session.user.id) return c.json({ error: 'signed_out' }, 401);

    const { success } = await c.env.API_LIMITER.limit({ key: `sync:${session.user.id}` });
    if (!success) return c.json({ error: 'rate_limited' }, 429);

    const body: unknown = await c.req.json().catch(() => null);
    const parsed = v.safeParse(syncRequestSchema, body, { abortEarly: true });
    if (!parsed.success) {
      const issue = parsed.issues[0];
      return c.json({ error: 'invalid_request', path: v.getDotPath(issue), message: issue.message }, 400);
    }
    return c.json(await syncUser(c.env.DB, session.user.id, parsed.output));
  },
);

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.onError((error, c) => {
  console.error('Request failed', c.req.method, c.req.path, error);
  return c.json({ error: 'server_error' }, 500);
});

await warmUpAuth(env);

export default app;
