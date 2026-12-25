import type { RoundReading } from '../capture/api';
import { ChatPanel } from './ChatPanel';
import { ChatText, Moment } from './ChatText';
import { clock } from './timeline';
import { useChat } from './useChat';

interface Props {
  recording: string;
  rounds: RoundReading[];
  round: RoundReading;
  time: number;
  onSeek: (second: number) => void;
  /** Kept by the page, so that it survives a look at the rounds and other buttons can start a message. */
  draft: string;
  /** Other messages the player began wait: for the rounds they could mention to be shown again, or for room in the box. */
  aside?: 'rounds' | 'room';
  onDraft: (text: string) => void;
  /** Called when a message goes out. What it returns is called once it has arrived. */
  onSending: (text: string) => () => void;
  /** The rest of the game, from this second on, is hidden. */
  hiddenFrom?: number;
  /** Earlier talk that can give away what is hidden is shown, because the player asked for it. */
  uncovered: boolean;
  onUncover: () => void;
  /** The first words of a message about this round. */
  opening: string;
}

/** Going over the game with an AI, beside its video. */
export function ReviewChat({ recording, rounds, round, time, onSeek, draft, aside, onDraft, onSending, hiddenFrom, uncovered, onUncover, opening }: Props) {
  const review = useChat(recording);
  const { chat, lessons, send, retry } = review;
  const range: [number, number] = [rounds[0].start, hiddenFrom ?? rounds.at(-1)!.end];
  const messages = chat?.messages ?? [];
  // An exchange from before the rest was hidden can give it away, and so can a lesson from this game.
  const spoils = hiddenFrom === undefined || uncovered ? -1 : messages.findLastIndex((m) => m.from === 'player' && (m.uncovered || (m.hiddenFrom ?? Infinity) > hiddenFrom));
  const next = messages.findIndex((m, i) => i > spoils && m.from === 'player');

  const ask = async (text: string) => {
    const arrived = onSending(text);
    if (await send(text, Math.round(time), hiddenFrom, uncovered || undefined)) arrived();
  };
  /** Where it looked, short of what is hidden. */
  const lookedAt = (seconds: number[] = []) => {
    const shown = seconds.filter((s) => hiddenFrom === undefined || s <= hiddenFrom);
    return shown.length > 0 && (
      <details className="chat-looked">
        <summary>Looked at {shown.length} {shown.length === 1 ? 'moment' : 'moments'} of the video</summary>
        {shown.map((s) => <Moment key={s} second={s} time={time} onSeek={onSeek} />)}
      </details>
    );
  };

  return <ChatPanel review={review} about="this game"
    intro="It looks at the video, asks what you were thinking, and says what it would keep or change. Times in its answers move the video."
    starters={hiddenFrom === undefined ? ['Which rounds should we talk about?', opening, 'What did I do well this game?'] : [opening]}
    lessons={hiddenFrom === undefined || uncovered ? lessons : lessons.filter((l) => l.recording !== recording)}
    from={spoils < 0 ? 0 : next < 0 ? messages.length : next}
    covered={spoils >= 0 && (
      <div className="chat-covered">
        <p>You already talked about this game, and that can give away what is still hidden.</p>
        <button type="button" className="chat-again" onClick={onUncover}>Show it anyway</button>
      </div>
    )}
    body={(text, lesson) => <ChatText text={text} range={range} time={time} onSeek={onSeek} lesson={lesson} />}
    sentAt={({ second }) => second !== undefined && <Moment second={second} time={time} onSeek={onSeek} />} lookedAt={lookedAt}
    draft={draft} onDraft={onDraft} onAsk={ask} onRetry={() => void retry(hiddenFrom)}
    notice={aside && (aside === 'room' ? 'Another message you started is kept. It comes back once this box is empty.' : 'The message you started is kept. It comes back once everything you could see then is showing again.')}
    place={`At ${clock(time)}, round ${round.stage}`} placeholder="Say what you were thinking, or ask about this moment" />;
}
