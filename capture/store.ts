import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ChatAppId, ChatMessage, Filmstrip, Lesson, RecordingMeta, RoundNotes, Timeline } from '../src/capture/api';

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

export class RecordingStore {
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  pathOf(file: string): string {
    return path.join(this.dir, path.basename(file));
  }

  get(id: string): RecordingMeta | undefined {
    if (!ID.test(id)) return undefined;
    const file = path.join(this.dir, `${id}.json`);
    if (!existsSync(file)) return undefined;
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as RecordingMeta;
    } catch {
      return undefined;
    }
  }

  save(meta: RecordingMeta): RecordingMeta {
    const video = this.pathOf(meta.file);
    if (existsSync(video)) meta.bytes = statSync(video).size;
    writeFileSync(path.join(this.dir, `${meta.id}.json`), JSON.stringify(meta, null, 2));
    return meta;
  }

  /** Newest first. */
  list(): RecordingMeta[] {
    return readdirSync(this.dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => this.get(name.slice(0, -5)))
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
    try {
      return JSON.parse(readFileSync(this.chatFile(id), 'utf8')) as SavedChat;
    } catch {
      return { messages: [] };
    }
  }

  saveChat(id: string, chat: SavedChat): void {
    if (chat.messages.length) writeFileSync(this.chatFile(id), JSON.stringify(chat, null, 2));
    else rmSync(this.chatFile(id), { force: true });
  }

  private notesFile(id: string): string {
    return path.join(this.dir, `${id}.notes.json`);
  }

  /** What the player wrote about rounds before revealing them. */
  notes(id: string): RoundNotes {
    try {
      return JSON.parse(readFileSync(this.notesFile(id), 'utf8')) as RoundNotes;
    } catch {
      return {};
    }
  }

  saveNote(id: string, round: string, text: string): RoundNotes {
    const { [round]: _old, ...others } = this.notes(id);
    const notes = text.trim() ? { ...others, [round]: text.trim() } : others;
    if (Object.keys(notes).length) writeFileSync(this.notesFile(id), JSON.stringify(notes, null, 2));
    else rmSync(this.notesFile(id), { force: true });
    return notes;
  }

  /** Oldest first. They outlive the recordings they came from. */
  lessons(): Lesson[] {
    try {
      return JSON.parse(readFileSync(path.join(this.dir, 'lessons.json'), 'utf8')) as Lesson[];
    } catch {
      return [];
    }
  }

  addLesson(recording: string, text: string): Lesson[] {
    const lessons = this.lessons();
    return lessons.some((l) => l.text === text) ? lessons : this.saveLessons([...lessons, { id: randomUUID(), text, recording }]);
  }

  removeLesson(id: string): Lesson[] {
    return this.saveLessons(this.lessons().filter((l) => l.id !== id));
  }

  private saveLessons(lessons: Lesson[]): Lesson[] {
    writeFileSync(path.join(this.dir, 'lessons.json'), JSON.stringify(lessons, null, 2));
    return lessons;
  }

  remove(id: string): boolean {
    const meta = this.get(id);
    if (!meta) return false;
    for (const file of [meta.file, meta.file.replace(/\.\w+$/, '.mkv'), meta.thumbnail, `${id}.timeline.json`, `${id}.filmstrip.json`, `${id}.chat.json`, `${id}.notes.json`, `${id}.json`]) {
      if (file) rmSync(this.pathOf(file), { force: true });
    }
    return true;
  }
}
