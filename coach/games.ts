import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { READ_LATE, type Lesson, type RecordingMeta, type RosterUnit, type Timeline } from '../src/capture/api';
import type { ExplorerData } from '../src/explorer/data';
import { colOf, rowOf } from '../src/learn/hexes';
import { clock, knockedOut, placeByHealth, roundAt, standings } from '../src/film/timeline';
import { findMoments, lobbyLevel } from '../src/film/moments';
import { boughtByRound, copiesOf, shopsByRound } from '../src/report/shops';

/** The recordings on this computer. Read-only. */
export interface Games {
  list(): RecordingMeta[];
  timeline(id: string): Timeline | undefined;
  /** The player's units with the names the player gave them, if they were read. */
  units?(id: string): Promise<RosterUnit[] | undefined>;
  /** What the player chose to remember from earlier reviews, oldest first. */
  lessons(): Lesson[];
  /** One frame of a recording as a JPEG, or undefined when the video cannot be opened there. */
  frame(recording: RecordingMeta, second: number): Promise<Buffer | undefined>;
}

const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const MAX_FRAMES = 4;
const MAX_LESSONS = 30;

const recordingId = z.string().min(1).optional().describe('From list_recordings. Leave out for the latest game.');

export const reviewSteps = [
  'Start with review_recording. Name the two or three rounds that look most worth talking about and why, in one line each, and let the player pick or change them.',
  'For each: use view_recording to look at the board, bench, shop and items before saying anything about them. Look at planning, before the fight, and at the moment health was lost.',
  'Say what you see with its time in the video, then ask what the player was thinking before you judge the play.',
  'Then say what you would keep and what you would try instead, and what that would have cost.',
  'Keep three things apart: what the tools read, what you see in a frame, and your own TFT knowledge. Say when it is the last one, because it may be wrong for this patch. If a frame is unclear, say so and look a few seconds earlier or later.',
  'The screen often shows the reason for a choice: unlock conditions, augment cards, streaks. Look for it before you call something odd. For positioning, compare the last seconds before the fight with the rounds before it.',
  'To review scouting, take that round’s possible opponents and check in the frames which of their boards the player opened, how many seconds were left, and what they moved afterwards.',
  'To judge items, use study_unit with the player’s comp in `with` and their items in `items`, and study_item for who usually holds an item. They show which builds go with which finishes, not what causes them, and small samples say little.',
  'If `lessons` is there, those are the player’s own notes from earlier reviews. Take what they say about the game as true, and see whether this game followed them.',
  'A fact such as spare gold, a lower level or a losing streak is a question, not a mistake: it may have been the plan. Look for what went right too.',
  'Finish with one thing to practise next game, tied to a round in this one.',
].join('\n- ');

/** The filled hexes by row, for a model that does not count hexes well: the column, and who stands there with what. */
const rowsOf = (hexes: number[], unitAt: (hex: number) => string | undefined) => Object.fromEntries(['frontRow', 'secondRow', 'thirdRow', 'backRow']
  .map((name, row) => [name, hexes.filter((hex) => rowOf(hex) === row).map((hex) => {
    const unit = unitAt(hex);
    return unit ? `${colOf(hex) + 1} ${unit}` : colOf(hex) + 1;
  })]));

