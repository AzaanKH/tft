import { areAnswers, ALL_GAMES, AUGMENT_ROUNDS, CHAT_APP_NAME, isRound, KEEP, type ChatAppId } from '../src/capture/api';
import type { Apps } from './apps';
import type { Chats } from './chat';
import type { CaptureService } from './service';
import type { RecordingStore } from './store';
import { timelineWithStars } from './stars';

/** A JSON answer, or a file to send (with Range support) by whichever transport asked. */
export type RouteResult = { status: number; json: unknown } | { status: 200; file: string };

export interface Capture {
  service: CaptureService;
  store: RecordingStore;
  apps: Apps;
  chats: Chats;
}

/** Stops whatever the coach is doing with a game. */
async function quiet(chats: Chats, id: string): Promise<void> {
  await chats.halt(id);
  await chats.fights.halt(id);
  await chats.guided.halt(id);
}

/** A game with its video, pictures, conversations and reviews. */
export async function eraseGame({ service, chats }: Pick<Capture, 'service' | 'chats'>, id: string): Promise<boolean> {
  await quiet(chats, id);
  return chats.guided.clear(id, () => service.remove(id));
}

const MAX_LESSON = 300;
const MAX_NOTE = 2_000;
const MAX_NAME = 40;

/**
 * The capture API, independent of transport: the HTTP server (browser + `npm
 * run capture`) and the desktop app's hexline:// protocol both call this.
 */
