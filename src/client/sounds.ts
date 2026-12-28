export type SoundName = 'applepay' | 'wrong';

/** How long the audio output stays open after the last sound, so quick answers play without delay. */
const IDLE_MS = 10_000;

let context: AudioContext | undefined;
const buffers = new Map<SoundName, Promise<AudioBuffer>>();
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function load(audio: AudioContext, name: SoundName): Promise<AudioBuffer> {
  let buffer = buffers.get(name);
  if (!buffer) {
    buffer = fetch(`/sounds/${name}.mp3`).then(async (response) => {
      if (!response.ok) throw new Error(`Sound ${name} could not be loaded: ${response.status}`);
      return audio.decodeAudioData(await response.arrayBuffer());
    });
    // Tries again next time, for example when the device was offline.
    buffer.catch(() => buffers.delete(name));
    buffers.set(name, buffer);
  }
  return buffer;
}

/** Loads the sounds ahead, so the first one plays at once. */
export function loadSounds(): void {
  context ??= new AudioContext();
  for (const name of ['applepay', 'wrong'] as const) load(context, name).catch(() => undefined);
}

/**
 * Plays a sound from the start, also while an earlier one still sounds.
 *
 * This uses Web Audio because Safari often ends an `<audio>` element at once, in silence, when it is played again.
 * Call it directly from a key press or click: browsers only allow sound then.
 */
export async function playSound(name: SoundName): Promise<void> {
  try {
    const audio = (context ??= new AudioContext());
    clearTimeout(idleTimer);
    const [buffer] = await Promise.all([load(audio, name), audio.resume()]);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
    // Lets go of the audio output when no sound is needed.
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => void audio.suspend(), IDLE_MS);
  } catch (error) {
    console.warn('A sound could not be played', error);
  }
}
