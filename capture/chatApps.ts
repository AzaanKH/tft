import type { ChatAppId } from '../src/capture/api';
import type { Run, Server } from './apps';

/** What one line of an app's output adds to the answer. */
export interface Update {
  /** The app's id for the conversation, to continue it later. */
  session?: string;
  /** More of the answer. `block`: it starts a new paragraph. */
  text?: string;
  block?: true;
  /** A Hexline tool it called. */
  tool?: { name: string; input: Record<string, unknown> };
  /** A tool it has besides Hexline's, which it should not. */
  foreign?: string;
  /** Why the turn failed. */
  error?: string;
}

interface ChatCli {
  command: string;
  /** What to do when there is no access. */
  signIn: string;
  /** What it runs on: the player's plan, something `other` that can cost money per use, such as an API key, or nothing. */
  access(run: Run, env: NodeJS.ProcessEnv): Promise<'plan' | 'other' | undefined>;
  /** The message itself goes to standard input, so nothing a player types is ever part of a command. */
  args(coach: Server, instructions: string, session?: string): string[];
  /** Reads one event. `text` is only the answer, not remarks about the work. */
  read(event: Event): Update[];
}

/** One JSON line of output. Only the fields read here, all of them optional: the apps add events as they grow. */
interface Event {
  type?: string;
  subtype?: string;
  session_id?: string;
  thread_id?: string;
  tools?: string[];
  is_error?: boolean;
  result?: string;
  errors?: string[];
  message?: string | { content?: { type: string; name?: string; input?: Record<string, unknown> }[] };
  event?: { type: string; content_block?: { type: string }; delta?: { type: string; text?: string } };
  item?: { type: string; text?: string; phase?: string; server?: string; tool?: string; arguments?: Record<string, unknown> };
  error?: { message?: string };
}

const NAME = 'hexline';
const CLAUDE_PREFIX = `mcp__${NAME}__`;

/**
 * Everything Codex can do besides calling a configured MCP server. With only the
 * shell off it could still use every connector on the player's ChatGPT account.
 * Codex refuses to start when it no longer knows one of these, so a rename cannot
 * quietly turn something back on.
 */
const CODEX_OFF = [
  'shell_tool', 'unified_exec', 'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use',
  'image_generation', 'view_image', 'multi_agent', 'hooks', 'goals', 'sleep_tool', 'tool_suggest', 'skill_mcp_dependency_install', 'workspace_dependencies',
];
/** Codex items that are only talk or bookkeeping. `tool_call` is the wrapper its MCP calls run in. */
const CODEX_HARMLESS = new Set(['agent_message', 'reasoning', 'tool_call', 'mcp_tool_call', 'todo_list', 'error']);

/** TOML strings are close enough to JSON ones for paths and plain text. */
const toml = (value: unknown) => JSON.stringify(value);

export const CHAT_CLIS: Record<ChatAppId, ChatCli> = {
  'claude-code': {
    command: 'claude',
    signIn: 'Run “claude” in a terminal and sign in.',
    access: async (run) => {
      const { code, stdout } = await run('claude', ['auth', 'status']);
      if (code !== 0 || /"loggedIn":\s*false/.test(stdout)) return undefined;
      return /"authMethod":\s*"claude\.ai"/.test(stdout) ? 'plan' : 'other';
    },
    args: (coach, instructions, session) => [
      '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      // No built-in tools, no settings, hooks or servers of the player's own: only the coach.
      '--restricted', '--tools', '', '--disable-slash-commands', '--strict-mcp-config', '--permission-mode', 'dontAsk',
      '--mcp-config', JSON.stringify({ mcpServers: { [NAME]: coach } }), '--allowedTools', `mcp__${NAME}`,
      '--system-prompt', instructions,
      ...(session ? ['--resume', session] : []),
    ],
    read(event) {
      if (event.type === 'system' && event.subtype === 'init') {
        return [{ session: event.session_id, foreign: event.tools?.find((tool) => !tool.startsWith(CLAUDE_PREFIX)) }];
      }
      if (event.type === 'stream_event') {
        const { type, content_block: block, delta } = event.event ?? {};
        if (type === 'content_block_start' && block?.type === 'text') return [{ block: true }];
        return delta?.type === 'text_delta' ? [{ text: delta.text }] : [];
      }
      if (event.type === 'assistant' && typeof event.message === 'object') {
        return (event.message.content ?? []).filter((part) => part.type === 'tool_use')
          .map(({ name = '', input = {} }) => (name.startsWith(CLAUDE_PREFIX) ? { tool: { name: name.slice(CLAUDE_PREFIX.length), input } } : { foreign: name }));
      }
      if (event.type === 'result' && event.is_error) return [{ error: event.result || event.errors?.join(' ') || 'It stopped without saying why.' }];
      return [];
    },
  },
  codex: {
    command: 'codex',
    signIn: 'Run “codex login” in a terminal.',
    access: async (run, env) => {
      // It goes before the sign-in, and the status does not mention it.
      if (Object.entries(env).some(([name, value]) => name.toUpperCase() === 'CODEX_API_KEY' && value)) return 'other';
      const { code, stdout, stderr } = await run('codex', ['login', 'status']);
      if (code !== 0) return undefined;
      return /using ChatGPT/i.test(stdout + stderr) ? 'plan' : 'other';
    },
    args: ({ command, args }, instructions, session) => [
      'exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
      ...CODEX_OFF.flatMap((feature) => ['--disable', feature]),
      ...[
        'sandbox_mode="read-only"', 'approval_policy="never"', 'web_search="disabled"',
        `developer_instructions=${toml(instructions)}`,
        `mcp_servers.${NAME}.command=${toml(command)}`, `mcp_servers.${NAME}.args=${toml(args)}`,
        // Its tools only read, and there is nobody at a terminal to ask.
        `mcp_servers.${NAME}.default_tools_approval_mode="approve"`,
        // Without these it starts answering before the coach is up, and says that it cannot see the video.
        `mcp_servers.${NAME}.required=true`, `mcp_servers.${NAME}.startup_timeout_sec=60`,
      ].flatMap((setting) => ['-c', setting]),
      ...(session ? ['resume', session] : []), '-',
    ],
    read({ type, thread_id, item, error }) {
      if (type === 'thread.started') return [{ session: thread_id }];
      if (type === 'turn.failed') return [{ error: error?.message ?? 'It stopped without saying why.' }];
      if (!item || (type !== 'item.started' && type !== 'item.completed')) return [];
      if (!CODEX_HARMLESS.has(item.type)) return [{ foreign: item.type }];
      if (item.type === 'agent_message' && type === 'item.completed' && item.phase !== 'commentary') return [{ block: true, text: item.text }];
      if (item.type === 'mcp_tool_call' && type === 'item.started') {
        // "codex" is its own listing of what the servers offer.
        if (item.server === NAME) return [{ tool: { name: item.tool ?? '', input: item.arguments ?? {} } }];
        if (item.server !== 'codex') return [{ foreign: `${item.server} ${item.tool}` }];
      }
      return [];
    },
  },
};
