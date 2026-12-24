import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { READER_VERSION, type CaptureState, type Encoder, type Filmstrip, type LinkedMatch, type Phase, type ReadUnits, type RosterUnit, type TestResult, type Timeline } from '../src/capture/api';
import type { Recording, RecordOptions } from './ffmpeg';
import { lookOf, nameRecording, readOf, settle, typical } from './names';
import { recordingId, type RecordingMeta, type RecordingStore } from './store';

export interface CaptureSettings {
  /** Riot ID as Name#TAG, and the PUUID it resolved to. */
  riotId?: string;
  puuid?: string;
  /** Start recording when a game starts. */
  autoRecord: boolean;
  /** Monitor index for Desktop Duplication: 0 is the primary display. */
  monitor: number;
  /** The encoder found to work on this machine. */
  encoder?: Encoder;
}

export interface Linker {
  account(riotId: string): Promise<{ puuid: string; riotId: string }>;
  find(puuid: string, recording: { start: number; end: number }): Promise<LinkedMatch | undefined>;
  /** The other players' last boards, for games linked before Hexline kept them. */
  lobby?(matchId: string, placement: number): Promise<LinkedMatch['lobby']>;
}

export interface CaptureDeps {
  /** Defined while a game is being played. TFT being open is not enough: its lobby is the same program. */
  findGame(): Promise<number | undefined>;
  record(options: RecordOptions): Recording;
  remux(input: string, output: string): Promise<boolean>;
  /** Length in seconds, for a recording that was cut off before its end was noted. */
  duration(video: string): Promise<number | undefined>;
  thumbnail(input: string, atSeconds: number, output: string): Promise<boolean>;
  filmstrip(input: string, seconds: number, signal: AbortSignal): Promise<Filmstrip | undefined>;
  meanLuma(image: string): Promise<number | undefined>;
  probeEncoder(): Promise<Encoder | undefined>;
  ffmpegVersion(): Promise<string | undefined>;
  readTimeline(video: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Timeline & { units?: ReadUnits; /** Why there are none. */ noUnits?: string }>;
  /** The name of a champion by Riot's id. */
  championOf?(id: string): string | undefined;
  /** A unit's picture, given where its health bar is. */
  unitPicture?(input: string, shown: { at: number; x: number; y: number }, signal: AbortSignal): Promise<Buffer | undefined>;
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
/** A recording that ends by itself this soon would do so again right away. */
const TOO_SHORT_MS = 30_000;
const RETRY_MS = 60_000;

/**
 * Records the game while it runs and links each recording to its Riot match.
 *
 *   watching ──game starts──▶ recording ──game ends───▶ saving ──▶ watching
 *                                                         └─▶ recording: linking ──▶ linked | unmatched
 *
 * Linking runs per recording in the background, so the next game can start
 * recording while the last one waits for Riot. A linked recording is then read
 * into a timeline, one at a time and never during a game.
 */
export class CaptureService extends EventEmitter {
  private settings: CaptureSettings = { autoRecord: true, monitor: 0 };
  private phase: Phase = 'starting';
  private gameRunning = false;
  /** Recording was stopped by hand during this game. */
  private skipping = false;
  /** Automatic recordings of this game that ended right after they started, and when to try again. */
  private failures = 0;
  private retryAt = 0;
  private current?: { meta: RecordingMeta; recording: Recording; stopping?: Promise<RecordingMeta> };
  private test?: TestResult;
  private ffmpeg?: string;
  private polling = false;
  private linking = false;
  private reading?: { id: string; progress: number; byHand: boolean; abort: AbortController };
  /** A recording that was being read by hand when a game started. It is read once the game is over. */
  private interrupted?: string;
  /** Pictures being cut from videos. */
  private readonly pictures = new Set<AbortController>();
  private strips = new Map<string, { abort: AbortController; job: Promise<Filmstrip | undefined> }>();
  private testing = false;
  private readonly inFlight = new Set<string>();
  /** Recordings whose files are being worked on. */
  private readonly finishing = new Map<string, Promise<void>>();
  /** Until the recording that was stopped is ready. */
  private stopping?: Promise<RecordingMeta>;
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
        await this.finalize(meta, 'Hexline stopped while this was recording.');
      } else if (meta.endedAt === meta.startedAt && existsSync(this.store.pathOf(meta.file))) {
        // Recovered by an earlier version, which left it without a length. No match fits in that.
        await this.noteEnd(meta);
        this.store.save(meta);
      }
    }
    this.phase = this.settings.autoRecord ? 'watching' : 'paused';
    this.changed();
  }

  /** Starts the process watcher and the linker. */
  run(): void {
    // Whatever goes wrong in one round, the next one tries again.
    const poll = () => void this.poll().catch(() => {});
    const link = () => void this.linkPending().then(() => this.readPending()).catch(() => {});
    this.timers.push(setInterval(poll, POLL_MS), setInterval(link, LINK_EVERY_MS));
    poll();
    link();
    void this.fillLobbies().catch(() => {});
  }

  async close(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    this.reading?.abort.abort();
    this.cancelStrips();
    await this.stop();
    await Promise.allSettled(this.finishing.values());
    for (let i = 0; i < 12 && !this.store.flush(); i += 1) await new Promise((resolve) => setTimeout(resolve, 250));
  }

  state(): CaptureState {
    const { puuid, ...settings } = this.settings;
    return {
      phase: this.phase,
      gameRunning: this.gameRunning,
      skipping: this.skipping,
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

  /** One look at the game: start when it starts, stop an automatic recording when it ends. */
  async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      this.store.flush();
      const running = (await this.deps.findGame()) !== undefined;
      if (running) this.cancelStrips();
      if (running !== this.gameRunning) {
        this.gameRunning = running;
        if (!running) { this.skipping = false; this.failures = 0; this.retryAt = 0; }
        this.changed();
      }
      // Decoding video competes with the game; reading starts over once the game is over.
      if (running && this.reading) {
        if (this.reading.byHand) this.interrupted = this.reading.id;
        this.reading.abort.abort();
      }
      if (running && !this.current && this.settings.autoRecord && this.phase === 'watching'
        && !this.skipping && this.now() >= this.retryAt) await this.start('auto');
      if (!running && this.current?.meta.trigger === 'auto') await this.stop();
      if (!running && this.interrupted) this.readPending();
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
    this.current = { meta, recording };
    this.phase = 'recording';
    this.store.save(meta);
    this.changed();
    void recording.done.then(async ({ stderr }) => {
      // ffmpeg exited without being asked: a crash, a lost display, or the disk filled.
      if (this.current?.meta === meta && !this.current.stopping) {
        this.current = undefined;
        meta.endedAt = this.now();
        if (trigger === 'auto' && meta.endedAt - startedAt < TOO_SHORT_MS) this.retryAt = meta.endedAt + RETRY_MS * 2 ** this.failures++;
        await this.finalize(meta, `Recording stopped unexpectedly: ${lastLine(stderr) || 'ffmpeg exited'}`);
      }
    });
    return meta;
  }

  async stop(): Promise<RecordingMeta | undefined> {
    const { current } = this;
    if (!current) return this.stopping;
    // Stopped by hand, or it would not be running: without this, the next look at the game would start another one.
    this.skipping = this.gameRunning;
    return current.stopping ??= this.stopping = (async () => {
      await current.recording.stop();
      this.current = undefined;
      current.meta.endedAt = this.now();
      await this.finalize(current.meta);
      return current.meta;
    })().finally(() => { this.stopping = undefined; });
  }

  /** Remux to MP4, take a thumbnail, and queue the link. */
  private async finalize(meta: RecordingMeta, note?: string): Promise<void> {
    this.phase = 'saving';
    try { await this.hold(meta.id, this.finish(meta, note)); }
    finally {
      this.phase = this.settings.autoRecord ? 'watching' : 'paused';
      this.changed();
    }
    if (meta.status === 'linking') void this.link(meta.id).catch(() => {});
  }

  /** Nothing is deleted, and Hexline does not close, while this goes on. */
  private async hold(id: string, work: Promise<void>): Promise<void> {
    this.finishing.set(id, work);
    try { await work; }
    finally { this.finishing.delete(id); }
  }

  /** Makes the MP4 of a recording that does not have one yet. */
  private async convert(meta: RecordingMeta): Promise<void> {
    if (!meta.file.endsWith('.mkv')) return;
    const mkv = this.store.pathOf(meta.file);
    const mp4 = meta.file.replace(/\.mkv$/, '.mp4');
    // Hexline can have stopped after making the MP4 and before noting it down.
    if (existsSync(mkv) ? await this.deps.remux(mkv, this.store.pathOf(mp4)) : existsSync(this.store.pathOf(mp4))) meta.file = mp4;
  }

  private async noteEnd(meta: RecordingMeta): Promise<void> {
    if (meta.endedAt && meta.endedAt > meta.startedAt) return;
    const video = this.store.pathOf(meta.file);
    const length = await this.deps.duration(video);
    // Without a length, the last time it was written to is when it stopped.
    meta.endedAt = length ? meta.startedAt + length * 1000 : Math.max(meta.startedAt, statSync(video).mtimeMs);
  }

  private async finish(meta: RecordingMeta, note?: string): Promise<void> {
    meta.status = 'saving';
    this.store.save(meta);
    this.changed();
    await this.convert(meta);
    const video = this.store.pathOf(meta.file);
    if (!existsSync(video)) {
      meta.status = 'failed';
      meta.note = note ?? 'No video was written.';
    } else {
      await this.noteEnd(meta);
      const seconds = (meta.endedAt! - meta.startedAt) / 1000;
      const thumb = `${meta.id}.jpg`;
      // Two minutes in is past the loading screen; short clips use their middle.
      if (await this.deps.thumbnail(video, Math.min(120, seconds / 2), this.store.pathOf(thumb))) meta.thumbnail = thumb;
      meta.status = 'linking';
      meta.linkAttempts = 0;
      meta.warning = note;
    }
    this.store.save(meta);
  }

  /** Retries every recording still waiting for its match; gives up after the link window. */
  async linkPending(): Promise<void> {
    if (this.linking) return;
    this.linking = true;
    try {
      for (const meta of this.store.list()) {
        // Whatever keeps one from being read or saved, the next round tries again.
        if (meta.status === 'linking') await this.link(meta.id).catch(() => {});
      }
    } finally {
      this.linking = false;
    }
  }

  /** Fetches the other boards of games that lack them. A failure changes nothing: it is tried again on the next start. */
  async fillLobbies(): Promise<void> {
    const { linker } = this.deps;
    if (!linker?.lobby) return;
    for (const { id, match } of this.store.list()) {
      if (!match || match.lobby) continue;
      try {
        const lobby = await linker.lobby(match.matchId, match.placement);
        const latest = this.store.get(id);
        if (lobby && latest?.match) this.changed(this.store.save({ ...latest, match: { ...latest.match, lobby } }));
      } catch { return; }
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
    Object.assign(meta, { read: latest.read, file: latest.file });
    this.changed(this.store.save(meta));
    return meta;
  }

  private cancelStrips(): void {
    for (const { abort } of this.strips.values()) abort.abort();
    for (const abort of this.pictures) abort.abort();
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
    if (!strip?.frames.length || signal.aborted || !this.store.has(meta.id)) return;
    this.store.saveFilmstrip(meta.id, strip);
    return strip;
  }

  /** Reads the newest linked recording not yet read by this version of the reader. Only linked ones: those are known to be TFT games. */
  private readPending(): void {
    if (this.reading || this.current || this.gameRunning) return;
    const again = this.interrupted;
    this.interrupted = undefined;
    if (again && this.store.has(again)) return void this.read(again, true).catch(() => {});
    const next = this.store.list().find((meta) => meta.status === 'linked'
      && (!meta.read || (meta.read.status === 'done' && meta.read.version !== READER_VERSION)));
    if (next) void this.read(next.id, false).catch(() => {});
  }

  /** Starts reading one recording by hand, linked or not, and again if it was read before. */
  startReading(id: string): { started: true } {
    if (this.reading) throw new Error('Another recording is being read. Try again when it finishes.');
    if (this.current?.meta.id === id) throw new Error('Stop the recording before reading it.');
    // A recording stopped by hand can be of the game still being played, and reviews are for finished ones.
    if (this.gameRunning) throw new Error('Reading starts once your game is over.');
    void this.read(id, true).catch(() => {});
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
      if (meta.file.endsWith('.mkv')) {
        // One that was cut off cannot be read before it is converted.
        await this.hold(id, this.convert(meta));
        const latest = this.store.get(id);
        if (latest) this.store.save({ ...latest, file: meta.file });
      }
      const { units, noUnits, ...timeline } = await this.deps.readTimeline(this.store.pathOf(meta.file), (progress) => {
        reading.progress = progress;
        this.changed();
      }, reading.abort.signal);
      let missing = noUnits;
      if (this.store.has(id)) {
        this.roster = undefined;
        this.store.saveTimeline(id, timeline);
        try { if (units) this.store.saveUnits(id, await settle(units, timeline.rounds, () => new Promise((resolve) => setImmediate(resolve)))); }
        catch (error) { missing = `Your units could not be saved: ${error instanceof Error ? error.message : String(error)}`; }
      }
      result = { status: 'done', version: READER_VERSION, ...(missing ? { noUnits: missing } : {}) };
    } catch (error) {
      if (!reading.abort.signal.aborted) result = { status: 'failed', note: error instanceof Error ? error.message : String(error) };
    }
    this.reading = undefined;
    try {
      const latest = this.store.get(id);
      if (latest && result) this.store.save({ ...latest, read: result });
    } finally { this.changed(); }
  }

  /** The last answer about units, so that their pictures need no new one. */
  private roster?: { id: string; until?: number; units?: RosterUnit[] };

  /** Nothing about your units runs during a game. This asks, as the last look at the game can be seconds old. */
  private async noGame(): Promise<void> {
    if (this.gameRunning || await this.deps.findGame() !== undefined) throw new Error('Your units show up again once your game is over.');
  }

  /**
   * Your units in a recording, with the names that are known. With `until`, only what had been seen by that second of the video.
   * Undefined when the recording has none, such as one too small to read them from.
   */
  async units(id: string, until?: number): Promise<RosterUnit[] | undefined> {
    const [read, timeline, meta] = [this.store.units(id), this.store.timeline(id), this.store.get(id)];
    if (!read || !timeline) {
      if (meta?.read?.status === 'done' && meta.read.noUnits) throw new Error(`${meta.read.noUnits} To try again, press Read video in Capture.`);
      return undefined;
    }
    await this.noGame();
    this.roster = undefined;
    const units = await nameRecording(this.store, id, (unit) => this.deps.championOf?.(unit), {
      until,
      rest: () => new Promise((resolve, reject) => setImmediate(() => (this.gameRunning ? reject(new Error('Your units show up again once your game is over.')) : resolve()))),
    });
    this.roster = { id, until, units };
    return units;
  }

  private async unitAt(id: string, round: string, hex: number, until?: number) {
    const [read, timeline] = [this.store.units(id), this.store.timeline(id)];
    const { roster } = this;
    const found = (roster?.id === id && roster.until === until ? roster.units : await this.units(id, until))?.find((u) => u.rounds.some(([r, h]) => h === hex && r === round));
    const unit = found && read && timeline && readOf(read, timeline.rounds, ...found.rounds[0], found.rounds.length);
    return unit && { unit, places: new Set(found.rounds.map((place) => place.join(' '))) };
  }

  /**
   * Names the unit that stood on this hex, says who it is not, or with neither takes your name for it back. Units that look
   * the same follow, in every game.
   */
  async nameUnit(id: string, round: string, hex: number, { name, not }: { name?: string; not?: string }): Promise<void> {
    await this.noGame();
    const at = await this.unitAt(id, round, hex);
    if (!at) throw new Error('No unit of yours was read there.');
    const { unit, places } = at;
    const kept = this.store.named().filter((n) => n.recording !== id || !places.has(`${n.round} ${n.hex}`) || (n.not && n.name !== name && n.name !== not));
    const said = { recording: id, round, hex, pictures: lookOf(unit) };
    this.roster = undefined;
    this.store.saveNamed([...kept, ...(name ? [{ name, ...said }] : not ? [{ name: not, not: true as const, ...said }] : [])]);
  }

  /** What the unit on this hex looks like, from the video. Undefined during a game and when the video is gone. */
  async unitPicture(id: string, round: string, hex: number, until?: number): Promise<string | undefined> {
    const meta = this.store.get(id);
    const abort = new AbortController();
    if (!meta || this.current || this.testing) return undefined;
    this.pictures.add(abort);
    try {
      await this.noGame();
      const at = await this.unitAt(id, round, hex, until);
      const shown = at && typical(at.unit, until);
      const jpeg = shown && !abort.signal.aborted ? await this.deps.unitPicture?.(this.store.pathOf(meta.file), shown, abort.signal) : undefined;
      return jpeg && `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    } catch (error) {
      // A game that starts while the units are being named stops that too.
      if (this.gameRunning) return undefined;
      throw error;
    } finally { this.pictures.delete(abort); }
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
      if (this.settings.autoRecord) this.skipping = false;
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
    if (this.finishing.has(id)) throw new Error('This recording is still being saved. Try again in a moment.');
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
