import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ALL_GAMES, areNotes, CHAT_APP_NAME, type ChatAppId, type ChatMessage, type Correction, FIGHT_REASONS, type FightReview, type Filmstrip, type Focus, type GameFacts, type Lesson, type NamedUnit, type ReadUnits, type RecordingMeta, type RoundNotes, type Timeline } from '../src/capture/api';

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

/** Reads something the player wrote. A file that cannot be read is not the same as none, or the next save would replace all of it. */
export function readOwn<T>(file: string, what: string, valid: (x: unknown) => x is T): T | undefined {
  if (!existsSync(file)) return undefined;
  try {
    const found: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (valid(found)) return found;
  } catch (error) {
    if (inUse(error)) throw blocked(file);
  }
  throw new Error(`${what} could not be read, so Hexline left the file as it is. To start over, move ${path.basename(file)} out of ${path.basename(path.dirname(file))}.`);
}
const PAUSE = new Int32Array(new SharedArrayBuffer(4));
/** In one step, so that whatever goes wrong the file is either as it was or complete. */
export function writeOwn(file: string, content: object): void {
  const next = `${file}.new`;
  try {
    writeFileSync(next, JSON.stringify(content, null, 2));
    // Windows replaces no file that is open, and a virus scanner opens every new one for a moment.
    for (let left = 10; ; left -= 1) {
      try { return renameSync(next, file); }
      catch (error) {
        if (!left || !inUse(error)) throw error;
        Atomics.wait(PAUSE, 0, 0, 20);
      }
    }
  } catch (error) { throw inUse(error) ? blocked(file) : error; }
}
/** Along with what a save that failed left beside it. Nothing reads that, so it stops nothing. */
export function removeOwn(file: string): void {
  try { rmSync(file, { force: true }); }
  catch (error) { throw inUse(error) ? blocked(file) : error; }
  try { rmSync(`${file}.new`, { force: true }); } catch { /* the next save writes over it */ }
}

export class RecordingStore {
  /** When each saved note was written. Only requests that cross need it, so it is not kept on disk. */
  private written = new Map<string, number>();
  /** Details of recordings that could not be written yet. Newer than what is on disk. */
  private pending = new Map<string, RecordingMeta>();

  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  pathOf(file: string): string {
    return path.join(this.dir, path.basename(file));
  }

  has(id: string): boolean {
    return this.pending.has(id) || ID.test(id) && existsSync(path.join(this.dir, `${id}.json`));
  }

