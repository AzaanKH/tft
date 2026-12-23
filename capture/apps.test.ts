import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApps, type Run } from './apps';

let home: string;
let calls: string[];
beforeEach(() => { home = mkdtempSync(path.join(os.tmpdir(), 'hexline-apps-')); calls = []; });
afterEach(() => rmSync(home, { recursive: true, force: true }));

const root = path.resolve('/games/Hexline app');
const coach = path.join(root, 'coach', 'server.ts');

/** A computer with only the commands given; each answers with its output, or an error code. */
const computer = (commands: Record<string, (args: string[]) => string | number>) => {
  const run: Run = async (command, args) => {
    calls.push([command, ...args].join(' '));
    if (command === 'node') return { code: 0, stdout: '/bin/node', stderr: '' };
    if (!commands[command]) return { code: 1, stdout: '', stderr: 'not found', missing: true };
    const answer = commands[command](args);
    return typeof answer === 'number'
      ? { code: answer, stdout: '', stderr: 'WARNING: something else\nError: settings broken\n\nconfig.toml:1:6' } : { code: 0, stdout: answer, stderr: '' };
  };
  // Every home variable, so that no platform reaches the real settings.
  return createApps(root, { USERPROFILE: home, HOME: home, APPDATA: path.join(home, 'AppData', 'Roaming') }, run);
};
const find = async (apps: ReturnType<typeof createApps>, id: string) => (await apps.list()).apps.find((a) => a.id === id)!;

const desktopDir = () => process.platform === 'win32' ? path.join(home, 'AppData', 'Roaming', 'Claude')
  : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude') : path.join(home, '.config', 'Claude');
const desktopFile = () => path.join(desktopDir(), 'claude_desktop_config.json');

describe('connecting AI apps', () => {
  it('finds none on a computer without any, and still gives the settings to copy', async () => {
    const { apps, config } = await computer({}).list();
    expect(apps.map((a) => [a.installed, a.connected])).toEqual([[false, false], [false, false], [false, false]]);
    expect(JSON.parse(config).mcpServers.hexline).toEqual({ command: '/bin/node', args: [expect.stringContaining('tsx'), coach] });
  });

  it('adds itself to the Claude desktop app without touching its other settings, and leaves again', async () => {
    mkdirSync(desktopDir(), { recursive: true });
    const before = JSON.stringify({ preferences: { theme: 'dark' }, mcpServers: { other: { command: 'x' } } });
    writeFileSync(desktopFile(), `\uFEFF${before}`);
    const apps = computer({});
    expect(await find(apps, 'claude-desktop')).toMatchObject({ installed: true, connected: false });

    expect((await apps.set('claude-desktop', true)).apps[0].connected).toBe(true);
    const saved = JSON.parse(readFileSync(desktopFile(), 'utf8'));
    expect(saved.preferences).toEqual({ theme: 'dark' });
    expect(Object.keys(saved.mcpServers)).toEqual(['other', 'hexline']);
    expect(readFileSync(`${desktopFile()}.before-hexline`, 'utf8')).toContain(before);

    expect((await apps.set('claude-desktop', false)).apps[0].connected).toBe(false);
    expect(JSON.parse(readFileSync(desktopFile(), 'utf8'))).toEqual(JSON.parse(before));
  });

  it('leaves a settings file it cannot read alone', async () => {
    mkdirSync(desktopDir(), { recursive: true });
    writeFileSync(desktopFile(), '{ "mcpServers": ');
    const apps = computer({});
    expect((await find(apps, 'claude-desktop')).problem).toContain('not valid JSON');
    await expect(apps.set('claude-desktop', true)).rejects.toThrow('not valid JSON');
    expect(readFileSync(desktopFile(), 'utf8')).toBe('{ "mcpServers": ');
    expect(existsSync(`${desktopFile()}.before-hexline`)).toBe(false);
  });

  it('replaces the entry of a Hexline folder that has moved, which Claude Code would refuse', async () => {
    writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { hexline: { command: 'node', args: ['tsx', 'C:\\old\\coach\\server.ts'] } } }));
    const apps = computer({ claude: () => 'ok' });
    expect(await find(apps, 'claude-code')).toMatchObject({ installed: true, connected: false });
    calls = [];
    await apps.set('claude-code', true);
    expect(calls.filter((c) => c.startsWith('claude mcp'))).toEqual([
      'claude mcp remove --scope user hexline',
      expect.stringMatching(/^claude mcp add --scope user hexline -- \/bin\/node .*server\.ts$/),
    ]);
  });

  const tsx = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const codex = (over: object) => computer({ codex: (args) => (args[0] === 'mcp' ? JSON.stringify([{ name: 'other' }, { name: 'hexline', enabled: true, ...over }]) : '1.0') });

  it('knows its own entry in Codex, also when typed by hand, and one that is switched off', async () => {
    expect((await find(codex({ transport: { args: [tsx, coach] } }), 'codex')).connected).toBe(true);
    expect((await find(codex({ transport: { args: [tsx, coach].map((a) => a.replaceAll('\\', '/')) } }), 'codex')).connected).toBe(true);
    expect((await find(codex({ enabled: false, transport: { args: [tsx, coach] } }), 'codex')).connected).toBe(false);
  });

  it('passes on what is wrong with an app, not the warnings before it', async () => {
    const apps = computer({ codex: (args) => (args[0] === 'mcp' ? 1 : '1.0') });
    expect(await find(apps, 'codex')).toMatchObject({ installed: true, connected: false, problem: 'Error: settings broken config.toml:1:6' });
    await expect(apps.set('codex', true)).rejects.toThrow('settings broken');
  });

  it('never replaces or removes a different server that has the same name', async () => {
    mkdirSync(desktopDir(), { recursive: true });
    const theirs = JSON.stringify({ mcpServers: { hexline: { url: 'https://example.com/mcp' } } });
    writeFileSync(desktopFile(), theirs);
    writeFileSync(path.join(home, '.claude.json'), theirs);
    const url = { transport: { type: 'streamable_http', url: 'https://example.com/mcp' } };
    const apps = computer({ claude: () => 'ok', codex: (args) => (args[0] === 'mcp' ? JSON.stringify([{ name: 'hexline', ...url }]) : '1.0') });
    for (const id of ['claude-desktop', 'claude-code', 'codex']) {
      expect((await find(apps, id)).connected).toBe(false);
      for (const connected of [true, false]) await expect(apps.set(id, connected)).rejects.toThrow('different MCP server named "hexline"');
    }
    expect(readFileSync(desktopFile(), 'utf8')).toBe(theirs);
    expect(calls.filter((c) => / mcp (add|remove)/.test(c))).toEqual([]);
  });

  it('refuses an app it does not know', async () => {
    await expect(computer({}).set('constructor', true)).rejects.toThrow('does not know');
  });
});
