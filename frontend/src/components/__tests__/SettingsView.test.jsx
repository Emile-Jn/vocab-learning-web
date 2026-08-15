import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SettingsView from '../SettingsView';

const { ctx } = vi.hoisted(() => {
  const ctx = {
    soundOn: true,
    wordSpacing: 3,
    listSize: 20,
    hintTime: 4,
    interfaceLanguage: 'English',
    isFallbackMode: true,
    setSoundOn: null,
    setWordSpacing: null,
    setListSize: null,
    setHintTime: null,
    setInterfaceLanguage: null,
    _listeners: new Set(),
    notify() {
      this._listeners.forEach((fn) => fn());
    },
    reset() {
      this.soundOn = true;
      this.wordSpacing = 3;
      this.listSize = 20;
      this.hintTime = 4;
      this.interfaceLanguage = 'English';
      this.isFallbackMode = true;
    },
  };
  ctx.setSoundOn = vi.fn((v) => { ctx.soundOn = v; });
  ctx.setWordSpacing = vi.fn((v) => { ctx.wordSpacing = v; });
  ctx.setListSize = vi.fn((v) => { ctx.listSize = v; });
  ctx.setHintTime = vi.fn((v) => { ctx.hintTime = v; });
  ctx.setInterfaceLanguage = vi.fn((v) => { ctx.interfaceLanguage = v; });
  return { ctx };
});

vi.mock('../../context/AppDataContext', () => ({
  useAppData: () => ctx,
}));

const renderSettings = () => render(<SettingsView />);

const soundToggle = () =>
  screen.getByText('Sound Effects').closest('.settings-row').querySelector('button');

const stepperButtons = (label) => {
  const row = screen.getByText(label).closest('.settings-row');
  const buttons = row.querySelectorAll('button');
  return { minus: buttons[0], plus: buttons[1], value: row.querySelector('.stepper-value') };
};

beforeEach(() => {
  ctx.reset();
  ctx.setSoundOn.mockClear();
  ctx.setWordSpacing.mockClear();
  ctx.setListSize.mockClear();
  ctx.setHintTime.mockClear();
  ctx.setInterfaceLanguage.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('sound toggle', () => {
  it('shows the current state and toggles it on click', () => {
    renderSettings();
    fireEvent.click(soundToggle());
    expect(ctx.setSoundOn).toHaveBeenCalledWith(false);
  });

  it('reflects the soundOn state in the toggle class', () => {
    ctx.soundOn = false;
    renderSettings();
    expect(soundToggle()).not.toHaveClass('active');
  });
});

describe('wordSpacing stepper', () => {
  it('increments within the 1-5 range', () => {
    renderSettings();
    const { plus } = stepperButtons('Incorrect answer spacing');
    fireEvent.click(plus);
    expect(ctx.setWordSpacing).toHaveBeenCalledWith(4);
  });

  it('does not decrement below 1', () => {
    ctx.wordSpacing = 1;
    renderSettings();
    const { minus } = stepperButtons('Incorrect answer spacing');
    expect(minus).toBeDisabled();
    fireEvent.click(minus);
    expect(ctx.setWordSpacing).not.toHaveBeenCalled();
  });

  it('does not increment above 5', () => {
    ctx.wordSpacing = 5;
    renderSettings();
    const { plus } = stepperButtons('Incorrect answer spacing');
    expect(plus).toBeDisabled();
    fireEvent.click(plus);
    expect(ctx.setWordSpacing).not.toHaveBeenCalled();
  });
});

describe('listSize stepper', () => {
  it('increments in steps of 5', () => {
    renderSettings();
    const { plus } = stepperButtons('List size');
    fireEvent.click(plus);
    expect(ctx.setListSize).toHaveBeenCalledWith(25);
  });

  it('does not decrement below 10', () => {
    ctx.listSize = 10;
    renderSettings();
    const { minus } = stepperButtons('List size');
    expect(minus).toBeDisabled();
  });

  it('does not increment above 50', () => {
    ctx.listSize = 50;
    renderSettings();
    const { plus } = stepperButtons('List size');
    expect(plus).toBeDisabled();
  });
});

describe('hintTime stepper', () => {
  it('increments within the 1-10 range', () => {
    renderSettings();
    const { plus, value } = stepperButtons('Hint display time');
    expect(value).toHaveTextContent('4s');
    fireEvent.click(plus);
    expect(ctx.setHintTime).toHaveBeenCalledWith(5);
  });

  it('does not decrement below 1', () => {
    ctx.hintTime = 1;
    renderSettings();
    const { minus } = stepperButtons('Hint display time');
    expect(minus).toBeDisabled();
  });
});

describe('interface language', () => {
  it('renders only English as an option', () => {
    renderSettings();
    const select = screen.getByRole('combobox');
    const options = [...select.querySelectorAll('option')].map((o) => o.value);
    expect(options).toEqual(['English']);
    expect(select).toHaveValue('English');
  });
});

describe('connection status', () => {
  it('shows the fallback banner when in fallback mode', () => {
    ctx.isFallbackMode = true;
    renderSettings();
    expect(screen.getByText(/Local Offline Fallback Mode/)).toBeInTheDocument();
  });

  it('shows the connected banner when connected to the backend', () => {
    ctx.isFallbackMode = false;
    renderSettings();
    expect(screen.getByText(/Connected to Cloudflare Worker KV API/)).toBeInTheDocument();
  });
});
