import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, RecordingMeta, Timeline } from '../src/capture/api';
import { chatEnv, createChats, type Start } from './chat';
import { CHAT_CLIS } from './chatApps';
import { claim } from './claim';
import { closeAll, DB_FILE, Saved, type Kind } from './db';
import { route, type Capture } from './routes';
import { RecordingStore } from './store';

/** A video that another program has open. */
const { held } = vi.hoisted(() => ({ held: new Set<string>() }));
vi.mock('node:fs', async (load) => {
  const fs = await load<typeof import('node:fs')>();
  return { ...fs, rmSync: (file: string, options?: object) => {
    if (held.has(path.basename(file))) throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${file}'`), { code: 'EBUSY' });
    fs.rmSync(file, options);
  } };
});
/** Another program has the database: nobody else gets in, or others can only read it. */
let other: DatabaseSync | undefined;
const lock = (how: 'closed' | 'read') => { other = new DatabaseSync(path.join(dir, DB_FILE)); other.exec(how === 'closed' ? 'BEGIN EXCLUSIVE' : 'BEGIN IMMEDIATE'); };
const unlock = () => { other?.close(); other = undefined; };
/** What is saved as it is, and a way to damage it. */
const raw = (kind: Kind, game: string, json?: string) => {
  const db = new Saved(dir);
  try { if (json !== undefined) db.write(kind, game, json); return db.read(kind, game); } finally { db.close(); }
};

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
afterEach(() => { held.clear(); unlock(); closeAll(); rmSync(dir, { recursive: true, force: true }); });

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

  it('never writes over a conversation or lessons it cannot read, and still lets the game be deleted', async () => {
    const { chats, calls, settle } = setup();
    for (const broken of ['{"messages":[{"from":"player","text":"Old"}]', '{"messages":19}', '[]', ...[
      '"from":"codex","text":"x","looked":5', '"from":"codex","text":"x","looked":["nuts"]', '"from":"codex","text":"x","hiddenFrom":"broken"',
      '"from":"player","text":"x","second":null', '"from":"player","text":"x","uncovered":"no"', '"from":"nobody","text":"x"',
    ].map((message) => `{"messages":[{${message}}]}`), '{"messages":[],"session":{"app":"codex"}}']) {
      raw('chat', ID, broken);
      expect(() => chats.get(ID)).toThrow(/could not be read/);
      expect(() => chats.send(ID, 'claude-code', { text: 'New' })).toThrow(/could not be read/);
      expect(raw('chat', ID)).toBe(broken);
    }
    await settle();
    expect(calls).toEqual([]);
    for (const broken of ['[{"id":"1"', '[{"id":"1","text":"x"}]']) {
      raw('lessons', '', broken);
      expect(() => store.addLesson(ID, 'New')).toThrow(/could not be read/);
      expect(raw('lessons', '')).toBe(broken);
    }
    await chats.halt(ID);
    expect(store.remove(ID)).toBe(true);
    expect(chats.get(ID).messages).toEqual([]);
  });

  const saved = () => JSON.parse(raw('chat', ID)!) as { messages: ChatMessage[]; session?: object };

  it('keeps an answer when the game is only locked, and does not call the game deleted', async () => {
    const { chats, calls, settle } = setup();
    const capture = { store, chats, service: {} } as unknown as Capture;
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    lock('closed');
    expect((await route(capture, 'POST', `/api/recordings/${ID}/notes`, async () => ({ round: '4-3', text: 'Roll.' })) as { status: number }).status).toBe(400);
    unlock();
    say('Hello').forEach(calls[0].line);
    calls[0].exit();
    await settle();
    expect(saved().messages.map((m) => m.text)).toEqual(['Hi', 'Hello']);
  });

  it.each(['closed', 'read'] as const)('shows an answer it cannot save (%s), and saves it once it can', async (how) => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    calls[0].line(init('s1'));
    say('Hello').forEach(calls[0].line);
    lock(how);
    calls[0].exit();
    await settle();
    const chat = chats.get(ID);
    expect(chat.messages.map((m) => m.text)).toEqual(['Hi', 'Hello']);
    expect([chat.unsaved, chat.problem]).toEqual([true, expect.stringMatching(/not saved yet\. Another program is using hexline\.sqlite/)]);
    expect(chat.problem).not.toContain('EBUSY');
    expect(() => chats.send(ID, 'claude-code', { text: 'More' })).toThrow(/not saved yet/);
    unlock();
    expect(chats.get(ID)).toEqual({ messages: [{ from: 'player', text: 'Hi' }, { from: 'claude-code', text: 'Hello' }] });
    expect(saved()).toMatchObject({ messages: [{ text: 'Hi' }, { text: 'Hello' }], session: { id: 's1' } });
  });

  it('saves a waiting answer by itself, or at the latest when it closes', async () => {
    const { chats, calls, settle } = setup();
    const wait = async (n: number, text: string) => {
      chats.send(ID, 'claude-code', { text: 'Hi' });
      await settle();
      say(text).forEach(calls[n].line);
      lock('read');
      calls[n].exit();
      await settle();
      expect(saved().messages.at(-1)!.text).toBe('Hi');
    };
    await wait(0, 'One');
    unlock();
    await vi.waitFor(() => expect(saved().messages.at(-1)!.text).toBe('One'), 4_000);
    await wait(1, 'Two');
    setTimeout(() => unlock(), 300);
    await chats.close();
    expect(saved().messages.map((m) => m.text)).toEqual(['Hi', 'One', 'Hi', 'Two']);
  });

  it('sends a message again only when it was not kept', async () => {
    const { chats, calls, settle } = setup();
    lock('read');
    expect(() => chats.send(ID, 'claude-code', { text: 'Hi' })).toThrow(/Another program is using/);
    unlock();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    expect([calls.length, saved().messages.length]).toEqual([1, 1]);
  });

  it('leaves a conversation that was damaged meanwhile as it is, with the answer still there to read', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    say('Hello').forEach(calls[0].line);
    raw('chat', ID, '{"messages":[');
    calls[0].exit();
    await settle();
    expect(chats.get(ID)).toMatchObject({ unsaved: true, problem: expect.stringContaining('could not be read'), messages: [{ text: 'Hi' }, { text: 'Hello' }] });
    expect(raw('chat', ID)).toBe('{"messages":[');
  });

  it('keeps an unsaved answer when starting over fails, and drops it when that works', async () => {
    const { chats, calls, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'Hi' });
    await settle();
    say('Hello').forEach(calls[0].line);
    lock('read');
    calls[0].exit();
    await settle();
    await expect(chats.clear(ID)).rejects.toThrow(/Another program is using/);
    expect(chats.get(ID).messages.at(-1)!.text).toBe('Hello');
    unlock();
    expect(await chats.clear(ID)).toEqual({ messages: [] });
    expect(chats.get(ID)).toEqual({ messages: [] });
    expect(raw('chat', ID)).toBeUndefined();
  });

  it('keeps what was saved when it cannot be changed, and deletes all of a game or none of it', () => {
    store.saveNote(ID, '4-3', 'Old plan.');
    lock('read');
    expect(() => store.saveNote(ID, '4-3', 'New plan.')).toThrow(/Another program is using hexline\.sqlite/);
    expect(store.notes(ID)).toEqual({ '4-3': 'Old plan.' });
    const video = path.join(dir, `${ID}.mp4`);
    writeFileSync(video, 'video');
    expect(() => store.remove(ID)).toThrow(/Another program is using/);
    expect(existsSync(video)).toBe(true);
    unlock();
    held.add(`${ID}.mp4`);
    expect(() => store.remove(ID)).toThrow(/Another program is using .*mp4/);
    expect([store.get(ID)?.id, store.notes(ID)]).toEqual([ID, { '4-3': 'Old plan.' }]);
    held.clear();
    expect(store.remove(ID)).toBe(true);
    expect([existsSync(video), store.list(), store.notes(ID)]).toEqual([false, [], {}]);
  });

  it.runIf(process.platform === 'win32')('lets one Hexline at a time have a recordings folder, however its path is written', async () => {
    const release = await claim(dir);
    await expect(claim(path.join(dir.toUpperCase(), '.'))).rejects.toThrow(/already open/);
    release();
    await vi.waitFor(async () => (await claim(dir))());
  });

  it('remembers that earlier talk was open when a message was written', async () => {
    const { chats, settle } = setup();
    chats.send(ID, 'claude-code', { text: 'I went sixth.', hiddenFrom: 121, uncovered: true });
    await settle();
    expect(chats.get(ID).messages).toEqual([{ from: 'player', text: 'I went sixth.', hiddenFrom: 121, uncovered: true }]);
  });

  it('waits until a game is over', () => {
    const { chats } = setup({ gameRunning: true });
    expect(() => chats.send(ID, 'claude-code', { text: 'Hi' })).toThrow(/once your game is over/);
    expect(chats.get(ID).messages).toEqual([]);
  });

  it('stops an answer when a game starts, also before the app was running', async () => {
    const options = { gameRunning: false };
    const { chats, calls, settle } = setup(options);
    chats.send(ID, 'claude-code', { text: 'Why here?' });
    await settle();
    say('You could').forEach(calls[0].line);
    options.gameRunning = true;
    await vi.waitFor(() => expect(chats.get(ID).answering).toBeUndefined(), 2000);
    expect(calls[0].stopped).toBe(true);
    expect(chats.get(ID).messages.at(-1)).toMatchObject({ text: 'You could', stopped: true });
    options.gameRunning = false;
    chats.send(ID, 'claude-code', { text: 'And here?' });
    options.gameRunning = true;
    await settle();
    expect(calls).toHaveLength(1);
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

  it('tells a plan from access that can cost money, and hides neither', async () => {
    const ask = async (env: NodeJS.ProcessEnv, status: Record<string, { code?: number; stdout?: string; stderr?: string }>) =>
      createChats({ store, coach: async () => coach, gameRunning: () => false, env, run: async (command, args) => ({ code: 0, stdout: '', stderr: '', ...(args[0] === '--version' ? {} : status[command]) }) }).apps();
    const plan = { claude: { stdout: '{ "loggedIn": true, "authMethod": "claude.ai" }' }, codex: { stderr: 'Logged in using ChatGPT' } };
    expect(await ask({}, plan)).toEqual([{ id: 'claude-code' }, { id: 'codex' }]);
    // Codex does not say so itself.
    expect(await ask({ Codex_Api_Key: 'k' }, plan)).toEqual([{ id: 'claude-code' }, { id: 'codex', billed: true }]);
    expect(await ask({}, { claude: { stdout: '{ "loggedIn": true, "authMethod": "api_key" }' }, codex: { stderr: 'Logged in using an API key' } }))
      .toEqual([{ id: 'claude-code', billed: true }, { id: 'codex', billed: true }]);
    expect(await ask({}, { claude: { code: 1, stdout: '{ "loggedIn": false }' }, codex: { code: 1 } }))
      .toEqual([{ id: 'claude-code', problem: expect.stringContaining('Not signed in') }, { id: 'codex', problem: expect.stringContaining('Not signed in') }]);
  });

  it('starts the apps without Hexline\'s keys, built-in tools or line breaks a Windows script would drop', () => {
    expect(chatEnv({ PATH: 'x', Riot_Api_Key: 'r', OW_DEV_KEY: 'w', ANTHROPIC_API_KEY: 'a' })).toEqual({ PATH: 'x', ANTHROPIC_API_KEY: 'a' });
    const claude = CHAT_CLIS['claude-code'].args(coach, 'Be brief.');
    expect(claude[claude.indexOf('--tools') + 1]).toBe('');
    expect(claude).toEqual(expect.arrayContaining(['--restricted', '--strict-mcp-config']));
    const codex = CHAT_CLIS.codex.args(coach, 'Be brief.', 's1');
    expect(codex).toEqual(expect.arrayContaining(['shell_tool', 'apps', 'sandbox_mode="read-only"', '--ignore-user-config']));
    expect(codex.slice(-3)).toEqual(['resume', 's1', '-']);
  });

  it('talks about all games in a conversation of its own, which no game takes along', async () => {
    const { chats, calls, settle } = setup();
    const capture = { store, chats, service: { remove: (id: string) => store.remove(id) } } as unknown as Capture;
    const api = async (method: string, url: string, body = {}) => await route(capture, method, `/api/${url}`, async () => body) as { status: number; json: any };
    expect((await api('POST', 'chat/games', { app: 'claude-code', text: 'What keeps happening?' })).json.answering).toBeTruthy();
    await settle();
    const instructions = calls[0].args.join(' ');
    expect(instructions).toContain('Call compare_games first');
    expect(instructions).toContain('[[recording round]]');
    expect(instructions).not.toMatch(/The game is recording|\n/);
    expect(calls[0].input).toBe('What keeps happening?');
    calls[0].line(init('s1'));
    calls[0].line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__hexline__compare_games', input: {} }] } });
    expect((await api('GET', 'chat/games')).json.answering.doing).toBe('Comparing your games');
    calls[0].line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__hexline__view_recording', input: { recording: ID, seconds: [70] } }] } });
    for (const line of say(`Gold in [[${ID} 4-3]].`)) calls[0].line(line);
    calls[0].exit();
    await settle();
    // Which second was looked at says nothing without its game.
    const answered = [{ from: 'player', text: 'What keeps happening?' }, { from: 'claude-code', text: `Gold in [[${ID} 4-3]].` }];
    expect((await api('GET', 'chat/games')).json).toEqual({ messages: answered });
    expect((await api('GET', `recordings/${ID}/chat`)).json.messages).toEqual([]);

    await api('POST', 'lessons', { recording: 'games', text: 'Spend before 5-2.' });
    await api('DELETE', `recordings/${ID}`);
    expect(store.list()).toEqual([]);
    expect(new RecordingStore(dir).chat('games').messages).toEqual(answered);
    expect(store.lessons()).toMatchObject([{ text: 'Spend before 5-2.', recording: 'games' }]);
    expect((await api('POST', 'chat/nope', { app: 'claude-code', text: 'Hi' })).status).toBe(404);
    expect((await api('DELETE', 'chat/games')).json.messages).toEqual([]);
    expect(raw('chat', 'games')).toBeUndefined();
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
    for (const bad of [{ round: '../x', text: 'x' }, { round: '__proto__', text: 'x' }, { round: '0-1', text: 'x' }, { round: '10-1', text: 'x' }, { round: '4-3', text: 'x'.repeat(2001) }, { round: '4-3' }]) {
      expect((await api('POST', `recordings/${ID}/notes`, bad)).status).toBe(400);
    }
    expect((await api('GET', `recordings/${ID}/notes`)).json).toEqual({ '4-3': 'Roll.' });
    // The newest one stays, whichever arrives last.
    const later = Date.now() + 1000;
    await api('POST', `recordings/${ID}/notes`, { round: '4-3', text: 'New.', at: later });
    expect((await api('POST', `recordings/${ID}/notes`, { round: '4-3', text: 'Old.', at: later - 1 })).json).toEqual({ '4-3': 'New.' });
    // What cannot be read is neither shown as empty nor written over.
    const text = raw('notes', ID)!;
    raw('notes', ID, text.slice(0, -4));
    expect((await api('GET', `recordings/${ID}/notes`)).status).toBe(400);
    expect((await api('POST', `recordings/${ID}/notes`, { round: '4-5', text: 'x' })).status).toBe(400);
    expect(raw('notes', ID)).toBe(text.slice(0, -4));

    for (const wrong of ['[]', '19', '{"4-5":19}', '{"round":"4-5","text":"Level."}']) {
      raw('notes', ID, wrong);
      expect((await api('GET', `recordings/${ID}/notes`)).status, wrong).toBe(400);
      expect((await api('POST', `recordings/${ID}/notes`, { round: '4-5', text: 'x' })).status, wrong).toBe(400);
      expect(raw('notes', ID)).toBe(wrong);
    }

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