/** Tools that let a model go through a recorded game with the player who recorded it. */
export function registerGames(server: McpServer, games: Games, data: ExplorerData) {
  const text = (value: unknown, isError = false) => ({ isError, content: [{ type: 'text' as const, text: JSON.stringify(value) }] });
  const names = (list: { id: string; name: string }[]) => {
    const byId = new Map(list.map((x) => [x.id, x.name]));
    return (id: string) => byId.get(id) ?? id;
  };
  const [unitName, itemName, traitName] = [names(data.units), names(data.items), names(data.traits)];

  /** Read games only: a recording is read after the game has closed, so nothing here can be about a live one. */
  const finished = () => games.list().filter((r) => r.read?.status === 'done');
  const open = (id?: string) => {
    const recording = id ? finished().find((r) => r.id === id) : finished()[0];
    const timeline = recording && games.timeline(recording.id);
    if (recording && timeline) return { recording, timeline };
    return text({ error: id ? 'No finished recording with this id has been read. Check list_recordings.' : 'No recorded game has been read yet. Record one with Hexline, or press Read video in its Capture tab.' }, true);
  };

  server.registerTool('list_recordings', {
    description: 'List the player’s own recorded TFT games that are ready to review, newest first.',
    inputSchema: z.object({}), annotations,
  }, () => text({
    recordings: finished().map((r) => ({
      id: r.id, played: new Date(r.startedAt).toLocaleString(), ranked: r.match?.ranked,
      finished: r.match?.placement, finalLevel: r.match?.level,
    })),
    notReady: games.list().length - finished().length,
  }));

  server.registerTool('review_recording', {
    description: 'Everything read from one recorded game: gold, level and health by round, the whole lobby’s health and levels, the final board, and moments worth a look. Start a review here.',
    inputSchema: z.object({ recording: recordingId }), annotations,
  }, async ({ recording: id }) => {
    const game = open(id);
    if ('content' in game) return game;
    const { recording: { match, ...recording }, timeline } = game;
    // A game can be reviewed without the names.
    const units = await games.units?.(recording.id).catch(() => undefined) ?? [];
    const standing = new Map(units.flatMap((u) => u.rounds.map(([round, hex], i) => {
      const { stars, items = [], unsure } = u.held?.[i] ?? {};
      const about = [stars && `${stars}-star`, items.length > 0 && `with ${items.map(itemName).join(', ')}`, unsure && 'maybe more items'].filter(Boolean).join(', ');
      return [`${round} ${hex}`, u.name || about ? `${u.name ?? 'unnamed unit'}${about && ` (${about})`}` : undefined];
    })));
    const [offered, bought] = [shopsByRound(timeline), boughtByRound(timeline)];
    const lessons = games.lessons().slice(-MAX_LESSONS).map((l) => ({ lesson: l.text, ...(l.recording === recording.id ? { from: 'this game' } : {}) }));
    return text({
      source: {
        scope: 'Read from the player’s own screen recording, one look per second, after the game. Seconds count from the start of the video.',
        yourBoard: 'The hexes your units stood on going into the fight, 1 to 7 from the left as the player sees it, with the champion, stars and items where they are known. The names come from the player, or were worked out from the lists of who fought that the game shows after fights and from what the units look like, which can be wrong. Stars and items were read from the icons at the health bar. For anything missing, use view_recording at “seenAt”.',
        itemBench: 'What lay on the player’s item bench going into the fight, read from its icons. “more” counts things that could not be named: consumables, or items that something covered. Missing means it was not read, not that it was empty.',
        shops: 'The shops read while the player looked at them, up to ten times a second. “seen” counts the ones that came up in a round, the free one included. “bought” lists what the player took. “copiesInShops” on the final board counts how often a champion was offered and taken over the whole game. A “?” in a name is a letter Hexline does not know yet. Other copies can come from elsewhere, and letting one go can be right.',
        notRead: 'Cards that were not taken, augments and the other boards: use view_recording to see them. A missing value could not be read. “Possible opponent” is who the game said the player could fight in that round, with their health after it. An empty comparison with the lobby means someone’s value was missing.',
        patch: `Not recorded. The ranked data on this server is from ${data.patch}; check with the player before comparing.`,
      },
      recording: recording.id,
      finished: match && { placement: match.placement, level: match.level, ranked: match.ranked },
      ...(lessons.length ? { lessons } : {}),
      moments: findMoments(timeline),
      rounds: timeline.rounds.map((r, i) => ({
        round: r.stage, start: r.start, end: r.end, at: clock(r.start),
        gold: [r.goldStart ?? null, r.goldEnd ?? null],
        level: r.levelEnd ?? null,
        health: [r.hpStart ?? null, r.hpEnd ?? null],
        ...(r.board ? { yourBoard: { ...rowsOf(r.board.hexes, (hex) => standing.get(`${r.stage} ${hex}`)), seenAt: r.board.at + READ_LATE } } : {}),
        ...(r.bench ? { itemBench: { items: r.bench.items.map(itemName), ...(r.bench.other ? { more: r.bench.other } : {}) } } : {}),
        ...(offered.has(r.stage) || bought.has(r.stage) ? { shops: { seen: offered.get(r.stage) ?? 0, bought: bought.get(r.stage) ?? [] } } : {}),
        ...(knockedOut(r) ? { knockedOut: true } : {}),
        ...(timeline.lobby ? {
          placeByHealth: placeByHealth(timeline, i) ?? null,
          lobbyMiddleLevel: lobbyLevel(timeline, i) ?? null,
          opponents: standings(timeline, i).filter((p) => p.seat)
            .map((p) => (p.hp !== undefined && p.hp <= 0 ? 'out' : `${p.hp ?? '?'} HP, level ${p.level ?? '?'}`) + (p.mayFace ? ', possible opponent' : '')),
        } : {}),
      })),
      finalBoard: match && {
        units: match.units.map((u) => {
          const copies = copiesOf(timeline, unitName(u.id));
          return { name: unitName(u.id), stars: u.star, items: u.items.map(itemName), ...(timeline.shops ? { copiesInShops: { offered: copies.length, taken: copies.filter((c) => c.bought).length } } : {}) };
        }),
        traits: match.traits.map((t) => ({ name: traitName(t.id), units: t.units, tier: t.tier })),
      },
      howToReview: `- ${reviewSteps}`,
    });
  });

  server.registerTool('view_recording', {
    description: 'See the screen at up to four moments of a recorded game: board, bench, shop, items, augments and everyone’s health. The first seconds of a round show planning, the last ones the fight. The number by the flame next to the gold is the streak: blue for losses, red for wins. While planning, crossed swords under a player’s health mark who can be fought next.',
    inputSchema: z.object({
      recording: recordingId,
      seconds: z.array(z.number().min(0)).min(1).max(MAX_FRAMES).describe('Seconds into the video, as given by review_recording'),
    }), annotations,
  }, async ({ recording: id, seconds }) => {
    const game = open(id);
    if ('content' in game) return game;
    const { rounds } = game.timeline;
    // Before and after the game the recording can show the desktop.
    const [first, last] = [rounds[0].start, rounds.at(-1)!.end - 1];
    if (seconds.some((s) => s < first || s > last)) return text({ error: `Only the game can be viewed: seconds ${first} to ${last}.` }, true);
    const frames = await Promise.all(seconds.map((s) => games.frame(game.recording, s)));
    if (frames.every((f) => !f)) return text({ error: 'The video could not be opened. It may have been moved, or ffmpeg is missing.' }, true);
    return {
      content: frames.flatMap((frame, i) => {
        const caption = `${clock(seconds[i])} (second ${seconds[i]}), round ${roundAt(rounds, seconds[i]).stage}`;
        return [
          { type: 'text' as const, text: frame ? caption : `${caption}: no picture` },
          ...(frame ? [{ type: 'image' as const, data: frame.toString('base64'), mimeType: 'image/jpeg' }] : []),
        ];
      }),
    };
  });

  server.registerPrompt('review_my_game', {
    description: 'Go through your latest recorded game, or another one, round by round.',
    argsSchema: z.object({ recording: z.string().optional().describe('From list_recordings. Leave out for the latest game.') }),
  }, ({ recording }) => ({
    messages: [{ role: 'user' as const, content: { type: 'text' as const, text:
      `Go through my ${recording ? `recorded TFT game ${recording}` : 'latest recorded TFT game'} with me so I know what I did right, what I did wrong and what to work on.\n- ${reviewSteps}` } }],
  }));
}
