import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { READ_LATE, type RecordingMeta, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon, ordinal, UnitIcon } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { gameDate, gameTitle } from '../film/GameBar';
import { costLess, costMore, ENOUGH, fightsOf, FULL_INTEREST, lossByStage, oftenWaited, regular, ROLLS_AT, sharedRounds, type Fight, type Played, type StageLoss } from './habits';
import { carriers } from './report';
import './habits.css';

/** Older games say little about how you play now. */
const GAMES = 10;
const ITEMS = 6;

type Lens = 'health' | 'items' | 'gold' | 'level';
/** How a fight looks in the chart. `size` goes from 0 to 1, and below zero it hangs from the middle. */
interface Mark { size: number; tone: Lens | 'behind' | 'pale' | 'unread'; text?: string; says: string }

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const isBehind = (f: Fight) => f.level !== undefined && f.lobbyLevel !== undefined && f.level < f.lobbyLevel;
const isKept = (f: Fight) => (f.level ?? 0) >= ROLLS_AT && (f.gold ?? 0) >= FULL_INTEREST;

const UNREAD: Mark = { size: 0, tone: 'unread', says: 'not read' };

const MARK: Record<Lens, (fight: Fight, before?: Fight) => Mark | undefined> = {
  health: ({ lost }) => (lost === undefined ? UNREAD : lost > 0 ? { size: Math.min(1, lost / 20), tone: 'health', text: String(lost), says: `${lost} health lost` } : undefined),
  items: ({ components }) => (components === undefined ? UNREAD : components ? { size: Math.min(1, components / 4), tone: 'items', text: String(components), says: `${many(components, 'component')} waiting` } : undefined),
  gold: (fight) => (fight.gold === undefined ? UNREAD : fight.gold ? { size: Math.min(1, fight.gold / 80), tone: isKept(fight) ? 'gold' : 'pale', text: isKept(fight) ? String(fight.gold) : undefined, says: `${fight.gold} gold left` } : undefined),
  level: ({ level, lobbyLevel }, before) => {
    if (level === undefined) return UNREAD;
    const ahead = lobbyLevel === undefined ? 0 : level - lobbyLevel;
    return { size: Math.max(-1, Math.min(1, ahead / 2)), tone: ahead < 0 ? 'behind' : 'level', text: level === before?.level ? undefined : String(level), says: `level ${level}${ahead ? `, ${Math.abs(ahead)} ${ahead > 0 ? 'ahead of' : 'behind'} the lobby` : ''}` };
  },
};

/** Counts something in every game, and says so when one game is most of it. */
function tally(all: Fight[][], known: (f: Fight) => boolean, is: (f: Fight) => boolean) {
  const counts = all.map((fights) => fights.filter((f) => known(f) && is(f)).length);
  const n = counts.reduce((sum, c) => sum + c, 0);
  const most = Math.max(0, ...counts);
  return { n, of: all.flat().filter(known).length, games: counts.filter(Boolean).length, one: all.length > 1 && most > 1 && most > n / 2 ? most : undefined };
}

function healthTitle(stages: StageLoss[]): string {
  if (!stages.length) return 'Your health could not be compared with the others';
  if (stages.every((s) => s.games.length < ENOUGH)) return `It takes ${ENOUGH} games to see which stage costs you more than the others`;
  const [more, less] = [regular(stages, costMore), regular(stages, costLess)];
  if (more) return `Stage ${more.stage} cost you more health than the others in ${costMore(more)} of ${more.games.length} games`;
  if (less) return `Stage ${less.stage} cost you less health than the others in ${costLess(less)} of ${less.games.length} games`;
  return 'No stage regularly costs you more health than the others';
}

async function open(id: string): Promise<Played | undefined> {
  try {
    const response = await fetch(`/api/recordings/${id}/timeline`);
    const timeline = await response.json() as Timeline;
    return response.ok && timeline.rounds?.length ? { id, timeline } : undefined;
  } catch { return undefined; }
}

