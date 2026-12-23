import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { READER_VERSION, type CaptureState, type Encoder, type Filmstrip, type LinkedMatch, type Phase, type TestResult, type Timeline } from '../src/capture/api';
import type { Recording, RecordOptions } from './ffmpeg';
import { recordingId, type RecordingMeta, type RecordingStore } from './store';

export interface CaptureSettings {
  /** Riot ID as Name#TAG, and the PUUID it resolved to. */
  riotId?: string;
  puuid?: string;
  /** Start recording when the game process appears. */
  autoRecord: boolean;
  /** Monitor index for Desktop Duplication: 0 is the primary display. */
  monitor: number;
  /** The encoder found to work on this machine. */
  encoder?: Encoder;
}

export interface Linker {
  account(riotId: string): Promise<{ puuid: string; riotId: string }>;
  find(puuid: string, recording: { start: number; end: number }): Promise<LinkedMatch | undefined>;
}

export interface CaptureDeps {
  findGame(): Promise<number | undefined>;
  record(options: RecordOptions): Recording;
  remux(input: string, output: string): Promise<boolean>;
  thumbnail(input: string, atSeconds: number, output: string): Promise<boolean>;
  filmstrip(input: string, seconds: number, signal: AbortSignal): Promise<Filmstrip | undefined>;
  meanLuma(image: string): Promise<number | undefined>;
  probeEncoder(): Promise<Encoder | undefined>;
  ffmpegVersion(): Promise<string | undefined>;
  readTimeline(video: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Timeline>;
  /** Undefined when there is no Riot key: recordings are kept but not linked. */
  linker?: Linker;
  /** Why there is no linker, for the setup checklist. */
  linkerProblem?: string;
  now?: () => number;
}

/** Riot publishes a TFT match only once the whole lobby has finished, which can be long after you are out. */
export const LINK_WINDOW_MS = 60 * 60_000;
export const LINK_EVERY_MS = 60_000;
export const POLL_MS = 3_000;
const TEST_SECONDS = 3;

/**
 * Records the game while it runs and links each recording to its Riot match.
 *
 *   watching ──game starts──▶ recording ──game exits──▶ saving ──▶ watching
 *                                                         └─▶ recording: linking ──▶ linked | unmatched
 *
 * Linking runs per recording in the background, so the next game can start
 * recording while the last one waits for Riot. A linked recording is then read
 * into a timeline, one at a time and only while the game is closed.
 */
export class CaptureService extends EventEmitter {
  private settings: CaptureSettings = { autoRecord: true, monitor: 0 };
  private phase: Phase = 'starting';
  private gameRunning = false;
  private current?: { meta: RecordingMeta; recording: Recording; stopping: boolean };
  private test?: TestResult;
  private ffmpeg?: string;
  private polling = false;
  private linking = false;
  private reading?: { id: string; progress: number; byHand: boolean; abort: AbortController };
  private strips = new Map<string, { abort: AbortController; job: Promise<Filmstrip | undefined> }>();
  private testing = false;
  private readonly inFlight = new Set<string>();
  private timers: NodeJS.Timeout[] = [];
  private readonly now: () => number;

  constructor(private readonly store: RecordingStore, private readonly deps: CaptureDeps, private readonly settingsFile?: string) {
    super();
    this.now = deps.now ?? Date.now;
    if (settingsFile && existsSync(settingsFile)) {
      try {
        this.settings = { ...this.settings, ...JSON.parse(readFileSync(settingsFile, 'utf8')) };
      } catch { /* a broken settings file falls back to defaults */ }
    }
  }

  /** Checks ffmpeg and the encoder, recovers recordings interrupted by a crash, then starts watching. */
  async init(): Promise<void> {
    this.ffmpeg = await this.deps.ffmpegVersion();
    if (this.ffmpeg && !this.settings.encoder) {
      this.settings.encoder = await this.deps.probeEncoder();
      this.persist();
    }
    for (const meta of this.store.list()) {
      if (meta.status === 'recording' || meta.status === 'saving') {
        meta.endedAt ??= meta.startedAt;
        await this.finalize(meta, 'Hexline stopped while this was recording.');
      }
    }
    this.phase = this.settings.autoRecord ? 'watching' : 'paused';
    this.changed();
  }

  /** Starts the process watcher and the linker. */
  run(): void {
    this.timers.push(setInterval(() => void this.poll(), POLL_MS));
    this.timers.push(setInterval(() => void this.linkPending().then(() => this.readPending()), LINK_EVERY_MS));
    void this.poll();
    void this.linkPending().then(() => this.readPending());
  }

  async close(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    this.reading?.abort.abort();
    this.cancelStrips();
    if (this.current) await this.stop();
  }

