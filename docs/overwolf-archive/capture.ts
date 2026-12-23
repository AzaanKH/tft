import {
  REQUIRED_FEATURES,
  TFT_GAME_ID,
  TFT_PBE_GAME_ID,
  TftSessionRecorder,
  type GepInfoUpdate,
} from '../src/overwolf/sessionRecorder';
import type { SessionManifest, SessionVideo } from '../src/overwolf/manifest';
import type { SessionStore } from './sessionStore';

// Structural slices of the ow-electron gep/recorder packages, so the controller
// can be driven by fakes in tests.
type Listener = (...args: any[]) => void;

export interface GepLike {
  on(eventName: string, listener: Listener): unknown;
  setRequiredFeatures(gameId: number, features: string[] | undefined): Promise<void>;
}

export interface RecorderStopArgs {
  filePath?: string;
  error?: string;
  hasError?: boolean;
  duration?: number;
  startTimeEpoch?: number;
}

export interface RecorderLike {
  on(eventName: string, listener: Listener): unknown;
  registerGames(filter: { gamesIds?: number[] }): Promise<void>;
  createSettingsBuilder(options?: { includeDefaultAudioSources?: boolean }): Promise<{
    addGameSource(settings: { gameProcess: string | number; captureCursor?: boolean }): unknown;
    build(): unknown;
  }>;
  startRecording(
    options: { filePath: string; autoShutdownOnGameExit?: boolean },
    settings?: unknown,
    listener?: (args: RecorderStopArgs) => void,
  ): Promise<void>;
  stopRecording(): Promise<void>;
}

export interface CaptureStatus {
  state: 'idle' | 'capturing' | 'finalizing';
  sessionId?: string;
  stage?: string;
  recording: boolean;
  problems: string[];
}

export interface CaptureDeps {
  store: SessionStore;
  log: (message: string, extra?: unknown) => void;
  onStatus?: (status: CaptureStatus) => void;
  onSessionSaved?: (manifest: SessionManifest) => void;
  now?: () => number;
  stopTimeoutMs?: number;
}

const TFT_IDS = new Set([TFT_GAME_ID, TFT_PBE_GAME_ID]);
const LEAGUE_GAME_ID = 5426;
const GAME_PROCESS = 'League of Legends.exe';

interface ActiveCapture {
  manifest: SessionManifest;
  recorder: TftSessionRecorder;
  recording: boolean;
  recordingStopped: Promise<void>;
  resolveStopped: () => void;
  finalizing: boolean;
}

export class CaptureController {
  private gep?: GepLike;
  private recorder?: RecorderLike;
  private gamePid?: number;
  private active?: ActiveCapture;
  private readonly now: () => number;

  constructor(private readonly deps: CaptureDeps) {
    this.now = deps.now ?? Date.now;
  }

  attachGep(gep: GepLike) {
    this.gep = gep;
    gep.on('game-detected', (event: { enable: () => void }, gameId: number) => {
      if (!TFT_IDS.has(gameId)) return;
      event.enable();
      void this.begin(gameId);
    });
    gep.on('new-info-update', (_e: unknown, gameId: number, data: GepInfoUpdate) => {
      if (!TFT_IDS.has(gameId)) return;
      this.active?.recorder.ingestInfo(data, this.now());
    });
    gep.on('new-game-event', (_e: unknown, gameId: number, data: { key: string; value: unknown }) => {
      if (!TFT_IDS.has(gameId) || !this.active) return;
      this.active.recorder.ingestEvents({ name: data.key, data: data.value }, this.now());
      if (data.key === 'round_end') this.checkpoint();
      if (data.key === 'match_end') void this.finalize('complete');
      this.emitStatus();
    });
    gep.on('game-exit', (_e: unknown, gameId: number) => {
      if (TFT_IDS.has(gameId)) void this.finalize('incomplete');
    });
    gep.on('elevated-privileges-required', (_e: unknown, gameId: number) => {
      if (TFT_IDS.has(gameId)) this.problem('Game runs as administrator; Hexline must too for events to arrive.');
    });
    gep.on('error', (_e: unknown, gameId: number, error: string) => {
      this.deps.log('gep error', { gameId, error });
      this.active?.manifest.health.gepErrors.push(String(error));
      this.emitStatus();
    });
  }

  attachRecorder(recorder: RecorderLike) {
    this.recorder = recorder;
    recorder.on('game-launched', (info: { id: number; processInfo?: { pid?: number } }) => {
      if (info.id === LEAGUE_GAME_ID || TFT_IDS.has(info.id)) this.gamePid = info.processInfo?.pid;
    });
    recorder.on('game-exit', () => {
      this.gamePid = undefined;
    });
    recorder
      .registerGames({ gamesIds: [LEAGUE_GAME_ID, ...TFT_IDS] })
      .catch((error) => this.deps.log('recorder.registerGames failed', String(error)));
  }

