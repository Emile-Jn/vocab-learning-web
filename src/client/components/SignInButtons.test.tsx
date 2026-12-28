import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SignInButtons } from './SignInButtons';

const request = vi.fn<typeof fetch>();
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', request);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('offers sign-in by itself once the server can be reached again', async () => {
  render(<SignInButtons />);
  await pass(60_000);
  expect(screen.getByText(/can’t be reached/)).toBeInTheDocument();

  request.mockImplementation(() =>
    Promise.resolve(Response.json({ providers: { google: true, github: false }, devLogin: false })),
  );
  await pass(5_000);
  expect(screen.getByRole('button', { name: /Google/ })).toBeInTheDocument();
  request.mockClear();
  await pass(60_000);
  expect(request).not.toHaveBeenCalled();
});

it('stops asking when it is closed', async () => {
  const { unmount } = render(<SignInButtons />);
  await pass(0);
  unmount();
  request.mockClear();
  await pass(60_000);
  expect(request).not.toHaveBeenCalled();
});
