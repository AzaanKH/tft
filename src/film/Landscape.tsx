import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { RoundReading, Timeline } from '../capture/api';
import { stageOf } from './timeline';
import './landscape.css';

interface Point { x: number; hp?: number }

const height = (hp: number) => 100 - Math.max(0, Math.min(100, hp));
const short = (x: number) => Math.round(x * 10) / 10;

/** An SVG path through the known values: gaps stay gaps, and a line ends where its player is knocked out. */
export function healthPath(points: Point[]): string {
  let path = '';
  let last: { x: number; y: number } | undefined;
  for (const { x: exact, hp } of points) {
    if (hp === undefined) { last = undefined; continue; }
    const [x, y] = [short(exact), height(hp)];
    const middle = last && short((last.x + x) / 2);
    // "h0" makes a dot of a value with a gap on both sides.
    path += last ? `C${middle} ${last.y} ${middle} ${y} ${x} ${y}` : `M${x} ${y}h0`;
    last = { x, y };
    if (hp <= 0) break;
  }
  return path;
}

/**
 * The area under a health path. It reaches past an edge only when the health there was read,
 * as the game had not started or was over. Unread rounds stay empty.
 */
export function groundPath(path: string, startRead: boolean, endRead: boolean): string {
  return path.replace(/M([\d.]+) ([\d.]+)[^M]*/g, (part, x: string, y: string, at: number) =>
    `${part}${endRead && at + part.length === path.length ? 'H1100' : ''}V300H${startRead && !at ? -100 : x}V${y}Z`);
}

const LABEL = 34;

/** The rounds with room for their name: the selected one and the start of each stage before any other. */
export function roomyLabels(rounds: RoundReading[], centres: number[], selected?: number): number[] {
  const starts = rounds.flatMap((r, i) => (i === 0 || stageOf(rounds[i - 1]) !== stageOf(r) ? [i] : []));
  const kept: number[] = [];
  for (const i of [...(selected === undefined ? [] : [selected]), ...starts, ...rounds.keys()]) {
    if (kept.every((k) => Math.abs(centres[k] - centres[i]) >= LABEL + (k === selected ? 8 : 0))) kept.push(i);
  }
  return kept.sort((a, b) => a - b);
}

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1400);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return [box, width] as const;
}

/**
 * Everyone's health over a game, in the video's own time. Yours is the ground
 * and the only line that stands out. A value sits at the end of its round.
 */
export function Landscape({ timeline: { rounds, lobby = [] }, from, to, selected, lit, onSelect, children }: {
  timeline: Timeline;
  /** The seconds of the video at the left and right edge. */
  from: number;
  to: number;
  /** The round with the marker. */
  selected?: number;
  /** The seat whose line stands out too. */
  lit?: number;
  /** Makes the names of the rounds pick them. */
  onSelect?: (index: number) => void;
  children?: ReactNode;
}) {
  const [box, width] = useWidth();
  const share = (second: number) => Math.max(0, Math.min(1, (second - from) / (to - from)));
  const line = (hp: (index: number) => number | undefined) => healthPath(rounds.map((r, i) => ({ x: share(r.end) * 1000, hp: hp(i) })));
  const yours = healthPath([{ x: share(rounds[0].start) * 1000, hp: rounds[0].hpStart }, ...rounds.map((r) => ({ x: share(r.end) * 1000, hp: r.hpEnd }))]);
  const ground = groundPath(yours, rounds[0].hpStart !== undefined, rounds.at(-1)!.hpEnd !== undefined);
  const centres = rounds.map((r) => Math.max(14, Math.min(width - 14, share((r.start + r.end) / 2) * width)));
  const marker = selected === undefined ? undefined : rounds[selected];

  return (
    <div className="land" ref={box}>
      <div className="land-lines" aria-hidden="true">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
          <path className="land-ground" d={ground} />
          {lobby.map((p, i) => <path key={i} data-lit={lit === i + 1 || undefined} d={line((k) => p.rounds[k]?.hp)} />)}
          <path className="land-you" d={yours} />
        </svg>
        {marker?.hpEnd !== undefined && <i className="land-marker" style={{ left: `${share(marker.end) * 100}%`, top: `${height(marker.hpEnd)}%` }} />}
      </div>
      <div className="land-labels" aria-hidden="true">
        {roomyLabels(rounds, centres, selected).map((i) => <span key={rounds[i].stage} data-selected={i === selected || undefined} style={{ left: centres[i] }} onClick={onSelect && (() => onSelect(i))}>{rounds[i].stage}</span>)}
      </div>
      {children}
    </div>
  );
}

/** Which other player's line stands out: the one pointed at, or else the one picked. */
export function useLit() {
  const [pointed, point] = useState<number>();
  const [picked, setPicked] = useState<number>();
  return { lit: pointed ?? picked, picked, point, pick: (seat: number) => setPicked(picked === seat ? undefined : seat) };
}
export type Lit = ReturnType<typeof useLit>;
