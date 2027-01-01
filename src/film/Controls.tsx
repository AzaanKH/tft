import { useEffect, useState, type RefObject } from 'react';
import { Maximize, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import type { RoundReading } from '../capture/api';
import { RoundSelect } from './RoundSelect';
import { clock } from './timeline';

const SPEEDS = [0.5, 1, 1.5, 2, 4];

/** Plays the video and moves it from round to round. */
export function Controls({ video, still, rounds, round, time, duration, playing, later = [], onSeek, onLater, onTogglePlay }: {
  video: RefObject<HTMLVideoElement | null>;
  /** There are only pictures, which nobody can play. */
  still?: boolean;
  rounds: RoundReading[];
  round: RoundReading;
  time: number;
  /** Missing while the length of the game is hidden. */
  duration?: number;
  playing: boolean;
  /** Rounds that can be picked although it is hidden whether the game had them. */
  later?: string[];
  onLater?: (stage: string) => void;
  onSeek: (second: number) => void;
  onTogglePlay: () => void;
}) {
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    // The browser's own controls, in full screen, change these too. So the video holds them and these follow it.
    const player = video.current;
    if (!player) return;
    const read = () => { setVolume(player.volume); setMuted(player.muted); setSpeed(player.playbackRate); };
    player.addEventListener('volumechange', read);
    player.addEventListener('ratechange', read);
    return () => { player.removeEventListener('volumechange', read); player.removeEventListener('ratechange', read); };
  }, [video]);
  const sound = (to: number) => { if (video.current) { video.current.volume = to; video.current.muted = false; } };
  const index = rounds.indexOf(round);
  const silent = muted || volume === 0;
  const step = (by: number) => () => onSeek(rounds[index + by].start);

  return (
    <div className="controls" role="group" aria-label="Playback">
      <button aria-label="Previous round" title="Previous round" disabled={index === 0} onClick={step(-1)}><SkipBack size={19} /></button>
      {!still && <button aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={onTogglePlay}>{playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}</button>}
      <button aria-label="Next round" title="Next round" disabled={index === rounds.length - 1} onClick={step(1)}><SkipForward size={19} /></button>
      <span className="controls-time">{clock(time)}{duration !== undefined && <> <span>/ {clock(duration)}</span></>}</span>
      <RoundSelect rounds={[...rounds, ...later.map((stage) => ({ stage }))]} value={round.stage}
        onChange={(i) => { if (i! < rounds.length) onSeek(rounds[i!].start); else onLater?.(later[i! - rounds.length]); }} />
      {!still && <><span className="controls-volume">
        <button aria-label={silent ? 'Unmute' : 'Mute'} title={silent ? 'Unmute' : 'Mute'} onClick={() => {
          if (silent) sound(volume || 1);
          else if (video.current) video.current.muted = true;
        }}>{silent ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        <span><input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => sound(e.currentTarget.valueAsNumber)} /></span>
      </span>
      <select aria-label="Speed" value={speed} onChange={(e) => { if (video.current) video.current.playbackRate = Number(e.target.value); }}>
        {[...new Set([...SPEEDS, speed])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}×</option>)}
      </select>
      <button aria-label="Full screen" title="Full screen" onClick={() => void video.current?.requestFullscreen()}><Maximize size={18} /></button></>}
    </div>
  );
}

/** Whether something fills the screen. The video then needs the browser's own controls. */
export function useFullscreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const check = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', check);
    return () => document.removeEventListener('fullscreenchange', check);
  }, []);
  return full;
}
