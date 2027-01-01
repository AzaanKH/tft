// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSnapshot } from './api';
import { CaptureView } from './CaptureView';

const onOpenFilm = vi.fn();

/** A stand-in for the service's event stream: tests push snapshots or fail the connection. */
class FakeSource {
  static last?: FakeSource;
  onmessage?: (event: { data: string }) => void;
  onerror?: () => void;
  constructor() { FakeSource.last = this; }
  close() {}
  push(snapshot: CaptureSnapshot) { act(() => this.onmessage?.({ data: JSON.stringify(snapshot) })); }
}

const snapshot = (over: Partial<CaptureSnapshot['state']> = {}, recordings: CaptureSnapshot['recordings'] = []): CaptureSnapshot => ({
  state: {
    phase: 'watching', gameRunning: false,
    settings: { autoRecord: true, monitor: 0, encoder: 'h264_nvenc', linked: false, patches: [] },
    checks: { ffmpeg: '7.0', encoder: 'h264_nvenc', riotKey: true },
    ...over,
  },
  recordings,
});

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('EventSource', FakeSource);
  // Explorer data is optional here; the service calls answer with JSON.
  fetchMock.mockImplementation(async (url: string) => (url.startsWith('/api') ? new Response('{}') : new Response('', { status: 404 })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockReset(); });

describe('Capture tab', () => {
  it('points a browser to the app when no recorder is running', () => {
    render(<CaptureView onOpenFilm={onOpenFilm} />);
    act(() => FakeSource.last!.onerror!());
    expect(screen.getByText('Recording needs the Hexline app')).toBeTruthy();
    expect(screen.getByText('npm run app')).toBeTruthy();
  });

  it('promises no recordings while the setup is broken', () => {
    render(<CaptureView onOpenFilm={onOpenFilm} />);
    FakeSource.last!.push(snapshot({ checks: { riotKey: true } }));
    expect(screen.getByText('No recordings yet. Your games show up here once the setup above works.')).toBeTruthy();
    FakeSource.last!.push(snapshot());
    expect(screen.getByText(/it records by itself/)).toBeTruthy();
  });

  it('says that the rest of a game is left alone after a stop by hand', () => {
    render(<CaptureView onOpenFilm={onOpenFilm} />);
    FakeSource.last!.push(snapshot({ gameRunning: true, skipping: true }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Not recording this game');
    FakeSource.last!.push(snapshot({ gameRunning: true }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('In a game');
  });

  it('shows a live recording and stops it', async () => {
    render(<CaptureView onOpenFilm={onOpenFilm} />);
    FakeSource.last!.push(snapshot({
      phase: 'recording', gameRunning: true,
      current: { id: 'x', file: 'x.mkv', startedAt: Date.now() - 65_000, encoder: 'h264_nvenc', monitor: 0, trigger: 'auto', status: 'recording' },
    }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Recording1:0\d$/);
    expect(screen.getByText('It stops by itself when the game ends.')).toBeTruthy();
    expect(screen.getByText('This recording shows up here once it is saved.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Stop recording/ }));
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledWith('/api/capture/stop', expect.objectContaining({ method: 'POST' }));
  });

  it('lists recordings with their link state, and asks before deleting', async () => {
    render(<CaptureView onOpenFilm={onOpenFilm} />);
    FakeSource.last!.push(snapshot({}, [
      { id: 'a', file: 'a.mp4', startedAt: 0, endedAt: 2_100_000, encoder: 'h264_nvenc', monitor: 0, trigger: 'auto', status: 'linked', bytes: 1.8e9,
        match: { matchId: 'NA1_9', queueId: 1100, ranked: true, start: 0, end: 0, placement: 2, level: 9, lastRound: 38, units: [], traits: [] } },
      { id: 'b', file: 'b.mp4', startedAt: 0, endedAt: 6_000, encoder: 'h264_nvenc', monitor: 0, trigger: 'manual', status: 'unmatched', note: 'Riot has no TFT match of yours.' },
    ]));
    expect(screen.getByText('2nd')).toBeTruthy();
    expect(screen.getByText(/35 min/).textContent).toBe('35 min, 1.8 GB');
    expect(screen.getByText('Riot has no TFT match of yours.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Link now/ })).toHaveLength(1);
    const copy = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText: copy } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy board for coach' })));
    expect(copy.mock.calls[0][0]).toContain('Finished 2nd at level 9');
    expect(copy.mock.calls[0][0]).not.toMatch(/NA1_9|a\.mp4/);

    const [del] = screen.getAllByRole('button', { name: 'Delete recording' });
    fireEvent.click(del);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/recordings/a', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledWith('/api/recordings/a', expect.objectContaining({ method: 'DELETE' }));
  });
});