export async function route(
  { service, store, apps, chats }: Capture,
  method: string,
  pathname: string,
  body: () => Promise<Record<string, unknown>>,
): Promise<RouteResult> {
  const parts = pathname.split('/').filter(Boolean);
  const ok = (json: unknown) => ({ status: 200, json });
  const chat = async (id: string, action?: string): Promise<RouteResult | undefined> => {
    if (method === 'GET' && !action) return ok(chats.get(id));
    if (method === 'DELETE' && !action) return ok(await chats.clear(id));
    if (method === 'POST' && action === 'stop') return ok(await chats.stop(id));
    if (method !== 'POST' || action) return undefined;
    const { app, text, second, hiddenFrom, uncovered } = await body();
    if (typeof app !== 'string' || !Object.hasOwn(CHAT_APP_NAME, app)) throw new Error('Hexline cannot chat through that app.');
    const hidden = typeof hiddenFrom === 'number' ? hiddenFrom : undefined;
    return ok(chats.send(id, app as ChatAppId, typeof text === 'string' ? {
      text, second: typeof second === 'number' ? second : undefined, hiddenFrom: hidden, uncovered: uncovered === true || undefined,
    } : undefined, hidden));
  };
  try {
    if (parts[0] !== 'api') return { status: 404, json: { error: 'Not found.' } };

    if (parts[1] === 'capture') {
      const action = parts[2];
      if (method === 'GET' && action === 'status') return ok({ state: service.state(), recordings: service.recordings() });
      if (method === 'GET' && action === 'test.jpg') return { status: 200, file: store.pathOf('_test.jpg') };
      if (method === 'POST' && action === 'start') return ok(await service.start('manual'));
      if (method === 'POST' && action === 'stop') return ok((await service.stop()) ?? null);
      if (method === 'POST' && action === 'test') return ok(await service.testRecording());
      if (method === 'PUT' && action === 'settings') {
        const b = await body();
        return ok(await service.updateSettings({
          riotId: typeof b.riotId === 'string' ? b.riotId : undefined,
          autoRecord: typeof b.autoRecord === 'boolean' ? b.autoRecord : undefined,
          monitor: typeof b.monitor === 'number' ? b.monitor : undefined,
          keepVideos: typeof b.keepVideos === 'number' || b.keepVideos === null ? b.keepVideos : undefined,
          older: KEEP.find((k) => k === b.older),
          patch: typeof b.patch === 'string' && typeof b.start === 'number' ? { patch: b.patch.trim(), start: b.start } : undefined,
        }));
      }
    }

    if (parts[1] === 'apps') {
      if (method === 'GET' && !parts[2]) return ok(await apps.list());
      if ((method === 'POST' || method === 'DELETE') && parts[2]) return ok(await apps.set(parts[2], method === 'POST'));
    }

    if (method === 'GET' && parts[1] === 'chat' && parts[2] === 'apps') return ok(await chats.apps());
    if (parts[1] === 'chat' && parts[2] === ALL_GAMES) { const answer = await chat(ALL_GAMES, parts[3]); if (answer) return answer; }

    if (parts[1] === 'lessons') {
      if (method === 'GET') return ok(store.lessons());
      if (method === 'DELETE' && parts[2]) return ok(store.removeLesson(parts[2]));
      if (method === 'POST') {
        const { recording, text } = await body();
        const lesson = typeof text === 'string' ? text.trim() : '';
        if (!lesson || lesson.length > MAX_LESSON) throw new Error(`A lesson is 1 to ${MAX_LESSON} characters long.`);
        if (typeof recording !== 'string' || (recording !== ALL_GAMES && !store.has(recording))) throw new Error('No such recording.');
        return ok(store.addLesson(recording, lesson));
      }
    }

    if (parts[1] === 'corrections') {
      if (method === 'GET') return ok(store.corrections());
      if (method === 'DELETE' && parts[2]) return ok(store.removeCorrection(parts[2]));
      if (method === 'POST') {
        const { recording, text, claim, stage, always, pattern } = await body();
        const said = typeof text === 'string' ? text.trim() : '';
        if (!said || said.length > MAX_LESSON) throw new Error(`Say what is true in 1 to ${MAX_LESSON} characters.`);
        if (typeof recording !== 'string' || (recording !== ALL_GAMES && !store.has(recording))) throw new Error('No such recording.');
        const round = typeof stage === 'string' && isRound(stage) ? stage : undefined;
        const all = store.addCorrection({
          recording, text: said, always: always !== false, ...(round ? { stage: round } : {}),
          ...(typeof claim === 'string' && claim.trim() ? { claim: claim.trim().slice(0, MAX_NOTE) } : {}), ...(typeof pattern === 'string' ? { pattern: pattern.slice(0, MAX_NAME) } : {}),
        });
        if (recording !== ALL_GAMES && typeof pattern !== 'string') chats.guided.outdate(recording, round);
        return ok(all);
      }
    }

    if (parts[1] === 'focus') {
      if (method === 'GET') return ok(store.focus() ?? null);
      if (method === 'DELETE') return ok(store.saveFocus() ?? null);
      if (method === 'POST') {
        const { rule, pattern, stage, recording, kept } = await body();
        const now = store.focus();
        // Whether one game kept to it, in the player's word.
        if (typeof recording === 'string' && typeof kept === 'boolean') {
          if (!now || !store.has(recording)) throw new Error('There is no focus for this game.');
          return ok(store.saveFocus({ ...now, said: { ...now.said, [recording]: kept } }));
        }
        const text = typeof rule === 'string' ? rule.trim() : '';
        if (!text || text.length > MAX_LESSON) throw new Error(`A focus is 1 to ${MAX_LESSON} characters long.`);
        return ok(store.saveFocus({ rule: text, since: store.list()[0]?.id ?? '', ...(typeof pattern === 'string' ? { pattern } : {}), ...(typeof stage === 'string' ? { stage } : {}) }));
      }
    }

    if (parts[1] === 'recordings') {
      const id = parts[2];
      if (!id && method === 'GET') return ok(service.recordings());
      const meta = id ? store.get(id) : undefined;
      if (!meta) return { status: 404, json: { error: 'No such recording.' } };
      if (method === 'GET' && parts[3] === 'picture') {
        const second = Number(parts[4]);
        if (!Number.isFinite(second) || second < 0) throw new Error('No such moment.');
        const picture = await service.picture(id, second);
        return picture ? ok(picture) : { status: 503, json: { error: 'No picture of this moment right now.' } };
      }
      if (method === 'POST' && parts[3] === 'pictures') {
        if ((await body()).keep === 'stats') {
          await quiet(chats, id);
          await service.keepStats(id);
        } else await service.keepPictures(id);
        return ok(store.get(id));
      }
      if (method === 'POST' && parts[3] === 'keep') return ok(service.setKeepVideo(id, (await body()).keep === true));
      if (parts[3] === 'facts') {
        if (method === 'GET') return ok(store.facts(id));
        if (method === 'POST') {
          const { augments, plan } = await body();
          const names = Array.isArray(augments) ? augments.slice(0, AUGMENT_ROUNDS.length).map((a) => (typeof a === 'string' ? a.trim().slice(0, 80) : '')) : undefined;
          const facts = store.saveFacts(id, { ...(names?.some(Boolean) ? { augments: names } : {}), ...(typeof plan === 'string' && plan.trim() ? { plan: plan.trim().slice(0, MAX_LESSON) } : {}) });
          chats.guided.outdate(id);
          return ok(facts);
        }
      }
      if (parts[3] === 'fights') {
        if (method === 'GET') return ok(chats.fights.get(id));
        if (method === 'POST') {
          const { app, round } = await body();
          if (typeof app !== 'string' || !Object.hasOwn(CHAT_APP_NAME, app)) throw new Error('Hexline cannot review through that app.');
          if (typeof round !== 'string' || !isRound(round)) throw new Error('No such round.');
          return ok(chats.fights.look(id, round, app as ChatAppId));
        }
      }
      if (method === 'GET' && parts[3] === 'video') return { status: 200, file: store.pathOf(meta.file) };
      if (method === 'GET' && parts[3] === 'filmstrip') {
        const strip = await service.filmstrip(meta);
        return strip ? ok(strip) : { status: 503, json: { error: 'Frame previews are unavailable.' } };
      }
      if (method === 'GET' && parts[3] === 'thumb' && meta.thumbnail) return { status: 200, file: store.pathOf(meta.thumbnail) };
      if (method === 'POST' && parts[3] === 'link') return ok(await service.link(id, true));
      if (method === 'POST' && parts[3] === 'read') return ok(service.startReading(id));
      if (method === 'GET' && parts[3] === 'timeline') {
        const timeline = timelineWithStars(store, id);
        return timeline ? ok(timeline) : { status: 404, json: { error: 'This recording has not been read yet.' } };
      }
      if (parts[3] === 'units') {
        // While the rest of a game is hidden: "until", and the last second that is not. It has to be known here, or a later
        // round could show in a picture or a suggestion.
        const cut = parts.indexOf('until');
        const until = cut > 0 ? Number(parts[cut + 1]) : undefined;
        if (until !== undefined && !Number.isFinite(until)) throw new Error('No such moment.');
        if (method === 'GET' && parts[4] && parts[4] !== 'until') {
          const picture = await service.unitPicture(id, parts[4], Number(parts[5]), until);
          return picture ? ok({ picture }) : { status: 503, json: { error: 'No picture of this unit right now.' } };
        }
        if (method === 'POST') {
          const { round, hex, name, not } = await body();
          if (typeof round !== 'string' || !isRound(round) || typeof hex !== 'number') throw new Error('No such unit.');
          // An empty name takes it back. Leaving it out is a mistake, not a wish.
          const said = [name, not].filter((x) => x !== undefined);
          if (said.length !== 1 || typeof said[0] !== 'string' || (not !== undefined && !said[0].trim())) throw new Error('Say who the unit is, or who it is not.');
          if (said[0].trim().length > MAX_NAME) throw new Error(`A champion's name has ${MAX_NAME} letters at most.`);
          await service.nameUnit(id, round, hex, name === undefined ? { not: said[0].trim() } : { name: said[0].trim() });
        }
        const units = method === 'GET' || method === 'POST' ? await service.units(id, until) : undefined;
        return units ? ok(units) : { status: 404, json: { error: 'The units in this recording have not been read.' } };
      }
      if (parts[3] === 'notes') {
        if (method === 'GET') return ok(store.notes(id));
        if (method === 'POST') {
          const { round, text, at } = await body();
          if (typeof round !== 'string' || !isRound(round)) throw new Error('No such round.');
          if (typeof text !== 'string' || text.length > MAX_NOTE) throw new Error(`Keep a note under ${MAX_NOTE} characters.`);
          return ok(store.saveNote(id, round, text, typeof at === 'number' && Number.isFinite(at) ? at : undefined));
        }
      }
      if (parts[3] === 'quick') {
        if (method === 'GET') return ok(store.quick(id));
        if (method === 'POST' && parts[4] === 'done') return ok(service.reviewed(id, (await body()).pictures === true));
        if (method === 'POST') {
          const { answers } = await body();
          if (!areAnswers(answers) || Object.values(answers).some((a) => (a.text?.length ?? 0) > MAX_LESSON)) throw new Error(`Keep an answer under ${MAX_LESSON} characters.`);
          return ok(store.saveQuick(id, answers));
        }
      }
      if (parts[3] === 'guided') {
        if (method === 'GET') return ok(chats.guided.get(id));
        if (method === 'POST') return ok(await chats.guided.send(id, await body()));
        if (method === 'DELETE') {
          await chats.guided.clear(id);
          return ok({});
        }
      }
      if (parts[3] === 'chat') { const answer = await chat(id, parts[4]); if (answer) return answer; }
      if (method === 'DELETE' && !parts[3]) {
        return ok({ removed: await eraseGame({ service, chats }, id) });
      }
    }
    return { status: 404, json: { error: 'Not found.' } };
  } catch (error) {
    return { status: 400, json: { error: error instanceof Error ? error.message : String(error) } };
  }
}

export const CONTENT_TYPES: Record<string, string> = {
  mp4: 'video/mp4', mkv: 'video/x-matroska', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml',
  html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2',
};

export const contentType = (file: string) => CONTENT_TYPES[file.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

/**
 * A byte range from a Range header: `bytes=a-b`, `bytes=a-` or the suffix
 * form `bytes=-n`. Undefined means send the whole file; 'invalid' means 416.
 */
export function parseRange(header: string | null | undefined, size: number): { start: number; end: number } | 'invalid' | undefined {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return undefined;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? 'invalid' : { start, end };
}
