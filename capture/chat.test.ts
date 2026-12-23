import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecordingMeta, Timeline } from '../src/capture/api';
import { chatEnv, createChats, type Start } from './chat';
import { CHAT_CLIS } from './chatApps';
import { route, type Capture } from './routes';
import { RecordingStore } from './store';

const ID = '2026-01-02_03-04-05';
const meta: RecordingMeta = { id: ID, file: `${ID}.mp4`, startedAt: 0, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked' };
const timeline: Timeline = { rounds: [{ stage: '4-3', start: 60, end: 120 }, { stage: '4-5', start: 120, end: 200 }], gold: [], hp: [] };
const coach = { command: 'node', args: ['tsx', 'coach/server.ts'] };

let dir: string;
let store: RecordingStore;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-chat-test-'));
  store = new RecordingStore(dir);
  store.save({ ...meta });
  store.saveTimeline(ID, timeline);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Call { command: string; args: string[]; input: string; line(event: object): void; exit(code?: number, stderr?: string): void; stopped: boolean }

/** Chats over an app that says and does what the test tells it to. */
function setup(options: { gameRunning?: boolean } = {}) {
  const calls: Call[] = [];
  const start: Start = (command, args, input, onLine) => {
    let exit!: Call['exit'];
    const done = new Promise<{ code: number; stderr: string }>((resolve) => { exit = (code = 0, stderr = '') => resolve({ code, stderr }); });
    const call: Call = { command, args, input, line: (event) => onLine(JSON.stringify(event)), exit, stopped: false };
    calls.push(call);
    return { done, stop: () => { call.stopped = true; exit(1); } };
  };
  const chats = createChats({ store, coach: async () => coach, gameRunning: () => options.gameRunning ?? false, run: async () => ({ code: 0, stdout: '', stderr: '' }), start });
  const settle = async () => { await new Promise((resolve) => setTimeout(resolve, 5)); };
  return { chats, calls, settle };
}

const say = (text: string) => [
  { type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } },
  { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } },
];
const init = (session_id: string, tools = ['mcp__hexline__view_recording']) => ({ type: 'system', subtype: 'init', session_id, tools });