/** What your last games have in common, and what only one of them shows. It says what happened, not whether it was right. */
export function AcrossGames({ games: all, onOpen, onWatch }: { /** Every game that has been read, the newest first. */ games: RecordingMeta[]; onOpen: (id: string) => void; onWatch: (recording: string, second: number) => void }) {
  const games = all.slice(0, GAMES);
  const [played, setPlayed] = useState<Played[]>();
  const [tries, setTries] = useState(0);
  const [lens, setLens] = useState<Lens>('health');
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const key = games.map((g) => `${g.id} ${g.read?.status === 'done' && g.read.version}`).join();
  useEffect(() => {
    let live = true;
    void Promise.all(games.map((g) => open(g.id))).then((found) => { if (live) setPlayed(found.filter((g) => g !== undefined)); });
    return () => { live = false; };
  }, [key, tries]);

  const found = useMemo(() => {
    if (!played?.length) return undefined;
    const fights = played.map((g) => fightsOf(g.timeline));
    const stages = lossByStage(played);
    const items = tally(fights, (f) => f.components !== undefined, (f) => f.components! > 0);
    const gold = tally(fights, (f) => (f.level ?? 0) >= ROLLS_AT && f.gold !== undefined, isKept);
    const level = tally(fights, (f) => f.level !== undefined && f.lobbyLevel !== undefined, isBehind);
    return { fights, stages, items, gold, level, rounds: sharedRounds(fights), waited: oftenWaited(played), hurt: fights.flat().filter((f) => isKept(f) && (f.lost ?? 0) > 0).length };
  }, [played]);
  if (!played) return <p className="empty" role="status">Opening your games…</p>;
  const missing = games.length - played.length;
  const again = missing > 0 && <p role="alert">{many(missing, 'game')} could not be opened. <button type="button" className="text-button" onClick={() => setTries(tries + 1)}>Try again</button></p>;
  if (!found) return <div className="habits">{again}</div>;

  const { fights, stages, items, gold, level, rounds, waited, hurt } = found;
  const inOne = ({ one }: { one?: number }) => (one ? `, ${one} of them in one game` : '');
  const titles: [Lens, string][] = [
    ['health', healthTitle(stages)],
    ['items', items.of ? `A component waited on your bench in ${items.n} of ${items.of} fights${inOne(items)}` : 'Your item bench could not be read in these games'],
    ['gold', gold.of ? `From level ${ROLLS_AT} on you kept ${FULL_INTEREST} gold or more in ${gold.n} of ${gold.of} fights${inOne(gold)}` : `You did not reach level ${ROLLS_AT} in these games`],
    ['level', level.of ? `You were behind the lobby on level in ${level.n} of ${level.of} fights${inOne(level)}` : 'Your level could not be compared with the others'],
  ];
  const notes: Record<Lens, string> = {
    health: 'Each bar is the health a fight cost you.',
    items: 'Each bar is how many components lay on your item bench going into a fight.',
    gold: `Each bar is the gold you went into a fight with. Interest stops growing at the line, ${FULL_INTEREST}.${gold.n ? ` Bars that reach it from level ${ROLLS_AT} on are bright; before that, you save for your rolls. ${hurt || 'None'} of those ${gold.n} fights cost you health.` : ''}`,
    level: 'Bars go up where you were ahead of the middle player still in, and down where you were behind. The numbers are your level, where it changes.',
  };
  const unread = played.some((_, row) => fights[row].some((f) => MARK[lens](f) === UNREAD));
  /** The arrow keys go along a game, so that Tab only stops once in each. */
  const along = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const cells = [...e.currentTarget.querySelectorAll('button')];
    cells[cells.indexOf(e.target as HTMLButtonElement) + step]?.focus();
    e.preventDefault();
  };

  return (
    <div className="habits">
      <h1>Your last {many(played.length, 'game')}</h1>
      {again}
      <div className="habits-found" role="group" aria-label="What to compare">
        {titles.map(([id, title]) => <button key={id} type="button" data-tone={id} aria-pressed={id === lens} onClick={() => setLens(id)}>{title}</button>)}
      </div>
      <p className="habits-note">{notes[lens]}{unread && ' A dot is a round that could not be read.'} Click a round to watch it.</p>
      <div className="habits-chart" data-lens={lens} style={{ '--rounds': rounds.length } as CSSProperties}>
        <div className="habits-rounds" aria-hidden="true">{rounds.map((stage, i) => <span key={stage}>{stage[0] !== rounds[i - 1]?.[0] && stage}</span>)}</div>
        {played.map(({ id }, row) => {
          const game = games.find((g) => g.id === id)!;
          return <section key={id} aria-label={`${gameTitle(game.match, data)}, ${gameDate(game.startedAt)}`}>
            <button type="button" className="habits-game" title={gameDate(game.startedAt)} aria-label={`Open the report of ${gameTitle(game.match, data)}, ${gameDate(game.startedAt)}`} onClick={() => onOpen(id)}>
              <strong>{game.match ? ordinal(game.match.placement) : '?'}</strong>
              <Carries game={game} data={data} />
            </button>
            <div className="habits-fights" onKeyDown={along}>
              {fights[row].map((fight, i) => {
                const mark = MARK[lens](fight, fights[row][i - 1]);
                return <button key={fight.stage} type="button" tabIndex={i ? -1 : 0} title={`${fight.stage}${mark ? `: ${mark.says}` : ''}`} aria-label={`Watch ${fight.stage}${mark ? `, ${mark.says}` : ''}`}
                  data-new-stage={(i > 0 && fight.stage[0] !== fights[row][i - 1].stage[0]) || undefined} style={{ gridColumn: rounds.indexOf(fight.stage) + 1 }} onClick={() => onWatch(id, fight.at + READ_LATE)}>
                  {mark && <i data-tone={mark.tone} data-down={mark.size < 0 || undefined} style={{ '--size': Math.abs(mark.size) } as CSSProperties}>{mark.text && <b>{mark.text}</b>}</i>}
                </button>;
              })}
            </div>
          </section>;
        })}
      </div>
      {lens === 'health' && stages.length > 0 && <Stages stages={stages} />}
      {lens === 'items' && data && waited.length > 0 && <section className="habits-more" aria-labelledby="habits-waited">
        <h2 id="habits-waited">What sat out two fights in a row or more</h2>
        <ul className="habits-items">{waited.flatMap((w) => { const item = data.items.findIndex((i) => i.id === w.id); return item < 0 ? [] : [{ ...w, item }]; }).slice(0, ITEMS).map(({ id, item, fights: n, games: g }) => (
          <li key={id}><ItemIcon data={data} item={item} size={38} /><p><b>{data.items[item].name}</b>{many(n, 'fight')} in {many(g, 'game')}</p></li>
        ))}</ul>
      </section>}
    </div>
  );
}

