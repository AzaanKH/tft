import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Square, X } from 'lucide-react';
import { CHAT_APP_NAME, type ChatAppId, type RoundReading } from '../capture/api';
import { ChatText, Moment } from './ChatText';
import { clock } from './timeline';
import { useChat } from './useChat';
import './chat.css';

const PROVIDER: Record<ChatAppId, string> = { 'claude-code': 'Anthropic', codex: 'OpenAI' };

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
  const { chat, apps, app, lessons: saved, error, findApps, pick, send, retry, stop, clear, addLesson, removeLesson } = useChat(recording);
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [clearing, setClearing] = useState(false);
  const range: [number, number] = [rounds[0].start, hiddenFrom ?? rounds.at(-1)!.end];
  const answering = chat?.answering;
  const messages = chat?.messages ?? [];
  // An exchange from before the rest was hidden can give it away, and so can a lesson from this game.
  const spoils = hiddenFrom === undefined || uncovered ? -1 : messages.findLastIndex((m) => m.from === 'player' && (m.uncovered || (m.hiddenFrom ?? Infinity) > hiddenFrom));
  const next = messages.findIndex((m, i) => i > spoils && m.from === 'player');
  const from = spoils < 0 ? 0 : next < 0 ? messages.length : next;
  const lessons = hiddenFrom === undefined || uncovered ? saved : saved.filter((l) => l.recording !== recording);
  const waiting = !answering && from < messages.length && messages.at(-1)?.from === 'player';

  // Follow the conversation, unless the player has scrolled up to read.
  useEffect(() => {
    if (log.current && atEnd.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length, answering?.text, answering?.doing, chat?.problem]);

  const ask = async (text: string) => {
    if (!app || answering || chat?.unsaved || !text.trim()) return;
    atEnd.current = true;
    const arrived = onSending(text);
    if (await send(text, Math.round(time), hiddenFrom, uncovered || undefined)) arrived();
  };

  const lesson = (text: string) => {
    const kept = saved.some((l) => l.text === text);
    return (
      <div className="chat-lesson">
        <p><b>Lesson</b> {text}</p>
        <button type="button" disabled={kept} onClick={() => void addLesson(text)}>{kept ? <><Check size={14} /> Saved</> : 'Save lesson'}</button>
      </div>
    );
  };
  const looked = (seconds: number[]) => (
    <details className="chat-looked">
      <summary>Looked at {seconds.length} {seconds.length === 1 ? 'moment' : 'moments'} of the video</summary>
      {seconds.map((s) => <Moment key={s} second={s} time={time} onSeek={onSeek} />)}
    </details>
  );
  /** Where it looked, short of what is hidden. */
  const shownMoments = (seconds: number[] = []) => {
    const shown = seconds.filter((s) => hiddenFrom === undefined || s <= hiddenFrom);
    return shown.length > 0 && looked(shown);
  };
  const body = (text: string) => <ChatText text={text} range={range} time={time} onSeek={onSeek} lesson={lesson} />;

  return (
    <>
      <div className="chat-log" ref={log} role="log" aria-label="Review" tabIndex={0}
        onScroll={({ currentTarget: el }) => { atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {lessons.length > 0 && (
          <details className="chat-lessons">
            <summary>Your lessons ({lessons.length})</summary>
            <ul>{lessons.map((l) => (
              <li key={l.id}><span>{l.text}</span><button type="button" aria-label={`Remove lesson: ${l.text}`} onClick={() => void removeLesson(l.id)}><X size={14} /></button></li>
            ))}</ul>
          </details>
        )}

        {chat && !messages.length && app && (
          <div className="chat-start">
            <h2>Go over this game with {CHAT_APP_NAME[app]}</h2>
            <p>It looks at the video, asks what you were thinking, and says what it would keep or change. Times in its answers move the video.</p>
            {(hiddenFrom === undefined ? ['Which rounds should we talk about?', opening, 'What did I do well this game?'] : [opening]).map((text) => text.trim()).map((text) => (
              <button type="button" key={text} onClick={() => void ask(text)}>{text}</button>
            ))}
            <p className="chat-small">Uses the account you're signed in to in {CHAT_APP_NAME[app]} and counts toward that plan's limits. The frames it looks at go to {PROVIDER[app]}, including other players' names.</p>
          </div>
        )}

        {spoils >= 0 && (
          <div className="chat-covered">
            <p>You already talked about this game, and that can give away what is still hidden.</p>
            <button type="button" className="chat-again" onClick={onUncover}>Show it anyway</button>
          </div>
        )}
        {messages.slice(from).map((message, i) => (message.from === 'player' ? (
          <div className="chat-you" key={i}>
            {message.second !== undefined && <Moment second={message.second} time={time} onSeek={onSeek} />}
            <p>{message.text}</p>
          </div>
        ) : (
          <div className="chat-ai" key={i}>
            {body(message.text)}
            {shownMoments(message.looked)}
            {message.stopped && <p className="chat-small">This answer was cut short.</p>}
          </div>
        )))}

        {answering && from < messages.length && (
          <div className="chat-ai" aria-busy="true">
            {body(answering.text)}
            {shownMoments(answering.looked)}
            <p className="chat-doing"><i aria-hidden="true" />{answering.doing}</p>
          </div>
        )}
        {chat?.problem && <p className="chat-problem" role="alert">{chat.problem}</p>}
        {error && <p className="chat-problem" role="alert">{error}</p>}
        {waiting && app && <button type="button" className="chat-again" onClick={() => void retry(hiddenFrom)}>Ask {CHAT_APP_NAME[app]} again</button>}
        {messages.length > 0 && !answering && (clearing ? (
          <p className="chat-clear">Delete this conversation? Saved lessons stay. <button type="button" onClick={() => { setClearing(false); void clear(); }}>Delete</button> <button type="button" onClick={() => setClearing(false)}>Keep it</button></p>
        ) : <p className="chat-clear"><button type="button" onClick={() => setClearing(true)}>Start over</button></p>)}
      </div>

      {!apps && !error && <p className="chat-none" role="status">Looking for your AI apps…</p>}
      {apps && !app && (
        <div className="chat-none">
          <p>Hexline chats through Claude Code or Codex, using the account you already have there.</p>
          <ul>{apps.map((a) => <li key={a.id}><strong>{CHAT_APP_NAME[a.id]}</strong> {a.problem}</li>)}</ul>
          <button type="button" className="chat-again" onClick={() => void findApps()}>Check again</button>
        </div>
      )}
      {app && (
        <form className="chat-write" onSubmit={(e) => { e.preventDefault(); void ask(draft); }}>
          {aside && <p className="chat-small">{aside === 'room' ? 'Another message you started is kept. It comes back once this box is empty.' : 'The message you started is kept. It comes back once everything you could see then is showing again.'}</p>}
          <textarea
            id="chat-draft"
            aria-label="Message"
            placeholder="Say what you were thinking, or ask about this moment"
            rows={3}
            maxLength={4000}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void ask(draft);
            }}
          />
          <div>
            <span>At {clock(time)}, round {round.stage}</span>
            <select aria-label="Answered by" value={app} disabled={Boolean(answering)} onChange={(e) => pick(e.target.value as ChatAppId)}>
              {apps!.map((a) => <option key={a.id} value={a.id} disabled={Boolean(a.problem)}>{CHAT_APP_NAME[a.id]}{a.problem ? ' (not ready)' : ''}</option>)}
            </select>
            {answering
              ? <button type="button" aria-label="Stop" title="Stop" onClick={() => void stop()}><Square size={13} fill="currentColor" /></button>
              : <button type="submit" aria-label="Send" title="Send" disabled={!draft.trim() || chat?.unsaved}><ArrowUp size={17} /></button>}
          </div>
        </form>
      )}
    </>
  );
}
