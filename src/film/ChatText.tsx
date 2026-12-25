import type { ReactNode } from 'react';
import { Play } from 'lucide-react';
import { clock } from './timeline';

/** Moves the video, and lights up while the video is there. */
export function Moment({ second, time, onSeek }: { second: number; time: number; onSeek: (second: number) => void }) {
  return (
    <button type="button" className="moment" aria-label={`Go to ${clock(second)}`} aria-current={Math.abs(time - second) < 2 ? 'true' : undefined} onClick={() => onSeek(second)}>
      <Play size={9} fill="currentColor" aria-hidden="true" />{clock(second)}
    </button>
  );
}

type Block = { kind: 'p' | 'ul' | 'ol'; lines: string[] } | { kind: 'lesson'; text: string };

const LESSON = /^[\s*\-_]*Lesson:[\s*_]*(.+?)[\s*_]*$/i;

/** Splits an answer into paragraphs, lists and lessons: the little Markdown the AI is asked to keep to. */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  for (const line of text.split('\n')) {
    if (!line.trim()) { open = false; continue; }
    const lesson = LESSON.exec(line);
    if (lesson) {
      blocks.push({ kind: 'lesson', text: lesson[1] });
      open = false;
      continue;
    }
    const item = /^\s*(?:([-*•])|\d+[.)])\s+(.*)$/.exec(line);
    const kind = item ? (item[1] ? 'ul' : 'ol') : 'p';
    const content = item ? item[2] : line.trim().replace(/^#+\s+(.*)$/, '**$1**');
    const last = blocks.at(-1);
    // A blank line between two items of a list does not end the list.
    if (last && last.kind === kind && (open || kind !== 'p')) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
    open = true;
  }
  return blocks;
}

/** An answer. `link` turns what can be opened in a piece of it into buttons. */
export function Answer({ text, link, lesson }: { text: string; link: (part: string) => ReactNode; lesson: (text: string) => ReactNode }) {
  const inline = (line: string) => line.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{link(part)}</strong> : <span key={i}>{link(part)}</span>));

  return blocksOf(text).map((block, i) => {
    if (block.kind === 'lesson') return <div key={i}>{lesson(block.text)}</div>;
    if (block.kind === 'p') return <p key={i}>{inline(block.lines.join(' '))}</p>;
    const List = block.kind;
    return <List key={i}>{block.lines.map((line, j) => <li key={j}>{inline(line)}</li>)}</List>;
  });
}

/** An answer about one game, with every time that lies in it made into a link. */
export function ChatText({ text, range: [first, last], time, onSeek, lesson }: {
  text: string; range: [first: number, last: number]; time: number; onSeek: (second: number) => void; lesson: (text: string) => ReactNode;
}) {
  const moments = (part: string) => part.split(/\b(\d{1,3}:[0-5]\d)\b/).map((piece, i) => {
    if (i % 2 === 0) return piece;
    const [minutes, seconds] = piece.split(':').map(Number);
    const second = minutes * 60 + seconds;
    return second >= first && second <= last ? <Moment key={i} second={second} time={time} onSeek={onSeek} /> : piece;
  });
  return <Answer text={text} link={moments} lesson={lesson} />;
}
