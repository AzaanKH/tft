import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Check, Square, X } from 'lucide-react';
import { CHAT_APP_NAME, type ChatAppId, type ChatMessage, type Lesson } from '../capture/api';
import type { useChat } from './useChat';
import './chat.css';

const PROVIDER: Record<ChatAppId, string> = { 'claude-code': 'Anthropic', codex: 'OpenAI' };
const PLAN: Record<ChatAppId, string> = { 'claude-code': 'Claude', codex: 'ChatGPT' };

interface Props {
  review: ReturnType<typeof useChat>;
  /** What it is about: "this game". */
  about: string;
  /** What to expect, and messages to start with. */
  intro: string;
  starters: string[];
  /** Which of the saved lessons to list. */
  lessons: Lesson[];
  /** The first message to show, and what stands in for those before it. */
  from?: number;
  covered?: ReactNode;
  /** Turns the text of an answer into paragraphs. */
  body: (text: string, lesson: (text: string) => ReactNode) => ReactNode;
  /** Where a message was sent from, and which moments an answer looked at. */
  sentAt?: (message: ChatMessage) => ReactNode;
  lookedAt?: (seconds?: number[]) => ReactNode;
  draft: string;
  onDraft: (text: string) => void;
  onAsk: (text: string) => Promise<void>;
  onRetry: () => void;
  /** Said above the box, and in the row below it. */
  notice?: string;
  place: string;
  placeholder: string;
}

/** A conversation with an AI: what was said, the lessons kept from it, and the box to write in. */
export function ChatPanel({ review, about, intro, starters, lessons, from = 0, covered, body, sentAt, lookedAt, draft, onDraft, onAsk, onRetry, notice, place, placeholder }: Props) {
  const { chat, apps, app, lessons: saved, error, findApps, pick, stop, clear, addLesson, removeLesson } = review;
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [clearing, setClearing] = useState(false);
  const answering = chat?.answering;
  const billed = apps?.find((a) => a.id === app)?.billed;
  const messages = chat?.messages ?? [];
  const waiting = !answering && from < messages.length && messages.at(-1)?.from === 'player';

  // Follow the conversation, unless the player has scrolled up to read.
  useEffect(() => {
    if (log.current && atEnd.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length, answering?.text, answering?.doing, chat?.problem]);

  const ask = (text: string) => {
    if (!app || answering || chat?.unsaved || !text.trim()) return;
    atEnd.current = true;
    void onAsk(text);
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
            <h2>Go over {about} with {CHAT_APP_NAME[app]}</h2>
            <p>{intro}</p>
            {starters.map((text) => text.trim()).map((text) => (
              <button type="button" key={text} onClick={() => ask(text)}>{text}</button>
            ))}
            <p className="chat-small">{!billed && <>Uses your own {CHAT_APP_NAME[app]} sign-in and counts toward that plan's limits. </>}The frames it looks at go to {PROVIDER[app]} with everything on your screen, such as other players' names or a Discord overlay.</p>
          </div>
        )}

        {covered}
        {messages.slice(from).map((message, i) => (message.from === 'player' ? (
          <div className="chat-you" key={i}>
            <p>{message.text}</p>
            {sentAt?.(message)}
          </div>
        ) : (
          <div className="chat-ai" key={i}>
            {body(message.text, lesson)}
            {lookedAt?.(message.looked)}
            {message.stopped && <p className="chat-small">This answer was cut short.</p>}
          </div>
        )))}

        {answering && from < messages.length && (
          <div className="chat-ai" aria-busy="true">
            {body(answering.text, lesson)}
            {lookedAt?.(answering.looked)}
            <p className="chat-doing"><i aria-hidden="true" />{answering.doing}</p>
          </div>
        )}
        {chat?.problem && <p className="chat-problem" role="alert">{chat.problem}</p>}
        {error && <p className="chat-problem" role="alert">{error}</p>}
        {waiting && app && <button type="button" className="chat-again" onClick={onRetry}>Ask {CHAT_APP_NAME[app]} again</button>}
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
        <form className="chat-write" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
          {notice && <p className="chat-small">{notice}</p>}
          {billed && <p className="chat-small">{CHAT_APP_NAME[app]} doesn't seem to run on a {PLAN[app]} plan here, so answers may cost money. An API key does that, for example.</p>}
          <textarea
            id="chat-draft"
            aria-label="Message"
            placeholder={placeholder}
            rows={3}
            maxLength={4000}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              ask(draft);
            }}
          />
          <div>
            <span>{place}</span>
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
