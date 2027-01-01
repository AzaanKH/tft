import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BACKUP_FILE, BEFORE, fileOf, Saved, type Kind } from './db';
import { areAnswers, type QuickAnswers, ALL_GAMES, areNotes, CHAT_APP_NAME, type ChatAppId, type ChatMessage, type Correction, FIGHT_REASONS, type FightReview, type Filmstrip, type Focus, type GameFacts, type Lesson, type NamedUnit, type ReadUnits, type RecordingMeta, type RoundNotes, type Timeline } from '../src/capture/api';

export type { RecordingMeta, RecordingStatus } from '../src/capture/api';

/** Ids are timestamps, which sort by time and are safe as file names. */
export function recordingId(at: number): string {
  return new Date(at).toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

const ID = /^[0-9_-]{19}$/;

/** A review conversation as kept on disk. */
export interface SavedChat {
  messages: ChatMessage[];
  /** The AI app's own copy of the conversation, which it can continue. */
  session?: { app: ChatAppId; id: string };
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const maybe = (x: unknown, valid: (x: unknown) => boolean) => x === undefined || valid(x);
const isSecond = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const isTrue = (x: unknown) => x === true;
const isApp = (x: unknown) => typeof x === 'string' && Object.hasOwn(CHAT_APP_NAME, x);
/** Strict about what decides who said something and what it may give away. */
const isMessage = (m: unknown) => isObject(m) && (m.from === 'player' || isApp(m.from)) && typeof m.text === 'string' &&
  maybe(m.second, isSecond) && maybe(m.hiddenFrom, isSecond) && maybe(m.uncovered, isTrue) && maybe(m.stopped, isTrue) &&
  maybe(m.looked, (l) => Array.isArray(l) && l.every(isSecond));
const isChat = (x: unknown): x is SavedChat => isObject(x) && Array.isArray(x.messages) && x.messages.every(isMessage) &&
  maybe(x.session, (s) => isObject(s) && isApp(s.app) && typeof s.id === 'string');
const areNamed = (x: unknown): x is NamedUnit[] => Array.isArray(x) && x.every((n) => isObject(n) && ['name', 'recording', 'round'].every((key) => typeof n[key] === 'string')
  && typeof n.hex === 'number' && maybe(n.not, isTrue) && Array.isArray(n.pictures) && n.pictures.length > 0 && n.pictures.every((p) => typeof p === 'string'));
const areLessons = (x: unknown): x is Lesson[] => Array.isArray(x) &&
  x.every((l) => isObject(l) && [l.id, l.text, l.recording].every((part) => typeof part === 'string'));

const isText = (x: unknown): x is string => typeof x === 'string';
const areCorrections = (x: unknown): x is Correction[] => Array.isArray(x) && x.every((c) => isObject(c) && [c.id, c.text, c.recording].every(isText) && typeof c.always === 'boolean'
  && [c.claim, c.stage, c.pattern].every((part) => maybe(part, isText)));
const areFacts = (x: unknown): x is GameFacts => isObject(x) && maybe(x.plan, isText) && maybe(x.augments, (a) => Array.isArray(a) && a.every(isText));
const isFocus = (x: unknown): x is Focus => isObject(x) && isText(x.rule) && isText(x.since) && maybe(x.pattern, isText) && maybe(x.stage, isText)
  && maybe(x.said, (said) => isObject(said) && Object.values(said).every((kept) => typeof kept === 'boolean'));
const areFights = (x: unknown): x is Record<string, FightReview> => isObject(x) && Object.values(x).every((f) => isObject(f) && isText(f.why) && Array.isArray(f.enemy)
  && f.enemy.every((u) => isObject(u) && isText(u.name) && Array.isArray(u.items)) && FIGHT_REASONS.some((r) => r === f.reason) && typeof f.second === 'number');

const roundsOf = (timeline?: Timeline) => timeline?.rounds.map((r) => `${r.stage} ${r.start} ${r.board?.at ?? ''}`).join();

/** Something else, such as a virus scanner, has the file open in a way that keeps others out. */
const inUse = (error: unknown) => ['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '');
const blocked = (file: string) => new Error(`Another program is using ${path.basename(file)} in your recordings folder.`);

/** A video or picture. Nothing happens when it is not there. */
function removeFile(file: string): void {
  try { rmSync(file, { force: true }); }
  catch (error) { throw inUse(error) ? blocked(file) : error; }
}

/** Videos and pictures are files in the recordings folder. Everything else is in the database beside them. */
export class RecordingStore {
  /** When each saved note was written. Only requests that cross need it, so it is not kept on disk. */
  private written = new Map<string, number>();
  /** Details of recordings that could not be written yet. Newer than what is on disk. */
  private pending = new Map<string, RecordingMeta>();

  private readonly saved: Saved;
  /** The games as they were read last, for the moment another program keeps the database to itself. */
  private known: RecordingMeta[] = [];

  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    this.saved = new Saved(dir);
  }

  /** Once at the start, before anything is saved. Throws when the database is damaged. */
  check(): void { this.saved.check(); }

  close(): void { this.saved.close(); }

  /** Reads something saved. What cannot be read is not the same as nothing, or the next save would replace all of it. */
  own<T>(kind: Kind, game: string, what: string, valid: (x: unknown) => x is T): T | undefined {
    const json = this.saved.read(kind, game);
    if (json === undefined) return undefined;
    try {
      const found: unknown = JSON.parse(json);
      if (valid(found)) return found;
    } catch { /* not even JSON */ }
    throw new Error(`${what} could not be read, so Hexline left it as it is.`);
  }

  saveOwn(kind: Kind, game: string, content: object): void { this.saved.write(kind, game, JSON.stringify(content)); }

  removeOwn(kind: Kind, game: string): void { this.saved.remove(kind, game); }

  pathOf(file: string): string {
    return path.join(this.dir, path.basename(file));
  }

  has(id: string): boolean {
    return this.pending.has(id) || ID.test(id) && this.saved.has('game', id);
  }

  /** Throws when there is one that cannot be read, which must not pass for a deleted one. */
  get(id: string): RecordingMeta | undefined {
    const pending = this.pending.get(id);
    if (pending) return { ...pending };
    return ID.test(id) ? this.own('game', id, 'This recording', (x): x is RecordingMeta => isObject(x)) : undefined;
  }

  /** Never fails: what cannot be written now counts already and waits for `flush`, so that the next game does not. */
  save(meta: RecordingMeta): RecordingMeta {
    const video = this.pathOf(meta.file);
    if (existsSync(video)) meta.bytes = statSync(video).size;
    this.pending.set(meta.id, { ...meta });
    this.flush();
    return meta;
  }

  /** Writes the details that wait. True once none are left. */
  flush(): boolean {
    for (const [id, meta] of this.pending) {
      try {
        this.saveOwn('game', id, meta);
        this.pending.delete(id);
      } catch { /* something has the database open, or the disk is full */ }
    }
    return !this.pending.size;
  }

  /** Newest first. */
  list(): RecordingMeta[] {
    let games: RecordingMeta[];
    try {
      games = this.saved.games().flatMap(({ game, json }): RecordingMeta[] => {
        if (!ID.test(game) || this.pending.has(game)) return [];
        try { const meta: unknown = JSON.parse(json); return isObject(meta) ? [meta as unknown as RecordingMeta] : []; } catch { return []; }
      });
      this.known = games;
    } catch { games = structuredClone(this.known.filter((m) => !this.pending.has(m.id))); }
    return [...games, ...[...this.pending.values()].map((m) => ({ ...m }))].sort((a, b) => b.startedAt - a.startedAt);
  }

  saveTimeline(id: string, timeline: Timeline): void {
    this.saveOwn('timeline', id, timeline);
  }

  timeline(id: string): Timeline | undefined {
    if (!ID.test(id)) return undefined;
    try { return this.own('timeline', id, 'The reading', (x): x is Timeline => isObject(x)); } catch { return undefined; }
  }

  /** Along with the timeline they belong to, which has to be saved first. */
  saveUnits(id: string, units: ReadUnits): void {
    this.saveOwn('units', id, { ...units, of: roundsOf(this.timeline(id)) });
  }

  /** The units followed through a recording. Missing in games read before version 6, and when the shop could not be read. */
  units(id: string): ReadUnits | undefined {
    if (!ID.test(id)) return undefined;
    try {
      const units = this.own('units', id, 'The units', (x): x is ReadUnits => isObject(x));
      return units?.of === roundsOf(this.timeline(id)) ? units : undefined;
    } catch { return undefined; }
  }

  /** The units you named, oldest first. Like lessons, they outlive their recordings: later games are named from them. */
  named(): NamedUnit[] {
    return this.own('named-units', '', 'The names you gave your units', areNamed) ?? [];
  }

  saveNamed(named: NamedUnit[]): void {
    this.saveOwn('named-units', '', named);
  }

  filmstrip(id: string): Filmstrip | undefined {
    if (!ID.test(id)) return;
    try {
      const { every, frames } = JSON.parse(readFileSync(this.pathOf(`${id}.filmstrip.json`), 'utf8')) as Partial<Filmstrip>;
      if (every! > 0 && Array.isArray(frames) && frames.length && frames.every((f) => typeof f === 'string' && f.startsWith('data:image/jpeg;base64,'))) return { every: every!, frames };
    } catch { /* A missing or damaged cache can be rebuilt, and one from before frames had a set interval is. */ }
  }

  saveFilmstrip(id: string, strip: Filmstrip): void {
    writeFileSync(this.pathOf(`${id}.filmstrip.json`), JSON.stringify(strip));
  }

  chat(id: string): SavedChat {
    return this.own('chat', id, `The saved conversation about ${id === ALL_GAMES ? 'your games' : 'this game'}`, isChat) ?? { messages: [] };
  }

  saveChat(id: string, chat: SavedChat): void {
    if (chat.messages.length) this.saveOwn('chat', id, chat);
    else this.removeOwn('chat', id);
  }

  /** What the player wrote about rounds before revealing them. */
  notes(id: string): RoundNotes {
    return this.own('notes', id, 'The saved notes of this game', areNotes) ?? {};
  }

  /** `at` is when it was written. A text that arrives after a newer one changes nothing. */
  saveNote(id: string, round: string, text: string, at = Date.now()): RoundNotes {
    const { [round]: _old, ...others } = this.notes(id);
    const key = `${id} ${round}`;
    if (at < (this.written.get(key) ?? 0)) return this.notes(id);
    const notes = text.trim() ? { ...others, [round]: text.trim() } : others;
    if (Object.keys(notes).length) this.saveOwn('notes', id, notes);
    else this.removeOwn('notes', id);
    this.written.set(key, at);
    return notes;
  }

  /** What the player said in the five-minute review. */
  quick(id: string): QuickAnswers {
    return this.own('quick', id, 'Your answers about this game', areAnswers) ?? {};
  }

  saveQuick(id: string, answers: QuickAnswers): QuickAnswers {
    this.saveOwn('quick', id, answers);
    return answers;
  }

  /** Oldest first. They outlive the recordings they came from. */
  lessons(): Lesson[] {
    return this.own('lessons', '', 'Your saved lessons', areLessons) ?? [];
  }

  addLesson(recording: string, text: string): Lesson[] {
    const lessons = this.lessons();
    return lessons.some((l) => l.text === text) ? lessons : this.saveLessons([...lessons, { id: randomUUID(), text, recording }]);
  }

  removeLesson(id: string): Lesson[] {
    return this.saveLessons(this.lessons().filter((l) => l.id !== id));
  }

  /** What the coach got wrong, oldest first. They outlive their recordings, as most hold for every game. */
  corrections(): Correction[] {
    return this.own('corrections', '', 'What you told the coach', areCorrections) ?? [];
  }

  addCorrection(correction: Omit<Correction, 'id'>): Correction[] {
    const all = [...this.corrections(), { id: randomUUID(), ...correction }];
    this.saveOwn('corrections', '', all);
    return all;
  }

  removeCorrection(id: string): Correction[] {
    const all = this.corrections().filter((c) => c.id !== id);
    this.saveOwn('corrections', '', all);
    return all;
  }

  facts(id: string): GameFacts {
    return this.own('facts', id, 'What you told about this game', areFacts) ?? {};
  }

  saveFacts(id: string, facts: GameFacts): GameFacts {
    if (facts.plan || facts.augments?.some(Boolean)) this.saveOwn('facts', id, facts);
    else this.removeOwn('facts', id);
    return facts;
  }

  /** The one thing to work on. */
  focus(): Focus | undefined {
    return this.own('focus', '', 'Your focus', isFocus);
  }

  saveFocus(focus?: Focus): Focus | undefined {
    if (focus) this.saveOwn('focus', '', focus);
    else this.removeOwn('focus', '');
    return focus;
  }

  /** What the coach saw in lost fights, by round. Only for the reading they were made with. */
  fights(id: string): Record<string, FightReview> {
    return this.own('fights', id, 'The fights looked at in this game', areFights) ?? {};
  }

  saveFight(id: string, stage: string, review: FightReview): void {
    this.saveOwn('fights', id, { ...this.fights(id), [stage]: review });
  }

  private stillDir(id: string): string {
    return path.join(this.dir, `${path.basename(id)}.stills`);
  }

  stillFile(id: string, second: number): string {
    return path.join(this.stillDir(id), `${second.toFixed(1)}.jpg`);
  }

  saveStill(id: string, second: number, jpeg: Buffer): void {
    mkdirSync(this.stillDir(id), { recursive: true });
    writeFileSync(this.stillFile(id, second), jpeg);
  }

  /** The seconds there are pictures of, in order. */
  stills(id: string): number[] {
    if (!ID.test(id) || !existsSync(this.stillDir(id))) return [];
    return readdirSync(this.stillDir(id)).flatMap((name) => (/^\d+\.\d\.jpg$/.test(name) && statSync(path.join(this.stillDir(id), name)).size ? [Number(name.slice(0, -4))] : [])).sort((a, b) => a - b);
  }

  /**
   * Deletes the video and, unless they are kept, every picture of the game. What was read, said and written stays.
   * The game says so first, and no longer does if the video cannot be deleted.
   */
  dropVideo(id: string, pictures = true): void {
    const meta = this.get(id);
    if (!meta || (meta.videoGone && (pictures || meta.noPictures))) return;
    const { wish: _, ...rest } = meta;
    this.saveOwn('game', id, { ...rest, videoGone: true, ...(pictures ? {} : { noPictures: true }) });
    this.pending.delete(id);
    try { for (const file of this.videos(meta)) removeFile(file); }
    catch (error) {
      if (existsSync(this.pathOf(meta.file))) this.saveOwn('game', id, meta);
      throw error;
    }
    if (!pictures) this.dropPictures(id);
  }

  private videos(meta: RecordingMeta): string[] {
    return [meta.file, meta.file.replace(/\.\w+$/, '.mkv')].map((file) => this.pathOf(file));
  }

  private dropPictures(id: string): void {
    for (const gone of [this.stillDir(id), this.pathOf(`${id}.filmstrip.json`)]) {
      try { rmSync(gone, { recursive: true, force: true }); } catch { /* something has a picture open; without its game nobody finds it */ }
    }
  }

  settings(): object | undefined {
    try { return this.own('settings', '', 'Your settings', (x): x is object => isObject(x)); } catch { return undefined; }
  }

  saveSettings(settings: object): void { this.saveOwn('settings', '', settings); }

  /** What is free on the drive of the recordings, in bytes. */
  free(): number | undefined {
    try { const { bavail, bsize } = statfsSync(this.dir); return bavail * bsize; } catch { return undefined; }
  }

  private saveLessons(lessons: Lesson[]): Lesson[] {
    this.saveOwn('lessons', '', lessons);
    return lessons;
  }

  remove(id: string): boolean {
    const meta = this.get(id);
    if (!meta) return false;
    // The rows come back if the video cannot be deleted, or the game would stay without it.
    this.saved.whole(() => {
      this.saved.forget(id);
      for (const file of this.videos(meta)) removeFile(file);
    });
    this.pending.delete(id);
    this.dropPictures(id);
    // Nor does a copy of it stay: the picture of the match, the files from before the database, and the backup.
    const before = path.join(this.dir, BEFORE), names = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith(`${id}.`)).map((name) => path.join(dir, name)) : []);
    const copies = [...(meta.thumbnail ? [this.pathOf(meta.thumbnail)] : []), ...names(before), ...names(path.join(before, 'guided')),
      ...(['game', 'timeline', 'units', 'chat', 'notes', 'facts', 'fights', 'quick'] as const).map((kind) => this.pathOf(fileOf(kind, id)))];
    for (const file of copies) try { removeFile(file); } catch { /* something has it open */ }
    try { if (existsSync(path.join(this.dir, BACKUP_FILE))) this.saved.backup(); } catch { /* the next start makes a new one */ }
    return true;
  }
}
