import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { READ_LATE } from '../src/capture/api';
import type { Games } from './games';

/** A separate server for a single turn. No list, seek, full recording or snapshot tools. */
export function guidedServer(games: Games, playing: () => Promise<boolean>, id: string, times: string, receipt: string) {
  const server = new McpServer({ name: 'hexline-guided', version: '1.0.0' });
  if (!times || times === '-') return server;
  const seconds = times.split(',').map(Number);
  server.registerTool('view_recording', {
    description: 'Read the fixed video evidence for this decision. No arguments.',
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async () => {
    const game = games.list().find(g => g.id === id);
    const rounds = games.timeline(id)?.rounds;
    if (!game?.endedAt || game.read?.status !== 'done' || !rounds?.length || seconds.length > 6 ||
      seconds.some(t => !Number.isFinite(t) || t < rounds[0].start || t >= rounds.at(-1)!.end)) {
      throw new Error('This recording is unavailable.');
    }
    const content = [];
    const last = seconds.at(-1)!;
    const round = rounds.find(r => last >= r.start && last < r.end);
    const compareBench = round && last < (round.board?.at ?? round.end) && seconds.some(s => s >= round.start && s < last);
    for (const second of seconds) {
      if (await playing()) throw new Error('Finish playing before reviewing a game.');
      const board = seconds.length > 1 && rounds.some(r => r.board?.at === second);
      const zoom = compareBench && second >= round.start;
      const frame = zoom ? await games.frame(game, second, true) : await games.frame(game, board ? second + READ_LATE : second);
      if (!frame) throw new Error('Could not open this frame.');
      const shown = games.shown?.(game, second) ?? second;
      content.push({ type: 'text' as const, text: 'Video second ' + second + (Math.abs(shown - second) < 1 ? '' : ' · nearest picture kept, from second ' + shown) + (zoom ? ' · enlarged bench repeated below' : '') },
        { type: 'image' as const, mimeType: 'image/jpeg', data: frame.toString('base64') });
    }
    content.push({ type: 'text' as const, text: 'Evidence receipt: ' + receipt });
    return { content };
  });
  return server;
}