  /** Throws when there is one that cannot be read, which must not pass for a deleted one. */
  get(id: string): RecordingMeta | undefined {
    if (!this.has(id)) return undefined;
    const pending = this.pending.get(id);
    if (pending) return { ...pending };
    return readOwn(path.join(this.dir, `${id}.json`), 'This recording', (x): x is RecordingMeta => isObject(x));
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
        writeOwn(path.join(this.dir, `${id}.json`), meta);
        this.pending.delete(id);
      } catch { /* something has the file open, or the disk is full */ }
    }
    return !this.pending.size;
  }

  /** Newest first. */
  list(): RecordingMeta[] {
    const ids = new Set([...readdirSync(this.dir).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)), ...this.pending.keys()]);
    return [...ids]
      .map((id) => { try { return this.get(id); } catch { return undefined; } })
      .filter((meta): meta is RecordingMeta => Boolean(meta))
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  private timelineFile(id: string): string {
    return path.join(this.dir, `${id}.timeline.json`);
  }

  saveTimeline(id: string, timeline: Timeline): void {
    writeFileSync(this.timelineFile(id), JSON.stringify(timeline));
  }

  timeline(id: string): Timeline | undefined {
    if (!ID.test(id) || !existsSync(this.timelineFile(id))) return undefined;
    try {
      return JSON.parse(readFileSync(this.timelineFile(id), 'utf8')) as Timeline;
    } catch {
      return undefined;
    }
  }

  /** Along with the timeline they belong to, which has to be saved first. */
  saveUnits(id: string, units: ReadUnits): void {
    writeFileSync(this.pathOf(`${id}.units.json`), JSON.stringify({ ...units, of: roundsOf(this.timeline(id)) }));
  }

  /** The units followed through a recording. Missing in games read before version 6, and when the shop could not be read. */
  units(id: string): ReadUnits | undefined {
    if (!ID.test(id)) return undefined;
    try {
      const units = JSON.parse(readFileSync(this.pathOf(`${id}.units.json`), 'utf8')) as ReadUnits;
      return units.of === roundsOf(this.timeline(id)) ? units : undefined;
    } catch { return undefined; }
  }

  /** The units you named, oldest first. Like lessons, they outlive their recordings: later games are named from them. */
  named(): NamedUnit[] {
    return readOwn(path.join(this.dir, 'named-units.json'), 'The names you gave your units', areNamed) ?? [];
  }

  saveNamed(named: NamedUnit[]): void {
    writeOwn(path.join(this.dir, 'named-units.json'), named);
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

  private chatFile(id: string): string {
    return path.join(this.dir, `${id}.chat.json`);
  }

  chat(id: string): SavedChat {
    return readOwn(this.chatFile(id), `The saved conversation about ${id === ALL_GAMES ? 'your games' : 'this game'}`, isChat) ?? { messages: [] };
  }

  saveChat(id: string, chat: SavedChat): void {
    if (chat.messages.length) writeOwn(this.chatFile(id), chat);
    else removeOwn(this.chatFile(id));
  }

  private notesFile(id: string): string {
    return path.join(this.dir, `${id}.notes.json`);
  }

  /** What the player wrote about rounds before revealing them. */
  notes(id: string): RoundNotes {
    return readOwn(this.notesFile(id), 'The saved notes of this game', areNotes) ?? {};
  }

  /** `at` is when it was written. A text that arrives after a newer one changes nothing. */
  saveNote(id: string, round: string, text: string, at = Date.now()): RoundNotes {
    const { [round]: _old, ...others } = this.notes(id);
    const key = `${id} ${round}`;
    if (at < (this.written.get(key) ?? 0)) return this.notes(id);
    const notes = text.trim() ? { ...others, [round]: text.trim() } : others;
    if (Object.keys(notes).length) writeOwn(this.notesFile(id), notes);
    else removeOwn(this.notesFile(id));
    this.written.set(key, at);
    return notes;
  }

  /** Oldest first. They outlive the recordings they came from. */
  lessons(): Lesson[] {
    return readOwn(path.join(this.dir, 'lessons.json'), 'Your saved lessons', areLessons) ?? [];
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
    return readOwn(path.join(this.dir, 'corrections.json'), 'What you told the coach', areCorrections) ?? [];
  }

  addCorrection(correction: Omit<Correction, 'id'>): Correction[] {
    const all = [...this.corrections(), { id: randomUUID(), ...correction }];
    writeOwn(path.join(this.dir, 'corrections.json'), all);
    return all;
  }

  removeCorrection(id: string): Correction[] {
    const all = this.corrections().filter((c) => c.id !== id);
    writeOwn(path.join(this.dir, 'corrections.json'), all);
    return all;
  }

  facts(id: string): GameFacts {
    return readOwn(this.pathOf(`${id}.facts.json`), 'What you told about this game', areFacts) ?? {};
  }

  saveFacts(id: string, facts: GameFacts): GameFacts {
    const file = this.pathOf(`${id}.facts.json`);
    if (facts.plan || facts.augments?.some(Boolean)) writeOwn(file, facts);
    else removeOwn(file);
    return facts;
  }

  /** The one thing to work on. */
  focus(): Focus | undefined {
    return readOwn(path.join(this.dir, 'focus.json'), 'Your focus', isFocus);
  }

  saveFocus(focus?: Focus): Focus | undefined {
    const file = path.join(this.dir, 'focus.json');
    if (focus) writeOwn(file, focus);
    else removeOwn(file);
    return focus;
  }

  /** What the coach saw in lost fights, by round. Only for the reading they were made with. */
  fights(id: string): Record<string, FightReview> {
    return readOwn(this.pathOf(`${id}.fights.json`), 'The fights looked at in this game', areFights) ?? {};
  }

  saveFight(id: string, stage: string, review: FightReview): void {
    writeOwn(this.pathOf(`${id}.fights.json`), { ...this.fights(id), [stage]: review });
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

  /** Deletes only the video. The game says so first, and no longer does if the video cannot be deleted. */
  dropVideo(id: string): void {
    const meta = this.get(id);
    if (!meta || meta.videoGone) return;
    const own = path.join(this.dir, `${id}.json`);
    writeOwn(own, { ...meta, videoGone: true });
    this.pending.delete(id);
    try { for (const file of [meta.file, meta.file.replace(/\.\w+$/, '.mkv')]) removeOwn(this.pathOf(file)); }
    catch (error) {
      if (existsSync(this.pathOf(meta.file))) writeOwn(own, meta);
      throw error;
    }
  }

  /** What is free on the drive of the recordings, in bytes. */
  free(): number | undefined {
    try { const { bavail, bsize } = statfsSync(this.dir); return bavail * bsize; } catch { return undefined; }
  }

  private saveLessons(lessons: Lesson[]): Lesson[] {
    writeOwn(path.join(this.dir, 'lessons.json'), lessons);
    return lessons;
  }

  remove(id: string): boolean {
    const meta = this.get(id);
    if (!meta) return false;
    const own = path.join(this.dir, `${id}.json`);
    // Renaming it to itself fails when it cannot be deleted. Then nothing is, or the game would stay listed without its video.
    try { if (existsSync(own)) renameSync(own, own); }
    catch (error) { throw inUse(error) ? blocked(own) : error; }
    for (const file of [meta.file, meta.file.replace(/\.\w+$/, '.mkv'), meta.thumbnail, `${id}.timeline.json`, `${id}.units.json`, `${id}.filmstrip.json`, `${id}.chat.json`, `${id}.notes.json`, `${id}.facts.json`, `${id}.fights.json`, `${id}.json`]) {
      if (file) removeOwn(this.pathOf(file));
    }
    try { rmSync(this.stillDir(id), { recursive: true, force: true }); } catch { /* something has a picture open; without its game nobody finds it */ }
    this.pending.delete(id);
    return true;
  }
}
