import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LogsView from '../LogsView';

const { ctx } = vi.hoisted(() => {
  const ctx = {
    logs: {},
    words: {},
    _listeners: new Set(),
    notify() {
      this._listeners.forEach((fn) => fn());
    },
    reset() {
      this.logs = {};
      this.words = {};
    },
  };
  return { ctx };
});

vi.mock('../../context/AppDataContext', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useAppData: () => {
      const [, forceRender] = React.useReducer((x) => x + 1, 0);
      React.useEffect(() => {
        ctx._listeners.add(forceRender);
        return () => ctx._listeners.delete(forceRender);
      }, []);
      return ctx;
    },
  };
});

const log = (id, dateTime, wasCorrect) => ({ wordID: id, dateTime, wasCorrect });

const RealFileReader = globalThis.FileReader;

const readBlobText = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new RealFileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(blob);
  });

beforeEach(() => {
  ctx.reset();
  window.alert.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('rendering', () => {
  it('shows the empty state when there are no logs', () => {
    render(<LogsView />);
    expect(screen.getByText(/No logs available yet/)).toBeInTheDocument();
  });

  it('renders logs most recent first', () => {
    ctx.words = {
      German: [
        { id: '1', wordA: 'Hallo', wordB: 'Hello' },
        { id: '2', wordA: 'Danke', wordB: 'Thanks' },
      ],
    };
    ctx.logs = {
      German: [
        log('1', '2026-08-03T09:00:00', true),
        log('2', '2026-08-03T10:00:00', false),
      ],
    };
    render(<LogsView />);

    const rows = screen.getAllByText(/→/);
    expect(rows[0]).toHaveTextContent('Danke'); // newest first
    expect(rows[1]).toHaveTextContent('Hallo');
  });

  it('renders the formatted date and correctness status', () => {
    ctx.words = { German: [{ id: '1', wordA: 'Hallo', wordB: 'Hello' }] };
    ctx.logs = { German: [log('1', '2026-08-03T12:34:56', true)] };
    render(<LogsView />);
    expect(screen.getByText('3 August 2026 at 12:34:56')).toBeInTheDocument();
    expect(screen.getByText('true')).toBeInTheDocument();
  });

  it('shows "Unknown Word" for logs whose word was deleted', () => {
    ctx.logs = { German: [log('gone', '2026-08-03T12:00:00', false)] };
    render(<LogsView />);
    expect(screen.getByText('Unknown Word')).toBeInTheDocument();
    expect(screen.getByText('false')).toBeInTheDocument();
  });

  it('shows a segmented control and switches languages', () => {
    ctx.words = {
      German: [{ id: '1', wordA: 'Hallo', wordB: 'Hello' }],
      Slovensky: [{ id: '2', wordA: 'Ahoj', wordB: 'Ahoj' }],
    };
    ctx.logs = {
      German: [log('1', '2026-08-03T12:00:00', true)],
      Slovensky: [log('2', '2026-08-03T12:00:00', false)],
    };
    render(<LogsView />);

    expect(screen.getByText(/Hallo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Slovensky' }));
    expect(screen.getByText(/Ahoj/)).toBeInTheDocument();
    expect(screen.queryByText(/Hallo/)).not.toBeInTheDocument();
  });
});

describe('export', () => {
  let lastCreatedBlob;

  beforeEach(() => {
    ctx.words = { German: [{ id: '1', wordA: 'Hallo', wordB: 'Hello' }] };
    ctx.logs = { German: [log('1', '2026-08-03T12:00:00', true)] };
    URL.createObjectURL = vi.fn((blob) => {
      lastCreatedBlob = blob;
      return 'blob:mock:logexport';
    });
    URL.revokeObjectURL = vi.fn();
  });

  it('exports logs as JSON', async () => {
    render(<LogsView />);
    fireEvent.click(screen.getByRole('button', { name: /Export \(JSON\)/ }));
    const content = JSON.parse(await readBlobText(lastCreatedBlob));
    expect(content).toEqual([{ wordID: '1', dateTime: '2026-08-03T12:00:00', wasCorrect: true }]);
  });

  it('exports logs as CSV with a header row', async () => {
    render(<LogsView />);
    fireEvent.click(screen.getByRole('button', { name: /Export \(CSV\)/ }));
    const content = await readBlobText(lastCreatedBlob);
    expect(content.split('\n')[0]).toBe('wordID,dateTime,wasCorrect');
    expect(content).toContain('1,2026-08-03T12:00:00,true');
  });

  it('disables export buttons when the selected language has no logs', () => {
    ctx.logs = {};
    render(<LogsView />);
    expect(screen.queryByRole('button', { name: /Export \(JSON\)/ })).not.toBeInTheDocument();
  });
});
