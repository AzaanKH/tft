import spawn from 'cross-spawn';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AiApp, AiAppId, AiApps } from '../src/capture/api';

/** Runs a command; `missing` when there is no such command. */
export type Run = (command: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string; missing?: boolean }>;

/** How to start the coach. */
export interface Server { command: string; args: string[] }
/** What an app's settings hold under our name: anything, because people edit these. */
type Entry = { args?: unknown; enabled?: unknown } | undefined;

const NAME = 'hexline';
const TIMEOUT_MS = 30_000;

export const runWith = (env: NodeJS.ProcessEnv, cwd: string): Run => (command, args) => new Promise((resolve) => {
  // cross-spawn: npm installs these commands as .cmd files on Windows, which plain spawn cannot start.
  const child = spawn(command, args, { env, cwd, windowsHide: true, timeout: TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] });
  let [stdout, stderr] = ['', ''];
  child.stdout?.on('data', (chunk) => { stdout += chunk; });
  child.stderr?.on('data', (chunk) => { stderr += chunk; });
  child.on('error', (error: NodeJS.ErrnoException) => resolve({ code: 1, stdout, stderr: error.message, missing: error.code === 'ENOENT' }));
  child.on('close', (code) => resolve({ code: code ?? 1, stdout: stdout.trim(), stderr }));
});

function readConfig(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) return {};
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error(`${file} is not valid JSON, so it was left alone. Fix it, then connect again.`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${file} is not a settings file Hexline knows, so it was left alone.`);
  return value as Record<string, unknown>;
}

const serversIn = (config: Record<string, unknown>) => (config.mcpServers ?? {}) as Record<string, Entry>;

/** What a command said went wrong. The first lines say it; warnings about other things can come before them. */
export const reason = (output: string) =>
  output.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('WARNING')).slice(0, 3).join(' ').slice(0, 300);

/**
 * Adds the coach (coach/server.ts) to the AI apps on this computer. Apps with a
 * command for it are asked to do it themselves; the Claude desktop app only has a file.
 */
export function createApps(root: string, env: NodeJS.ProcessEnv = process.env, run: Run = runWith(env, os.homedir())) {
  const args = [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(root, 'coach', 'server.ts')];
  const same = (a: unknown, b: string) => typeof a === 'string' && path.relative(a, b) === '';
  /** Ours, or left by a Hexline folder that has since moved, or some other server that happens to share the name. */
  function owner(entry: Entry): 'ours' | 'moved' | 'other' | undefined {
    if (!entry) return undefined;
    const given: unknown[] = Array.isArray(entry.args) ? entry.args : [];
    if (given.length === 2 && args.every((arg, i) => same(given[i], arg)) && entry.enabled !== false) return 'ours';
    return /[\\/]coach[\\/]server\.ts$/.test(String(given.at(-1))) ? 'moved' : 'other';
  }

  const home = env.USERPROFILE ?? env.HOME ?? os.homedir();
  const claudeCodeFile = path.join(env.CLAUDE_CONFIG_DIR ?? home, '.claude.json');
  const desktopDir = process.platform === 'win32' ? path.join(env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Claude')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude')
      : path.join(home, '.config', 'Claude');
  const desktopFile = path.join(desktopDir, 'claude_desktop_config.json');

  /** By full path, because an app opened from the desktop may not have node on its PATH. */
  async function server(): Promise<Server> {
    const { code, stdout } = await run('node', ['-p', 'process.execPath']);
    if (code !== 0) throw new Error('This needs Node.js, and it was not found. Install it from nodejs.org, then try again.');
    return { command: stdout, args };
  }

  async function must(command: string, commandArgs: string[]): Promise<string> {
    const { code, stdout, stderr, missing } = await run(command, commandArgs);
    if (missing) throw new Error(`The ${command} command was not found.`);
    if (code === 0) return stdout;
    throw new Error(reason(`${stderr}\n${stdout}`) || `${command} stopped with code ${code}.`);
  }
  const has = async (command: string) => (await run(command, ['--version'])).code === 0;

  function editDesktop(change: (servers: Record<string, unknown>) => void) {
    const config = readConfig(desktopFile);
    const servers = { ...serversIn(config) };
    const untouched = !(NAME in servers);
    change(servers);
    mkdirSync(desktopDir, { recursive: true });
    if (untouched && existsSync(desktopFile)) copyFileSync(desktopFile, `${desktopFile}.before-hexline`);
    // Written beside it and renamed, so a crash cannot leave half a settings file.
    writeFileSync(`${desktopFile}.hexline-new`, `${JSON.stringify({ ...config, mcpServers: servers }, null, 2)}\n`);
    renameSync(`${desktopFile}.hexline-new`, desktopFile);
  }

  interface Connector {
    name: string;
    installed(): Promise<boolean>;
    entry(): Promise<Entry>;
    add(server: Server): Promise<unknown>;
    remove(): Promise<unknown>;
  }
  const apps: Record<AiAppId, Connector> = {
    'claude-desktop': {
      name: 'Claude desktop app',
      installed: async () => existsSync(desktopDir),
      entry: async () => serversIn(readConfig(desktopFile))[NAME],
      add: async (entry) => editDesktop((servers) => { servers[NAME] = entry; }),
      remove: async () => editDesktop((servers) => { delete servers[NAME]; }),
    },
    'claude-code': {
      name: 'Claude Code',
      installed: () => has('claude'),
      entry: async () => serversIn(readConfig(claudeCodeFile))[NAME],
      async add({ command }) {
        // It refuses to replace an entry.
        if (await this.entry()) await this.remove();
        await must('claude', ['mcp', 'add', '--scope', 'user', NAME, '--', command, ...args]);
      },
      remove: () => must('claude', ['mcp', 'remove', '--scope', 'user', NAME]),
    },
    codex: {
      name: 'Codex',
      installed: () => has('codex'),
      async entry() {
        const servers = JSON.parse(await must('codex', ['mcp', 'list', '--json'])) as { name: string; enabled?: boolean; transport?: { args?: unknown } }[];
        const found = servers.find((s) => s.name === NAME);
        return found && { enabled: found.enabled, args: found.transport?.args };
      },
      add: ({ command }) => must('codex', ['mcp', 'add', NAME, '--', command, ...args]),
      remove: () => must('codex', ['mcp', 'remove', NAME]),
    },
  };

  async function list(): Promise<AiApps> {
    const node = server().catch(() => ({ command: 'node', args }));
    return {
      apps: await Promise.all(Object.entries(apps).map(async ([id, app]) => {
        const state = { id: id as AiAppId, name: app.name, installed: await app.installed(), connected: false };
        if (!state.installed) return state;
        try { return { ...state, connected: owner(await app.entry()) === 'ours' }; }
        catch (error) { return { ...state, problem: error instanceof Error ? error.message : String(error) }; }
      })),
      config: JSON.stringify({ mcpServers: { [NAME]: await node } }, null, 2),
    };
  }

  /** Connects or disconnects one app, then says where they all stand. */
  async function set(id: string, connected: boolean): Promise<AiApps> {
    if (!Object.hasOwn(apps, id)) throw new Error('Hexline does not know that app.');
    const app = apps[id as AiAppId];
    const current = owner(await app.entry());
    if (current === 'other') throw new Error(`${app.name} already has a different MCP server named "${NAME}". Rename or remove that one first.`);
    if (connected) await app.add(await server());
    else if (current) await app.remove();
    return list();
  }

  return { list, set, server };
}

export type Apps = ReturnType<typeof createApps>;
