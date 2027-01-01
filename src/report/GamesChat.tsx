import { useState } from 'react';
import { Play, X } from 'lucide-react';
import { ALL_GAMES, READ_LATE, type RecordingMeta } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ordinal } from '../explorer/parts';
import { Answer } from '../film/ChatText';
import { ChatPanel } from '../film/ChatPanel';
import { gameDate, gameTitle } from '../film/GameBar';
import { clock } from '../film/timeline';
import { useChat } from '../film/useChat';
import type { Lens, Played } from './habits';

/** What the chart showed, whether the conversation was open and what was being written: all still there after a look at a round in Film room. */
export const left = { lens: 'health' as Lens, open: false, draft: '', patch: undefined as string | undefined };

export const ABOUT: Record<Lens, string> = {
  health: 'What did the rounds that cost me the most have in common?',
  items: 'Which components could I have used sooner?',
  gold: 'What did I do with my gold after level 8?',
  level: 'When was I behind on level, and was that a choice?',
};

/** "[[2026-01-02_03-04-05 4-2]]" or, for a moment, "[[2026-01-02_03-04-05 20:17]]". */
const LINK = /\[\[([^[\]]*)\]\]/;
/** One that is still being written. */
const UNFINISHED = /\[\[[^[\]]*\]?$|\[$/;

/** Talking about what your games have in common. Rounds in the answers open their own game. */
export function GamesChat({ games, played, starter, data, onWatch, onClose }: {
  games: RecordingMeta[]; played: Played[]; starter: string; data?: ExplorerData;
  onWatch: (recording: string, second: number) => void; onClose: () => void;
}) {
  const review = useChat(ALL_GAMES);
  const [draft, setDraft] = useState(left.draft);
  const write = (text: string) => { left.draft = text; setDraft(text); };
  const ask = async (text: string) => { if (await review.send(text) && left.draft === text) write(''); };

  const round = (inside: string, key: number) => {
    const [, id, stage, minutes, seconds] = /^\s*([\d_-]{19})\s+(?:(\d-\d)|(\d{1,3}):([0-5]\d))/.exec(inside) ?? [];
    const label = stage ?? (minutes ? `${minutes}:${seconds}` : inside.replace(/[\d_-]{19}\s*/, ''));
    const rounds = played.find((g) => g.id === id)?.timeline.rounds;
    const game = games.find((g) => g.id === id);
    const at = stage ? rounds?.find((r) => r.stage === stage) : undefined;
    const second = stage ? at && (at.board ? at.board.at + READ_LATE : at.start) : Number(minutes) * 60 + Number(seconds);
    // The game may have been deleted since.
    if (!rounds || !game || second === undefined || second < rounds[0].start || second > rounds.at(-1)!.end) return label;
    const title = `${gameTitle(game.match, data)}, ${gameDate(game.startedAt)}`;
    return <button key={key} type="button" className="moment" title={title} aria-label={`Watch ${stage ?? clock(second)} of ${title}`} onClick={() => onWatch(id, second)}>
      <Play size={9} fill="currentColor" aria-hidden="true" />{label}{game.match && `, ${ordinal(game.match.placement)}`}
    </button>;
  };
  const link = (part: string) => part.split(LINK).map((piece, i) => (i % 2 ? round(piece, i) : piece));

  return (
    <aside className="habits-talk" aria-label="Talk about your games" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <header><h2>Review with AI</h2><button type="button" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></button></header>
      <ChatPanel review={review} about="your last games"
        intro="It compares your games round by round, looks at the videos, and asks what you were thinking. Rounds in its answers open that game."
        starters={['What keeps happening in my games?', starter, 'What do I already do well?']}
        lessons={review.lessons} body={(text, lesson) => <Answer text={text.replace(UNFINISHED, '')} link={link} lesson={lesson} />}
        draft={draft} onDraft={write} onAsk={ask} onRetry={() => void review.retry()}
        place={`Your last ${played.length} games`} placeholder="Ask about your games, or say what you were trying to do" />
    </aside>
  );
}
