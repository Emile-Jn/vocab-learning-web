import { USER_HEADER } from '../../shared/limits';
import type { AppConfig, SyncResponse } from '../../shared/types';
import { SyncHttpError, type SyncTransport } from './sync';

export interface User {
  id: string;
  name: string;
  email: string;
}

export type Provider = 'google' | 'github';

const TIMEOUT_MS = 15_000;
/** Browsers refuse larger requests from a page that is closing. */
const KEEPALIVE_LIMIT = 60_000;

const post = (path: string, body: unknown, init: RequestInit = {}) =>
  fetch(path, {
    method: 'POST',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) },
  });

export const syncTransport =
  (userId: string): SyncTransport =>
  async (request, { leaving }) => {
    const response = await post('/api/sync', request, {
      headers: { [USER_HEADER]: userId },
      keepalive: leaving && JSON.stringify(request).length < KEEPALIVE_LIMIT,
    });
    if (!response.ok) throw new SyncHttpError(response.status);
    return (await response.json()) as SyncResponse;
  };

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

export const fetchConfig = () => getJson('/api/config') as Promise<AppConfig>;

/** The signed-in user, or null. Rejects if the server can't be reached. */
export async function fetchUser(): Promise<User | null> {
  const session = (await getJson('/api/auth/get-session')) as { user: User } | null;
  return session && { id: session.user.id, name: session.user.name, email: session.user.email };
}

/** Leaves the page for the provider's login page. */
export async function startSignIn(provider: Provider): Promise<void> {
  const response = await post('/api/auth/sign-in/social', {
    provider,
    callbackURL: '/',
    errorCallbackURL: '/?signin=failed',
  });
  if (!response.ok) throw new Error(`Sign-in answered ${response.status}`);
  const { url } = (await response.json()) as { url: string };
  window.location.assign(url);
}

export async function devSignIn(): Promise<void> {
  const response = await post('/api/dev-login', {});
  if (!response.ok) throw new Error(`Development sign-in answered ${response.status}`);
}

export async function signOut(): Promise<void> {
  const response = await post('/api/auth/sign-out', {});
  if (!response.ok) throw new Error(`Sign-out answered ${response.status}`);
}

/** Better Auth only allows this within a day of signing in. */
export async function deleteAccount(): Promise<'deleted' | 'sign-in-again'> {
  const response = await post('/api/auth/delete-user', {});
  if (response.ok) return 'deleted';
  const { code } = (await response.json().catch(() => ({}))) as { code?: string };
  if (response.status === 401 || code === 'SESSION_EXPIRED' || code === 'SESSION_NOT_FRESH') return 'sign-in-again';
  throw new Error(`Account deletion answered ${response.status}`);
}