  state(): CaptureState {
    const { puuid, ...settings } = this.settings;
    return {
      phase: this.phase,
      gameRunning: this.gameRunning,
      current: this.current?.meta,
      reading: this.reading && { id: this.reading.id, progress: this.reading.progress },
      settings: { ...settings, linked: Boolean(puuid) },
      checks: { ffmpeg: this.ffmpeg, encoder: this.settings.encoder, riotKey: Boolean(this.deps.linker), riotKeyProblem: this.deps.linkerProblem },
      test: this.test,
    };
  }

  recordings(): RecordingMeta[] {
    return this.store.list();
  }

  /** One look at the process list: start when the game appears, stop an automatic recording when it exits. */
  async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const running = (await this.deps.findGame()) !== undefined;
      if (running) this.cancelStrips();
      if (running !== this.gameRunning) {
        this.gameRunning = running;
        this.changed();
      }
      // Decoding video competes with the game; an automatic read starts over once the game closes.
      if (running && this.reading && !this.reading.byHand) this.reading.abort.abort();
      if (running && !this.current && this.settings.autoRecord && this.phase === 'watching') await this.start('auto');
      if (!running && this.current?.meta.trigger === 'auto') await this.stop();
    } finally {
      this.polling = false;
    }
  }

  async start(trigger: 'auto' | 'manual' = 'manual'): Promise<RecordingMeta> {
    if (this.current) return this.current.meta;
    const encoder = this.settings.encoder;
    if (!this.ffmpeg || !encoder) throw new Error('ffmpeg is not ready: install it or run the test recording first.');
    const startedAt = this.now();
    const id = recordingId(startedAt);
    const meta: RecordingMeta = {
      id, file: `${id}.mkv`, startedAt, encoder, monitor: this.settings.monitor, trigger, status: 'recording',
    };
    this.cancelStrips();
    const recording = this.deps.record({ encoder, monitor: this.settings.monitor, output: this.store.pathOf(meta.file) });
    this.current = { meta, recording, stopping: false };
    this.phase = 'recording';
    this.store.save(meta);
    this.changed();
    void recording.done.then(async ({ stderr }) => {
      // ffmpeg exited without being asked: a crash, a lost display, or the disk filled.
      if (this.current?.meta === meta && !this.current.stopping) {
        this.current = undefined;
        meta.endedAt = this.now();
        await this.finalize(meta, `Recording stopped unexpectedly: ${lastLine(stderr) || 'ffmpeg exited'}`);
      }
    });
    return meta;
  }

  async stop(): Promise<RecordingMeta | undefined> {
    const current = this.current;
    if (!current || current.stopping) return current?.meta;
    current.stopping = true;
    await current.recording.stop();
    this.current = undefined;
    current.meta.endedAt = this.now();
    await this.finalize(current.meta);
    return current.meta;
  }

  /** Remux to MP4, take a thumbnail, and queue the link. */
  private async finalize(meta: RecordingMeta, note?: string): Promise<void> {
    this.phase = 'saving';
    meta.status = 'saving';
    this.store.save(meta);
    this.changed();
    const mkv = this.store.pathOf(meta.file);
    if (meta.file.endsWith('.mkv') && existsSync(mkv)) {
      const mp4 = meta.file.replace(/\.mkv$/, '.mp4');
      if (await this.deps.remux(mkv, this.store.pathOf(mp4))) meta.file = mp4;
    }
    const video = this.store.pathOf(meta.file);
    if (!existsSync(video)) {
      meta.status = 'failed';
      meta.note = note ?? 'No video was written.';
    } else {
      const seconds = ((meta.endedAt ?? meta.startedAt) - meta.startedAt) / 1000;
      const thumb = `${meta.id}.jpg`;
      // Two minutes in is past the loading screen; short clips use their middle.
      if (await this.deps.thumbnail(video, Math.min(120, seconds / 2), this.store.pathOf(thumb))) meta.thumbnail = thumb;
      meta.status = 'linking';
      meta.linkAttempts = 0;
      meta.warning = note;
    }
    this.store.save(meta);
    this.phase = this.settings.autoRecord ? 'watching' : 'paused';
    this.changed();
    if (meta.status === 'linking') void this.link(meta.id);
  }

  /** Retries every recording still waiting for its match; gives up after the link window. */
  async linkPending(): Promise<void> {
    if (this.linking) return;
    this.linking = true;
    try {
      for (const meta of this.store.list()) {
        if (meta.status === 'linking') await this.link(meta.id);
      }
    } finally {
      this.linking = false;
    }
  }

  /**
   * Looks for this recording's match once. By hand (`force`) it also retries
   * recordings that were given up on.
   */
  async link(id: string, force = false): Promise<RecordingMeta | undefined> {
    if (this.inFlight.has(id)) return this.store.get(id);
    this.inFlight.add(id);
    try {
      return await this.linkOnce(id, force);
    } finally {
      this.inFlight.delete(id);
      this.readPending();
    }
  }

  private async linkOnce(id: string, force: boolean): Promise<RecordingMeta | undefined> {
    const meta = this.store.get(id);
    if (!meta || (meta.status !== 'linking' && !(force && meta.status === 'unmatched'))) return meta;
    const { linker } = this.deps;
    if (!linker || !this.settings.puuid) {
      meta.status = 'unmatched';
      meta.note = !linker ? `${this.deps.linkerProblem ?? 'No Riot key.'} The video is kept; press Link once it is set.`
        : 'Add your Riot ID to link recordings to matches. The video is kept; press Link after.';
      this.changed(this.store.save(meta));
      return meta;
    }
    const end = meta.endedAt ?? this.now();
    meta.linkAttempts = (meta.linkAttempts ?? 0) + 1;
    try {
      const match = await linker.find(this.settings.puuid, { start: meta.startedAt, end });
      if (match) {
        meta.status = 'linked';
        meta.match = match;
        meta.note = undefined;
      } else if (force || this.now() - end > LINK_WINDOW_MS) {
        meta.status = 'unmatched';
        meta.note = 'Riot has no TFT match of yours that overlaps this recording: it may have been League, a lobby, or a test.';
      } else {
        meta.status = 'linking';
        meta.note = 'Waiting for Riot to publish the match. It appears once the whole lobby has finished.';
      }
    } catch (error) {
      meta.note = error instanceof Error ? error.message : String(error);
      if (force || this.now() - end > LINK_WINDOW_MS) meta.status = 'unmatched';
    }
    // Riot can take a while to answer: the recording may have been read or deleted meanwhile.
    const latest = this.store.get(id);
    if (!latest) return undefined;
    meta.read = latest.read;
    this.changed(this.store.save(meta));
    return meta;
  }

  private cancelStrips(): void {
    for (const { abort } of this.strips.values()) abort.abort();
  }

  /** Cached frames are safe to serve even when decoding would compete with the game. */
  async filmstrip(meta: RecordingMeta): Promise<Filmstrip | undefined> {
    const { id } = meta;
    if (meta.read?.status !== 'done' || meta.status === 'recording' || meta.status === 'saving') return;
    const cached = this.store.filmstrip(id);
    if (cached) return cached;
    if (this.current || this.testing || this.gameRunning || this.phase === 'starting') return;
    const existing = this.strips.get(id);
    if (existing) return existing.job;

    const abort = new AbortController();
    const job = this.makeFilmstrip(meta, abort.signal).finally(() => this.strips.delete(id));
    this.strips.set(id, { abort, job });
    return job;
  }

  private async makeFilmstrip(meta: RecordingMeta, signal: AbortSignal) {
    // The first request can arrive before the process watcher's first poll.
    if (await this.deps.findGame() !== undefined || signal.aborted) return;
    const elapsed = ((meta.endedAt ?? 0) - meta.startedAt) / 1000;
    const seconds = elapsed > 0 ? elapsed : this.store.timeline(meta.id)?.rounds.at(-1)?.end;
    if (!seconds) return;
    const strip = await this.deps.filmstrip(this.store.pathOf(meta.file), seconds, signal);
    if (!strip?.frames.length || signal.aborted || !this.store.get(meta.id)) return;
    this.store.saveFilmstrip(meta.id, strip);
    return strip;
  }

  /** Reads the newest linked recording not yet read by this version of the reader. Only linked ones: those are known to be TFT games. */
  private readPending(): void {
    if (this.reading || this.current || this.gameRunning) return;
    const next = this.store.list().find((meta) => meta.status === 'linked'
      && (!meta.read || (meta.read.status === 'done' && meta.read.version !== READER_VERSION)));
    if (next) void this.read(next.id, false);
  }

  /** Starts reading one recording by hand, linked or not, and again if it was read before. */
  startReading(id: string): { started: true } {
    if (this.reading) throw new Error('Another recording is being read. Try again when it finishes.');
    if (this.current?.meta.id === id) throw new Error('Stop the recording before reading it.');
    // A recording stopped by hand can be of the game still being played, and reviews are for finished ones.
    if (this.gameRunning) throw new Error('Reading starts once the game is closed.');
    void this.read(id, true);
    return { started: true };
  }

  private async read(id: string, byHand: boolean): Promise<void> {
    const meta = this.store.get(id);
    if (!meta) return;
    const reading = { id, progress: 0, byHand, abort: new AbortController() };
    this.reading = reading;
    this.changed();
    let result: RecordingMeta['read'];
    try {
      const timeline = await this.deps.readTimeline(this.store.pathOf(meta.file), (progress) => {
        reading.progress = progress;
        this.changed();
      }, reading.abort.signal);
      if (this.store.get(id)) this.store.saveTimeline(id, timeline);
      result = { status: 'done', version: READER_VERSION };
    } catch (error) {
      if (!reading.abort.signal.aborted) result = { status: 'failed', note: error instanceof Error ? error.message : String(error) };
    }
    this.reading = undefined;
    const latest = this.store.get(id);
    if (latest && result) this.store.save({ ...latest, read: result });
    this.changed();
  }

  async updateSettings(update: Partial<Pick<CaptureSettings, 'riotId' | 'autoRecord' | 'monitor'>>): Promise<CaptureState> {
    if (update.riotId !== undefined) {
      const riotId = update.riotId.trim();
      if (!riotId) {
        this.settings.riotId = undefined;
        this.settings.puuid = undefined;
      } else {
        if (!/^[^#]{1,32}#[^#]{2,8}$/.test(riotId)) throw new Error('Use your Riot ID as Name#TAG.');
        if (!this.deps.linker) throw new Error(this.deps.linkerProblem ?? 'No Riot key.');
        const account = await this.deps.linker.account(riotId);
        this.settings.riotId = account.riotId;
        this.settings.puuid = account.puuid;
      }
    }
    if (update.monitor !== undefined) {
      if (!Number.isInteger(update.monitor) || update.monitor < 0 || update.monitor > 8) throw new Error('Monitor must be 0 to 8.');
      this.settings.monitor = update.monitor;
    }
    if (update.autoRecord !== undefined) {
      this.settings.autoRecord = Boolean(update.autoRecord);
      if (this.phase === 'watching' || this.phase === 'paused') this.phase = this.settings.autoRecord ? 'watching' : 'paused';
    }
    this.persist();
    this.changed();
    return this.state();
  }

  /**
   * Records a few seconds with the current monitor and encoder and checks
   * that the captured frame is not black.
   * Tries the encoders again first if none worked.
   */
  async testRecording(): Promise<TestResult> {
    if (this.current) throw new Error('Stop the current recording first.');
    this.ffmpeg ??= await this.deps.ffmpegVersion();
    if (!this.ffmpeg) return this.setTest({ ok: false, message: 'ffmpeg was not found. Install it and make sure "ffmpeg" runs in a terminal, or set FFMPEG_PATH.' });
    if (!this.settings.encoder) {
      this.settings.encoder = await this.deps.probeEncoder();
      this.persist();
    }
    const encoder = this.settings.encoder;
    if (!encoder) return this.setTest({ ok: false, message: 'No encoder could record this screen. Check the monitor number.' });
    const clip = this.store.pathOf('_test.mkv');
    const frame = this.store.pathOf('_test.jpg');
    rmSync(frame, { force: true });
    this.cancelStrips();
    this.testing = true;
    const { code, stderr } = await this.deps.record({ encoder, monitor: this.settings.monitor, output: clip, seconds: TEST_SECONDS })
      .done.finally(() => { this.testing = false; });
    if (code !== 0) return this.setTest({ ok: false, encoder, message: `Recording failed: ${lastLine(stderr) || `ffmpeg exited with ${code}`}` });
    const grabbed = await this.deps.thumbnail(clip, TEST_SECONDS / 2, frame);
    rmSync(clip, { force: true });
    const brightness = grabbed ? await this.deps.meanLuma(frame) : undefined;
    if (brightness !== undefined && brightness < 8) {
      return this.setTest({ ok: false, encoder, brightness, message: 'The capture is black. Try another monitor number, or run the game borderless.' });
    }
    return this.setTest({ ok: true, encoder, brightness, message: `Recorded ${TEST_SECONDS} seconds of monitor ${this.settings.monitor}.` });
  }

  remove(id: string): boolean {
    if (this.current?.meta.id === id) throw new Error('Stop the recording before deleting it.');
    if (this.reading?.id === id) this.reading.abort.abort();
    this.strips.get(id)?.abort.abort();
    const removed = this.store.remove(id);
    if (removed) this.changed();
    return removed;
  }

  private setTest(result: Omit<TestResult, 'at'>): TestResult {
    this.test = { at: this.now(), ...result };
    this.changed();
    return this.test;
  }

  private persist(): void {
    if (!this.settingsFile) return;
    mkdirSync(path.dirname(this.settingsFile), { recursive: true });
    writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2));
  }

  private changed(_?: unknown): void {
    this.emit('change');
  }
}

function lastLine(text: string): string {
  return text.trim().split(/\r?\n/).at(-1)?.slice(0, 300) ?? '';
}