describe('review chat', () => {
  it('shows the answer as it is written, keeps it with what was looked at, and continues the same conversation', async () => {
    const { chats, calls, settle } = setup();
    expect(chats.send(ID, 'claude-code', { text: ' Why here? ', second: 130 }).answering).toMatchObject({ doing: 'Thinking', text: '' });
    await settle();
    expect(calls[0].input).toBe('(Video at 2:10, round 4-5)\nWhy here?');
    expect(calls[0].args.join(' ')).not.toContain('Why here?');
    calls[0].line(init('s1'));
    calls[0].line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__hexline__view_recording', input: { seconds: [131, 125] } }] } });
    expect(chats.get(ID).answering).toMatchObject({ doing: 'Looking at the video', looked: [125, 131] });
    say('Look at 2:11.').forEach(calls[0].line);
    say('What was the plan?').forEach(calls[0].line);
    expect(chats.get(ID).answering).toMatchObject({ doing: 'Writing', text: 'Look at 2:11.\n\nWhat was the plan?' });
    expect(() => chats.send(ID, 'claude-code', { text: 'More' })).toThrow(/Wait for the answer/);
    calls[0].exit();
    await settle();
    expect(chats.get(ID)).toEqual({ messages: [
      { from: 'player', text: 'Why here?', second: 130 },
      { from: 'claude-code', text: 'Look at 2:11.\n\nWhat was the plan?', looked: [125, 131] },
    ] });

    chats.send(ID, 'claude-code', { text: 'To unlock Jinx.' });
    await settle();
    expect(calls[1].args.slice(-2)).toEqual(['--resume', 's1']);
    expect(calls[1].input).toBe('To unlock Jinx.');
    calls[1].exit();
    await settle();
  });

  it('repeats the conversation to an app that has not seen it: after a switch, or when the app has lost it', async () => {
    store.saveChat(ID, { messages: [{ from: 'player', text: 'Why?', second: 70 }, { from: 'claude-code', text: 'Because.' }], session: { app: 'claude-code', id: 'old' } });
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'And then?' });
    await settle();
    expect(calls[0].args).toContain('old');
    calls[0].line({ type: 'result', is_error: true, errors: ['No conversation found with session ID: old'] });
    calls[0].exit(1);
    await settle();
    expect(calls[1].args).not.toContain('--resume');
    expect(calls[1].input).toContain('Player: (Video at 1:10, round 4-3)\nWhy?\n\nYou: Because.');
    expect(calls[1].input.endsWith('The player now says:\nAnd then?')).toBe(true);
    calls[1].line(init('new'));
    say('Then this.').forEach(calls[1].line);
    calls[1].exit();
    await settle();

    chats.send(ID, 'codex', { text: 'Agree?' });
    await settle();
    expect(calls[2].command).toBe('codex');
    expect(calls[2].args).not.toContain('resume');
    expect(calls[2].input).toContain('You: Then this.');
    calls[2].exit();
    await settle();
  });

  it('says why there is no answer and can ask again', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Why?' });
    await settle();
    calls[0].line({ type: 'result', is_error: true, result: "You've hit your limit, resets 8pm" });
    calls[0].exit(1);
    await settle();
    expect(chats.get(ID)).toMatchObject({ messages: [{ from: 'player' }], problem: "Claude Code: You've hit your limit, resets 8pm" });
    chats.send(ID, 'codex');
    expect(chats.get(ID).problem).toBeUndefined();
    await settle();
    expect(calls[1].input).toBe('Why?');
    calls[1].line({ type: 'item.completed', item: { type: 'agent_message', phase: 'commentary', text: 'I will look.' } });
    calls[1].line({ type: 'item.completed', item: { type: 'agent_message', phase: 'final_answer', text: 'This is why.' } });
    calls[1].exit();
    await settle();
    expect(chats.get(ID).messages.map((m) => m.text)).toEqual(['Why?', 'This is why.']);
    expect(() => chats.send(ID, 'codex')).toThrow(/no message to answer/);
  });

  it('keeps an answer asked for again within what is hidden, then and now', async () => {
    const { chats, calls, settle } = setup();
    const fail = async (i: number) => { await settle(); calls[i].exit(1); await settle(); };
    chats.send(ID, 'codex', { text: 'How did it end?' });
    await fail(0);
    chats.send(ID, 'codex', undefined, 600);
    await fail(1);
    expect(calls[1].input).toMatch(/everything after 10:00 hidden/);
    // The question itself is still one from when everything was shown.
    expect(chats.get(ID).messages).toEqual([{ from: 'player', text: 'How did it end?' }]);
    await chats.clear(ID);
    chats.send(ID, 'codex', { text: 'And here?', hiddenFrom: 300 }, 300);
    await fail(2);
    chats.send(ID, 'codex', undefined, 600);
    await fail(3);
    expect(calls[3].input).toMatch(/everything after 5:00 hidden/);
  });

  it('stops an app that has any tool besides the coach', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    calls[0].line(init('s', ['mcp__hexline__view_recording', 'Bash']));
    expect(calls[0].stopped).toBe(true);
    await settle();
    expect(chats.get(ID).problem).toMatch(/Hexline stopped Claude Code .*\(Bash\)/);
    for (const item of [{ type: 'command_execution' }, { type: 'mcp_tool_call', server: 'codex_apps', tool: 'gmail' }]) {
      chats.send(ID, 'codex');
      await settle();
      calls.at(-1)!.line({ type: 'item.started', item });
      expect(calls.at(-1)!.stopped).toBe(true);
      await settle();
    }
    // Nothing it said is continued.
    expect(store.chat(ID).session).toBeUndefined();
  });

  it('keeps a stopped answer, forgets a cleared one and saves nothing for a deleted game', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    say('Half an').forEach(calls[0].line);
    expect((await chats.stop(ID)).messages.at(-1)).toEqual({ from: 'claude-code', text: 'Half an', stopped: true });
    expect((await chats.clear(ID))).toEqual({ messages: [] });
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    store.remove(ID);
    say('Late').forEach(calls[1].line);
    calls[1].exit();
    await settle();
    expect(store.chat(ID).messages).toEqual([]);
  });

  it('waits until a game is over', () => {
    const { chats } = setup({ gameRunning: true });
    expect(() => chats.send(ID, 'claude-code', { text: 'Hi' })).toThrow(/once your game is over/);
    expect(chats.get(ID).messages).toEqual([]);
  });

  it('tells the app what the player has hidden, and keeps that with the message', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Roll here?', second: 121, hiddenFrom: 121 });
    await settle();
    expect(calls[0].input).toMatch(/^\(Video at 2:01, round 4-5\. .*everything after 2:01 hidden\. Do not tell or hint at anything after that.*\)\nRoll here\?$/);
    expect(calls[0].args.join(' ')).toContain('This holds for that message only.');
    expect(chats.get(ID).messages).toEqual([{ from: 'player', text: 'Roll here?', second: 121, hiddenFrom: 121 }]);
    calls[0].exit();
    await settle();
  });

  it('starts the apps without keys, built-in tools or line breaks a Windows script would drop', () => {
    expect(chatEnv({ PATH: 'x', RIOT_API_KEY: 'r', Anthropic_Api_Key: 'a', OPENAI_API_KEY: 'o' })).toEqual({ PATH: 'x' });
    const claude = CHAT_CLIS['claude-code'].args(coach, 'Be brief.');
    expect(claude[claude.indexOf('--tools') + 1]).toBe('');
    expect(claude).toEqual(expect.arrayContaining(['--restricted', '--strict-mcp-config']));
    const codex = CHAT_CLIS.codex.args(coach, 'Be brief.', 's1');
    expect(codex).toEqual(expect.arrayContaining(['shell_tool', 'apps', 'sandbox_mode="read-only"', '--ignore-user-config']));
    expect(codex.slice(-3)).toEqual(['resume', 's1', '-']);
  });

  it('answers over the API and keeps lessons after their game is gone', async () => {
    const { chats, calls, settle } = setup();
    const capture = { store, chats, service: { remove: (id: string) => store.remove(id) } } as unknown as Capture;
    const api = async (method: string, url: string, body = {}) => await route(capture, method, `/api/${url}`, async () => body) as { status: number; json: any };
    expect((await api('POST', `recordings/${ID}/chat`, { app: 'claude-desktop', text: 'Hi' })).status).toBe(400);
    expect((await api('POST', `recordings/${ID}/chat`, { app: 'claude-code', text: ' ' })).json.error).toBe('Write a message first.');
    expect((await api('POST', `recordings/${ID}/chat`, { app: 'claude-code', text: 'Hi', second: 70 })).json.answering).toBeTruthy();
    await settle();
    expect(calls).toHaveLength(1);

    // What the player wrote about a round goes when its recording does.
    expect((await api('GET', `recordings/${ID}/notes`)).json).toEqual({});
    await api('POST', `recordings/${ID}/notes`, { round: '4-5', text: 'Level.' });
    expect((await api('POST', `recordings/${ID}/notes`, { round: '4-3', text: ' Roll. ' })).json).toEqual({ '4-5': 'Level.', '4-3': 'Roll.' });
    expect((await api('POST', `recordings/${ID}/notes`, { round: '4-5', text: '' })).json).toEqual({ '4-3': 'Roll.' });
    for (const bad of [{ round: '../x', text: 'x' }, { round: '__proto__', text: 'x' }, { round: '4-3', text: 'x'.repeat(2001) }, { round: '4-3' }]) {
      expect((await api('POST', `recordings/${ID}/notes`, bad)).status).toBe(400);
    }
    expect((await api('GET', `recordings/${ID}/notes`)).json).toEqual({ '4-3': 'Roll.' });

    expect((await api('POST', 'lessons', { recording: 'nope', text: 'x' })).status).toBe(400);
    expect((await api('POST', 'lessons', { recording: ID, text: 'x'.repeat(301) })).status).toBe(400);
    for (let i = 0; i < 2; i++) await api('POST', 'lessons', { recording: ID, text: 'Scout first.' });
    expect((await api('DELETE', `recordings/${ID}`)).json).toEqual({ removed: true });
    expect(calls[0].stopped).toBe(true);
    const { json: lessons } = await api('GET', 'lessons');
    expect(lessons).toMatchObject([{ text: 'Scout first.', recording: ID }]);
    expect(store.list()).toEqual([]);
    expect(store.notes(ID)).toEqual({});
    expect((await api('DELETE', `lessons/${lessons[0].id}`)).json).toEqual([]);
  });
});
