// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiApps } from '../capture/api';
import { ConnectAi } from './ConnectDialog';

const answer = (connected: boolean): AiApps => ({
  apps: [
    { id: 'claude-code', name: 'Claude Code', installed: true, connected },
    { id: 'codex', name: 'Codex', installed: false, connected: false },
  ],
  config: '{"mcpServers":{}}',
});
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  vi.stubGlobal('fetch', fetchMock);
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockReset(); });

const open = async () => {
  render(<ConnectAi />);
  fireEvent.click(screen.getByRole('button', { name: 'Connect an AI' }));
  await act(async () => {});
};

describe('connecting an AI app', () => {
  it('connects an installed app and then says what to ask it', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(answer(init?.method === 'POST'))));
    await open();
    expect(screen.getByText('Not found on this computer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Codex' })).toBeNull();
    expect(screen.queryByText(/After a game, ask it/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude Code' }));
    await act(async () => {});
    expect(fetchMock).toHaveBeenLastCalledWith('/api/apps/claude-code', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByRole('button', { name: 'Disconnect Claude Code' })).toBeTruthy();
    expect(screen.getByText(/After a game, ask it/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows why an app refused, beside that app', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => init?.method
      ? new Response('{"error":"The settings file is locked."}', { status: 400 }) : new Response(JSON.stringify(answer(false))));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Claude Code' }));
    await act(async () => {});
    expect(screen.getByRole('alert').closest('li')!.textContent).toContain('Claude CodeNot connectedThe settings file is locked.');
    expect((screen.getByRole('button', { name: 'Connect Claude Code' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('says how to connect when nothing answers', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 500 }));
    await open();
    expect(screen.getByRole('alert').textContent).toContain("can't reach Hexline");
  });
});
