import { env } from 'cloudflare:workers';
import { getMigrations } from 'better-auth/db/migration';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { USER_HEADER } from '../src/shared/limits.ts';
import type { SyncResponse } from '../src/shared/types.ts';
import { getAuth, warmUpAuth } from '../src/worker/auth.ts';
import { call, changes, cookiesFrom, language, ORIGIN, postJson, word } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Request headers for a signed-in user, as the client sends them. */
async function headersFor(cookie: string) {
  const session = await call('/api/auth/get-session', { headers: { Cookie: cookie } });
  const { user } = await session.json<{ user: { id: string } }>();
  return { Cookie: cookie, [USER_HEADER]: user.id };
}

const GITHUB_USER = { id: 4242, login: 'octo', name: 'Octo Cat', avatar_url: 'https://example.test/a.png' };

/** Stands in for GitHub's servers. */
function stubGitHub(email = 'octo@example.test') {
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : input.toString();
    const reply = (body: unknown) => Promise.resolve(Response.json(body));
    if (url.includes('/login/oauth/access_token')) {
      return reply({ access_token: 'secret-provider-token', token_type: 'bearer', scope: 'read:user,user:email' });
    }
    if (url.endsWith('/user/emails')) return reply([{ email, primary: true, verified: true, visibility: 'private' }]);
    if (url.endsWith('/user')) return reply({ ...GITHUB_USER, email });
    return Promise.reject(new Error(`Unexpected request to ${url}`));
  });
}

async function signInWithGitHub(email?: string) {
  const start = await postJson('/api/auth/sign-in/social', { provider: 'github', callbackURL: '/' });
  const { url } = await start.json<{ url: string }>();
  const authorise = new URL(url);
  stubGitHub(email);
  const callback = await call(`/api/auth/callback/github?code=abc&state=${authorise.searchParams.get('state')}`, {
    headers: { Cookie: cookiesFrom(start) },
  });
  return { authorise, callback, cookie: cookiesFrom(callback) };
}