function Carries({ game, data }: { game: RecordingMeta; data?: ExplorerData }) {
  if (!data || !game.match) return <small>{gameDate(game.startedAt)}</small>;
  return <span className="habits-carries" aria-hidden="true">{carriers(game.match.units).map((id) => { const unit = data.units.findIndex((u) => u.id === id); return unit >= 0 && <UnitIcon key={id} data={data} unit={unit} size={32} />; })}</span>;
}

/** Each stage as two bars: what it cost you, and what it cost the others. */
function Stages({ stages }: { stages: StageLoss[] }) {
  const mean = (s: StageLoss, who: 'you' | 'others') => s.games.reduce((sum, g) => sum + g[who], 0) / s.games.length;
  const most = Math.max(1, ...stages.flatMap((s) => [mean(s, 'you'), mean(s, 'others')]));
  const says = (s: StageLoss) => {
    const [more, less, of] = [costMore(s), costLess(s), s.games.length];
    if (!more && !less) return `About the same in ${of === 1 ? 'the one game' : `all ${of} games`}`;
    return `${[more && `More than the others in ${more}`, less && `${more ? 'less' : 'Less than the others'} in ${less}`].filter(Boolean).join(', ')} of ${many(of, 'game')}`;
  };
  return (
    <section className="habits-more" aria-labelledby="habits-stages">
      <h2 id="habits-stages">What a stage cost you, next to the others in the same lobbies</h2>
      <ul className="habits-stages">
        {stages.map((s) => <li key={s.stage}>
          <h3>Stage {s.stage}</h3>
          {(['you', 'others'] as const).map((who) => <p key={who} data-who={who}><span>{who === 'you' ? 'You' : 'Others'}</span><i style={{ '--size': mean(s, who) / most } as CSSProperties} /><b>{Math.round(mean(s, who))}</b></p>)}
          <small>{says(s)}</small>
        </li>)}
      </ul>
    </section>
  );
}
