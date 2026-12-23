import type { CapturedSession } from './sessionRecorder';

export interface SessionVideo {
  path?: string;
  /** Wall-clock time of the first recorded frame, as reported by the recorder. */
  startEpochMs?: number;
  durationMs?: number;
  error?: string;
}

export interface SessionManifest {
  schemaVersion: 1;
  id: string;
  createdAt: number;
  gameId: number;
  status: 'recording' | 'complete' | 'incomplete';
  session: CapturedSession;
  video?: SessionVideo;
  health: {
    requestedFeatures: string[];
    gepErrors: string[];
    notes: string[];
  };
}

/** Position in the video of an event captured at wall-clock time `at`. */
export function videoOffsetMs(manifest: SessionManifest, at: number): number | undefined {
  const start = manifest.video?.startEpochMs;
  if (!start) return undefined;
  const offset = at - start;
  if (offset < 0) return 0;
  const duration = manifest.video?.durationMs;
  return duration ? Math.min(offset, duration) : offset;
}
