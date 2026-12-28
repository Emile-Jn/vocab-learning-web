import { betterAuth } from 'better-auth';
import type { AppConfig } from '../shared/types.ts';

const DAY = 60 * 60 * 24;

/** `import.meta.env.DEV` is false in production builds, so this can never be switched on there. */
export function devLoginEnabled(env: Env): boolean {
  return import.meta.env.DEV && env.DEV_LOGIN === 'true';
}

export function appConfig(env: Env): AppConfig {
  return {
    providers: {
      google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    },
    devLogin: devLoginEnabled(env),
  };
}

const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

function createAuth(env: Env, origin: string) {
  if (!env.BETTER_AUTH_SECRET) throw new Error('BETTER_AUTH_SECRET is not set');
  const { providers } = appConfig(env);

  return betterAuth({
    appName: 'VocabLearning',
    baseURL: origin,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    socialProviders: {
      ...(providers.google && {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          prompt: 'select_account' as const,
        },
      }),
      ...(providers.github && {
        github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET },
      }),
    },
    // Password hashing does not fit in the free plan's CPU limit, so this is for local development only.
    emailAndPassword: { enabled: devLoginEnabled(env) },
    session: {
      expiresIn: 30 * DAY,
      updateAge: DAY,
      // Checks the signed cookie instead of the database for five minutes at a time.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    user: { deleteUser: { enabled: true } },
    account: {
      // Only the identity is needed, so provider tokens are never stored.
      updateAccountOnSignIn: false,
      accountLinking: { enabled: true },
    },
    databaseHooks: {
      account: { create: { before: (account) => Promise.resolve({ data: { ...account, ...NO_TOKENS } }) } },
    },
    // Handled by the API_LIMITER binding, which doesn't use up database writes.
    rateLimit: { enabled: false },
    advanced: {
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      // Inspecting the tables in every new copy of the Worker is slow. A test compares them instead.
      database: { validateSchema: false },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

let cached: { key: string; auth: Auth } | null = null;

/**
 * Reused between requests, because creating it costs CPU time. Cloudflare can
 * keep a Worker running when only its secrets change, so they are part of the key.
 */
export function getAuth(env: Env, origin: string): Auth {
  const key = JSON.stringify([
    origin,
    env.BETTER_AUTH_SECRET,
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GITHUB_CLIENT_ID,
    env.GITHUB_CLIENT_SECRET,
  ]);
  if (cached?.key !== key) cached = { key, auth: createAuth(env, origin) };
  return cached.auth;
}

/**
 * Prepares sign-in while the Worker starts. Setting up Better Auth takes 20 to
 * 60 ms of CPU, far over the free plan's 10 ms per request, but startup has its
 * own, much larger allowance. If APP_ORIGIN is missing or wrong, everything still
 * works; the first request is just slower.
 */
export async function warmUpAuth(env: Env): Promise<void> {
  if (!env.APP_ORIGIN || !env.BETTER_AUTH_SECRET) return;
  try {
    // Without a cookie, this loads and runs the code but never reads the database.
    await getAuth(env, env.APP_ORIGIN).handler(new Request(`${env.APP_ORIGIN}/api/auth/get-session`));
  } catch (error) {
    console.warn('Could not prepare sign-in during startup', error);
  }
}
