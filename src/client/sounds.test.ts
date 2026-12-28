import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const start = vi.fn();
const resume = vi.fn(() => Promise.resolve());
const suspend = vi.fn(() => Promise.resolve());
const fetchSound = vi.fn(() => Promise.resolve(new Response('mp3')));

class FakeAudioContext {
  destination = {};
  resume = resume;
  suspend = suspend;
  decodeAudioData = () => Promise.resolve({});
  createBufferSource = () => ({ buffer: null, connect: () => undefined, start });
}

let sounds: typeof import('./sounds');

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', fetchSound);
  vi.resetModules();
  sounds = await import('./sounds');
});
afterEach(() => vi.useRealTimers());

it('starts a new sound for every answer and downloads each file once', async () => {
  sounds.loadSounds();
  for (let i = 0; i < 3; i++) await sounds.playSound('applepay');
  expect(start).toHaveBeenCalledTimes(3);
  expect(resume).toHaveBeenCalledTimes(3);
  expect(fetchSound).toHaveBeenCalledTimes(2);
});

it('lets go of the audio output only once no sound was played for a while', async () => {
  await sounds.playSound('applepay');
  vi.advanceTimersByTime(9_000);
  await sounds.playSound('wrong');
  vi.advanceTimersByTime(9_000);
  expect(suspend).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1_000);
  expect(suspend).toHaveBeenCalledOnce();
});

it('downloads a sound again after a failure', async () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  fetchSound.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await sounds.playSound('wrong');
  expect(start).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledOnce();
  await sounds.playSound('wrong');
  expect(start).toHaveBeenCalledOnce();
});