  status(): CaptureStatus {
    const active = this.active;
    if (!active) return { state: 'idle', recording: false, problems: [] };
    return {
      state: active.finalizing ? 'finalizing' : 'capturing',
      sessionId: active.manifest.id,
      stage: active.recorder.session.rounds.at(-1)?.stage,
      recording: active.recording,
      problems: [...active.manifest.health.notes, ...active.manifest.health.gepErrors],
    };
  }

  private async begin(gameId: number) {
    if (this.active) return;
    const startedAt = this.now();
    let resolveStopped = () => {};
    const recordingStopped = new Promise<void>((resolve) => { resolveStopped = resolve; });
    const active: ActiveCapture = {
      manifest: {
        schemaVersion: 1,
        id: new Date(startedAt).toISOString().replace(/[:.]/g, '-'),
        createdAt: startedAt,
        gameId,
        status: 'recording',
        session: undefined as never,
        health: { requestedFeatures: [...REQUIRED_FEATURES], gepErrors: [], notes: [] },
      },
      recorder: new TftSessionRecorder(startedAt),
      recording: false,
      recordingStopped,
      resolveStopped,
      finalizing: false,
    };
    this.active = active;
    this.deps.log('capture started', { id: active.manifest.id, gameId });

    try {
      await this.gep?.setRequiredFeatures(gameId, [...REQUIRED_FEATURES]);
    } catch (error) {
      this.problem(`Could not request game event features: ${String(error)}`);
    }
    await this.startRecording(active);
    this.checkpoint();
    this.emitStatus();
  }

  private async startRecording(active: ActiveCapture) {
    if (!this.recorder) {
      this.problem('Recorder package is not ready; this match has no video.');
      active.resolveStopped();
      return;
    }
    try {
      const builder = await this.recorder.createSettingsBuilder({ includeDefaultAudioSources: true });
      builder.addGameSource({ gameProcess: this.gamePid ?? GAME_PROCESS, captureCursor: true });
      await this.recorder.startRecording(
        { filePath: this.deps.store.videoBasePath(active.manifest.id), autoShutdownOnGameExit: true },
        builder.build(),
        (args) => this.onRecordingStopped(active, args),
      );
      active.recording = true;
      // Replaced by the recorder's own start time when it stops.
      active.manifest.video = { startEpochMs: this.now() };
    } catch (error) {
      this.problem(`Recording failed to start: ${String(error)}`);
      active.resolveStopped();
    }
  }

  private onRecordingStopped(active: ActiveCapture, args: RecorderStopArgs) {
    const video: SessionVideo = {
      path: args.filePath,
      startEpochMs: args.startTimeEpoch || active.manifest.video?.startEpochMs,
      durationMs: args.duration,
    };
    if (args.hasError || args.error) video.error = args.error ?? 'Recording stopped with an error';
    active.manifest.video = video;
    active.recording = false;
    active.resolveStopped();
    this.deps.log('recording stopped', video);
  }

  private async finalize(status: 'complete' | 'incomplete') {
    const active = this.active;
    if (!active || active.finalizing) return;
    active.finalizing = true;
    this.emitStatus();

    if (active.recording) {
      this.recorder?.stopRecording().catch((error) => this.deps.log('stopRecording failed', String(error)));
      const timedOut = await Promise.race([
        active.recordingStopped.then(() => false),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), this.deps.stopTimeoutMs ?? 20_000)),
      ]);
      if (timedOut) {
        active.manifest.video = { ...active.manifest.video, error: 'Recorder did not confirm the stop' };
      }
    }

    active.manifest.status = active.recorder.session.endedAt ? 'complete' : status;
    this.write(active);
    this.active = undefined;
    this.deps.log('capture saved', { id: active.manifest.id, status: active.manifest.status });
    this.deps.onSessionSaved?.(active.manifest);
    this.emitStatus();
  }

  /** Persist progress so a crash mid-match keeps every finished round. */
  private checkpoint() {
    if (this.active && !this.active.finalizing) this.write(this.active);
  }

  private write(active: ActiveCapture) {
    active.manifest.session = active.recorder.export();
    try {
      this.deps.store.write(active.manifest);
    } catch (error) {
      this.deps.log('session write failed', String(error));
    }
  }

  private problem(note: string) {
    this.deps.log(note);
    this.active?.manifest.health.notes.push(note);
    this.emitStatus();
  }

  private emitStatus() {
    this.deps.onStatus?.(this.status());
  }
}
