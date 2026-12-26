// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Chat, ChatApp, Lesson } from '../capture/api';
import { blocksOf } from './ChatText';
import { ReviewChat } from './ReviewChat';
import { useUncovered } from './useChat';

const rounds = [{ stage: '4-3', start: 1180, end: 1260 }, { stage: '4-5', start: 1290, end: 1340 }];

describe('answers', () => {
  it('splits paragraphs, lists and lessons', () => {
    expect(blocksOf('One\nstill one\n\n- a\n\n- **b**\n1. c\n\n**Lesson:** Scout first.\n## End')).toEqual([
      { kind: 'p', lines: ['One', 'still one'] }, { kind: 'ul', lines: ['a', '**b**'] }, { kind: 'ol', lines: ['c'] },
      { kind: 'lesson', text: 'Scout first.' }, { kind: 'p', lines: ['**End**'] },
    ]);
  });
});

describe('Review chat', () => {
  let chat: Chat;
  let apps: ChatApp[];
  let lessons: Lesson[];
  let sent: [method: string, url: string, body: unknown][];
  const seek = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    [chat, apps, lessons, sent] = [{ messages: [] }, [{ id: 'claude-code' }, { id: 'codex', problem: 'Not signed in. Run “codex login” in a terminal.' }], [], []];
    seek.mockClear();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      if (init?.method) sent.push([init.method, url, body]);
      if (url === '/api/chat/apps') return new Response(JSON.stringify(apps));
      if (url.startsWith('/api/lessons')) {
        if (init?.method === 'POST') lessons = [{ id: '1', ...body }];
        return new Response(JSON.stringify(lessons));
      }
      if (init?.method === 'POST' && body.text) chat = { messages: [...chat.messages, { from: 'player', text: body.text, second: body.second }], answering: { app: 'claude-code', text: '', doing: 'Looking at the video', looked: [1217] } };
      return new Response(JSON.stringify(chat));
    }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  function Page({ hiddenFrom }: { hiddenFrom?: number }) {
    const [draft, setDraft] = useState('');
    const [uncovered, uncover] = useUncovered(hiddenFrom);
    return <ReviewChat recording="a" rounds={rounds} round={rounds[0]} time={1217.4} onSeek={seek} draft={draft} onDraft={setDraft} onSending={(text) => () => setDraft((d) => (d === text ? '' : d))} opening="Let's go over round 4-3. " hiddenFrom={hiddenFrom} uncovered={uncovered} onUncover={uncover} />;
  }
  const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('covers talk from before the game was hidden, leaves out later moments, and asks for no spoilers', async () => {
    lessons = [{ id: '1', text: 'You died in 5-3.', recording: 'a' }, { id: '2', text: 'Scout first.', recording: 'b' }];
    chat = { messages: [
      { from: 'player', text: 'How did it end?', second: 1300 }, { from: 'claude-code', text: 'You went out in 5-3.' },
      { from: 'player', text: 'What about here?', second: 1200, hiddenFrom: 1181 }, { from: 'claude-code', text: 'Think first. See 19:41 and 21:30.', looked: [1181, 1290] },
    ] };
    const { container } = render(<Page hiddenFrom={1181} />);
    await settle();
    expect(container.textContent).not.toMatch(/5-3|How did it end/);
    expect(screen.getByText('What about here?')).toBeTruthy();
    expect(screen.getByText('Looked at 1 moment of the video')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go to 21:30' })).toBeNull();
    expect(screen.getByText('Your lessons (1)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Roll?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await settle();
    expect(sent.at(-1)).toEqual(['POST', '/api/recordings/a/chat', { app: 'claude-code', text: 'Roll?', second: 1217, hiddenFrom: 1181 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Show it anyway' }));
    expect(screen.getByText('You went out in 5-3.')).toBeTruthy();
  });

  it('says when answers may cost money, and only then', async () => {
    const { unmount } = render(<Page />);
    await settle();
    expect(screen.getByText(/counts toward that plan's limits/)).toBeTruthy();
    expect(screen.queryByText(/may cost money/)).toBeNull();
    unmount();
    apps = [{ id: 'claude-code', billed: true }];
    render(<Page />);
    await settle();
    expect(screen.getByText(/run on a Claude plan here, so answers may cost money/)).toBeTruthy();
    expect(screen.queryByText(/that plan's limits/)).toBeNull();
  });

  it('holds the next message back until the last answer is saved', async () => {
    chat = { messages: [{ from: 'player', text: 'Hi' }, { from: 'claude-code', text: 'Hello' }], problem: 'This answer is not saved yet.', unsaved: true };
    render(<Page />);
    await settle();
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement, button = screen.getByRole('button', { name: 'Send' });
    fireEvent.change(box, { target: { value: 'More' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect([button.matches(':disabled'), sent, box.value]).toEqual([true, [], 'More']);
    chat = { messages: chat.messages };
    await settle(2_100);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(box, { key: 'Enter' });
    await settle();
    expect(sent.length).toBe(1);
  });

  it('covers later talk again when the player hides rounds after showing it', async () => {
    chat = { messages: [{ from: 'player', text: 'Old question', second: 1200 }, { from: 'claude-code', text: 'Old answer' }] };
    const view = render(<Page hiddenFrom={1181} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Show it anyway' }));
    expect(screen.getByText('Old answer')).toBeTruthy();
    // Showing more of the game takes nothing back.
    view.rerender(<Page hiddenFrom={1250} />);
    expect(screen.getByText('Old answer')).toBeTruthy();
    view.rerender(<Page />);
    view.rerender(<Page hiddenFrom={1181} />);
    expect(screen.queryByText('Old answer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show it anyway' })).toBeTruthy();
  });

  it('offers only the round at hand as an opener while the rest is hidden', async () => {
    const { container } = render(<Page hiddenFrom={1181} />);
    await settle();
    expect([...container.querySelectorAll('.chat-start > button')].map((b) => b.textContent)).toEqual(["Let's go over round 4-3."]);
  });

  it('sends a message with the moment, follows the answer, links its times and saves its lesson', async () => {
    render(<Page />);
    await settle();
    const box = screen.getByLabelText('Message') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Why here?' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(sent).toEqual([]);
    fireEvent.keyDown(box, { key: 'Enter' });
    await settle();
    expect(sent).toEqual([['POST', '/api/recordings/a/chat', { app: 'claude-code', text: 'Why here?', second: 1217 }]]);
    expect(box.value).toBe('');
    expect(screen.getByText('Looking at the video')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();

    chat = { messages: [chat.messages[0], { from: 'claude-code', text: 'At **20:20** you had 2:05 left.\n\nLesson: Scout first.' }] };
    await settle(500);
    expect(screen.queryByText('Looking at the video')).toBeNull();
    // 2:05 is before the game starts in this video.
    fireEvent.click(screen.getByRole('button', { name: 'Go to 20:20' }));
    expect(seek).toHaveBeenCalledWith(1220);
    expect(screen.queryByRole('button', { name: 'Go to 2:05' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Go to 20:17' }).getAttribute('aria-current')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Save lesson' }));
    await settle();
    expect(sent.at(-1)).toEqual(['POST', '/api/lessons', { recording: 'a', text: 'Scout first.' }]);
    expect(screen.getByRole('button', { name: 'Saved' })).toBeTruthy();
    expect(screen.getByText('Your lessons (1)')).toBeTruthy();
    const count = vi.mocked(fetch).mock.calls.length;
    await settle(3000);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(count);
  });

  it('shows what went wrong and asks again, and only deletes after a second yes', async () => {
    chat = { messages: [{ from: 'player', text: 'Why?' }], problem: 'Claude Code: limit reached' };
    render(<Page />);
    await settle();
    expect(screen.getByRole('alert').textContent).toBe('Claude Code: limit reached');
    fireEvent.click(screen.getByRole('button', { name: 'Ask Claude Code again' }));
    await settle();
    expect(sent).toEqual([['POST', '/api/recordings/a/chat', { app: 'claude-code' }]]);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(sent).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await settle();
    expect(sent.at(-1)![0]).toBe('DELETE');
  });

  it('asks again only about what is shown, and with what is hidden by now', async () => {
    chat = { messages: [{ from: 'player', text: 'Why did I lose 5-3?', second: 1300 }], problem: 'Claude Code: limit reached' };
    render(<Page hiddenFrom={1181} />);
    await settle();
    expect(screen.queryByRole('button', { name: 'Ask Claude Code again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show it anyway' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask Claude Code again' }));
    await settle();
    expect(sent).toEqual([['POST', '/api/recordings/a/chat', { app: 'claude-code', hiddenFrom: 1181 }]]);
  });

  it('says how to get an app ready when none is', async () => {
    apps = [{ id: 'claude-code', problem: 'Not found on this computer.' }, apps[1]];
    render(<Page />);
    await settle();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(within(screen.getByRole('list')).getAllByRole('listitem')[1].textContent).toContain('codex login');
    apps = [{ id: 'codex' }];
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await settle();
    expect(screen.getByText('Go over this game with Codex')).toBeTruthy();
  });
});