describe('sign-in', () => {
  it('is prepared during startup, without using the database', async () => {
    const warn = vi.spyOn(console, 'warn');
    const DB = new Proxy(env.DB, {
      get: (target, key) => {
        if (key === 'prepare' || key === 'batch') throw new Error('The database is not available during startup');
        return Reflect.get(target, key) as unknown;
      },
    });
    const starting = { ...env, DB };
    await warmUpAuth(starting);
    expect(warn).not.toHaveBeenCalled();
    const prepared = getAuth(starting, env.APP_ORIGIN);
    expect(getAuth(env, env.APP_ORIGIN)).toBe(prepared);
    expect(getAuth(env, ORIGIN)).not.toBe(prepared);
  });

  it('uses new secrets at once, even if the Worker keeps running', () => {
    const providers = (vars: Partial<Env>) =>
      Object.keys(getAuth({ ...env, ...vars }, ORIGIN).options.socialProviders);
    expect(providers({ GITHUB_CLIENT_ID: '' })).toEqual([]);
    expect(providers({})).toEqual(['github']);
    expect(getAuth(env, ORIGIN)).toBe(getAuth({ ...env }, ORIGIN));
  });

  it('reports only the providers that have credentials', async () => {
    const response = await call('/api/config');
    expect(await response.json()).toEqual({ providers: { google: false, github: true }, devLogin: true });
  });

  it('completes a GitHub login and gives access to sync', async () => {
    const { authorise, callback, cookie } = await signInWithGitHub();
    expect(authorise.origin).toBe('https://github.com');
    expect(authorise.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/github`);
    expect(callback.status).toBe(302);
    expect(callback.headers.get('Location')).toBe('/');

    const session = await call('/api/auth/get-session', { headers: { Cookie: cookie } });
    expect((await session.json<{ user: { email: string } }>()).user.email).toBe('octo@example.test');

    const sync = await postJson('/api/sync', { cursor: 0, changes: changes() }, await headersFor(cookie));
    expect(sync.status).toBe(200);
  });

  it('never stores the provider token, on first or later logins', async () => {
    await signInWithGitHub('tokens@example.test');
    await signInWithGitHub('tokens@example.test');
    const { results } = await env.DB.prepare('SELECT * FROM account').all();
    expect(results.length).toBeGreaterThan(0);
    expect(JSON.stringify(results)).not.toContain('secret-provider-token');
  });

  it('rejects a callback whose state was not issued to this browser', async () => {
    stubGitHub('attacker@example.test');
    const callback = await call('/api/auth/callback/github?code=abc&state=forged');
    expect(cookiesFrom(callback)).not.toContain('session_token');
  });

  it('has a database schema that matches the login library', async () => {
    const { toBeCreated, toBeAdded } = await getMigrations(getAuth(env, ORIGIN).options);
    expect(toBeCreated).toEqual([]);
    expect(toBeAdded).toEqual([]);
  });

  it('deletes the account and its data', async () => {
    const cookie = cookiesFrom(await postJson('/api/dev-login', {}));
    await postJson('/api/sync', { cursor: 0, changes: changes({ words: [word()] }) }, await headersFor(cookie));
    const response = await postJson('/api/auth/delete-user', {}, { Cookie: cookie });
    expect(response.status).toBe(200);
    expect(await env.DB.prepare(`SELECT count(*) AS n FROM "user" WHERE email = 'dev@example.test'`).first('n')).toBe(0);
  });
});

describe('POST /api/sync', () => {
  const signIn = async () => headersFor(cookiesFrom(await postJson('/api/dev-login', {})));

  it('refuses requests without a session', async () => {
    const response = await postJson('/api/sync', { cursor: 0, changes: changes() });
    expect(response.status).toBe(401);
  });

  it('refuses a forged session cookie', async () => {
    const cookie = 'better-auth.session_token=forged.signature';
    expect((await postJson('/api/sync', { cursor: 0, changes: changes() }, { Cookie: cookie })).status).toBe(401);
  });

  it("refuses another account's local data", async () => {
    const headers = { ...(await signIn()), [USER_HEADER]: 'someone-else' };
    expect((await postJson('/api/sync', { cursor: 0, changes: changes() }, headers)).status).toBe(401);
  });

  it('refuses requests from other sites', async () => {
    const headers = { ...(await signIn()), Origin: 'https://evil.example' };
    expect((await postJson('/api/sync', { cursor: 0, changes: changes() }, headers)).status).toBe(403);
  });

  it('stores and returns changes for the signed-in user', async () => {
    const headers = await signIn();
    const upload = changes({ languages: [language({ id: 'français', name: 'Français' })], words: [word()] });
    const response = await postJson('/api/sync', { cursor: 0, changes: upload }, headers);
    const body = await response.json<SyncResponse>();
    expect(body.changes.languages[0]?.name).toBe('Français');
    expect(body.changes.words).toHaveLength(1);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each([
    ['a missing body', null],
    ['a negative cursor', { cursor: -1, changes: changes() }],
    ['an empty word', { cursor: 0, changes: changes({ words: [word({ wordA: '  ' })] }) }],
    ['an overlong word', { cursor: 0, changes: changes({ words: [word({ wordA: 'a'.repeat(501) })] }) }],
    ['a language ID that does not match', { cursor: 0, changes: changes({ languages: [language({ id: 'x' })] }) }],
    ['too many items', { cursor: 0, changes: changes({ words: Array.from({ length: 501 }, () => word()) }) }],
  ])('rejects %s', async (_name, body) => {
    const response = await postJson('/api/sync', body, await signIn());
    expect(response.status).toBe(400);
  });

  it('rejects an oversized upload', async () => {
    const response = await postJson('/api/sync', { padding: 'a'.repeat(2_000_000) }, await signIn());
    expect(response.status).toBe(413);
  });
});

it('answers unknown API paths with JSON', async () => {
  const response = await call('/api/nope');
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'not_found' });
});
