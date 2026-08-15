import '@testing-library/jest-dom';
import { vi } from 'vitest';

// jsdom's alert/confirm are not implemented; stub them out
window.alert = vi.fn();
window.confirm = vi.fn(() => true);

// jsdom does not implement HTMLMediaElement.play()
Object.defineProperty(window.HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: () => Promise.resolve(),
});

// matchMedia is used by some UI libs and absent in jsdom
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
}

// Blob URLs are not real in jsdom; capture them so tests can assert blob content
let objectUrlCounter = 0;
const createdObjectUrls = new Map();

if (!URL.createObjectURL) {
  URL.createObjectURL = vi.fn((blob) => {
    objectUrlCounter += 1;
    const url = `blob:mock:${objectUrlCounter}`;
    createdObjectUrls.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url) => createdObjectUrls.delete(url));
}

window.__createdObjectUrls = createdObjectUrls;

// jsdom lacks scrollIntoView
if (!window.HTMLElement.prototype.scrollIntoView) {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
}
