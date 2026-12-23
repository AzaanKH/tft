import { useEffect, useState } from 'react';
import type { Filmstrip, Timeline } from '../capture/api';
import { Landscape } from './Landscape';
import { clock, roundAt, stageOf } from './timeline';
import './seek.css';

/** Small frames spread over the whole video. Fetched once nothing is being recorded, because making them takes the graphics card. */
export function useFrames(recording: string, busy: boolean): Filmstrip | undefined {
  const [strip, setStrip] = useState<Filmstrip>();
  useEffect(() => {
    if (busy || strip) return;
    const controller = new AbortController();
    fetch(`/api/recordings/${recording}/filmstrip`, { signal: controller.signal })
      .then(async (r) => r.ok ? r.json() : undefined)
      .then((result?: Filmstrip) => { if (!controller.signal.aborted && Array.isArray(result?.frames)) setStrip(result); })
      .catch(() => { /* The landscape also works without previews. */ });
    return () => controller.abort();
  }, [recording, busy, strip]);
  return strip;
}

/** The health landscape as the video's seek bar, with the video's frames above it if wanted. */
export function SeekBar({ timeline, time, duration, cut, showFrames, strip, lit, onSeek, onRound, onDrag, onTogglePlay }: {
  timeline: Timeline;
  time: number;
  duration: number;
  /** The bar ends here instead, and says nothing about how much more there is. */
  cut?: number;
  showFrames: boolean;
  /** Missing until the frames are ready. */
  strip?: Filmstrip;
  lit?: number;
  onSeek: (second: number) => void;
  /** Goes to a round by its start. */
  onRound: (start: number) => void;
  onDrag: (dragging: boolean) => void;
  onTogglePlay: () => void;
}) {
  const { rounds } = timeline;
  /** The second pointed at, on the bar as it was then. */
  const [pointed, setPointed] = useState<{ second: number; end: number }>();
  const end = cut ?? duration;
  const position = (value: number) => `${Math.max(0, Math.min(100, value / end * 100))}%`;
  const hover = pointed?.end === end ? pointed.second : undefined;
  const index = rounds.indexOf(roundAt(rounds, time));
  // Each frame is from the middle of its interval.
  const frames = strip?.frames.filter((_f, i) => cut === undefined || (i + .5) * strip.every <= cut) ?? [];
  /** The last one stands for what is left of the video. */
  const lastShare = strip && cut === undefined ? Math.max(.1, duration / strip.every - (frames.length - 1)) : undefined;

  return (
    <div className="seek">
      <div className="seek-inner">
        {showFrames && (
          <div className="frames" aria-hidden="true">
            {frames.length ? frames.map((frame, i) => <img key={i} src={frame} alt="" draggable={false} style={i === frames.length - 1 ? { flexGrow: lastShare } : undefined} />) : <p>{strip ? 'No frames this early in the game.' : 'Frames show up here once they are ready.'}</p>}
            {rounds.map((r, i) => <i key={r.stage} style={{ left: position(r.start) }} data-stage={!i || stageOf(rounds[i - 1]) !== stageOf(r) || undefined} />)}
          </div>
        )}
        <Landscape timeline={timeline} from={0} to={end} selected={index} lit={lit} />
        <div className="playhead" style={{ left: position(time) }} />
        {hover !== undefined && <span className="seek-hover" style={{ left: `clamp(48px, ${position(hover)}, 100% - 48px)` }}>{roundAt(rounds, hover).stage} at {clock(hover)}</span>}
        <input type="range" min={0} max={end} step={1} value={time}
          aria-label="Seek in recording" aria-valuetext={`${clock(time)}${cut === undefined ? ` of ${clock(duration)}` : ''}, round ${rounds[index].stage}`}
          onChange={(e) => onSeek(e.currentTarget.valueAsNumber)}
          onKeyDown={(e) => {
            const to = e.key === 'PageUp' ? index + 1 : e.key === 'PageDown' ? index - 1 : undefined;
            if (to === undefined && e.key !== ' ') return;
            e.preventDefault();
            if (to === undefined) onTogglePlay();
            else if (rounds[to]) onRound(rounds[to].start);
          }}
          onPointerDown={() => onDrag(true)} onPointerUp={() => onDrag(false)} onPointerCancel={() => onDrag(false)}
          onPointerMove={(e) => {
            const { left, width } = e.currentTarget.getBoundingClientRect();
            // The second a press here would open: whole ones, and the thumb is a pixel wide.
            setPointed({ second: Math.max(0, Math.min(end, Math.round(end * (e.clientX - left - .5) / (width - 1)))), end });
          }}
          onPointerLeave={() => setPointed(undefined)} />
      </div>
    </div>
  );
}
