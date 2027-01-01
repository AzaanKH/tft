import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { guideAction, opened, reviewed, savedGuide, type Guide, type GuideState, type Step } from '../src/film/guide';
import { decisionAt, cutAt } from '../src/film/hidden';
import { playable, rollState } from '../src/film/trace';
import type { ChatOptions, Start } from './chat';
import { compare, judgeItems, plan, prepare, replayEvidence, reveal, trace, turns } from './guideTurns';
import { gameEvidence } from './guideEvidence';
import { itemLedger } from '../src/film/items';
import { readOwn, removeOwn, writeOwn } from './store';

type Kind = 'call' | 'compare' | 'footage';
interface Session {
  version: string;
  abort: AbortController;
  /** What the player waits for, and the round whose question it is. */
  doing?: string;
  preparing?: number;
  /** A step's index or the trace: it goes on the page the moment it is ready. */
  wanted?: number | 'trace';
  job: Promise<void>;
  /** Requests under way, by what they are for, so that nothing is ever asked twice. */
  tasks: Map<string, Promise<void>>;
  /** What failed while nobody waited for it. Only the player asks for it again. */
  failed: Set<string>;
}

/** Requests made in advance that run at the same time. What the player waits for never queues. */
const SLOTS = 2;

/** One resumable review per recording. Only a player's action starts paid work, or work in advance for a review that asked for it. */
export function createGuided({ store, coach, start, gameRunning, guideDir, reference }: Pick<ChatOptions, 'store' | 'coach' | 'gameRunning' | 'guideDir' | 'reference'> & { start: Start }) {
  let running = 0;
  const queue: { order: number; go: () => void }[] = [];
  /** Waits for a free slot, the earliest decision first. */
  async function slot<T>(order: number, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (running < SLOTS) running += 1;
    else await new Promise<void>((resolve, reject) => {
      const entry = { order, go: () => { signal.removeEventListener('abort', cancel); resolve(); } };
      const cancel = () => { queue.splice(queue.indexOf(entry), 1); reject(signal.reason); };
      const at = queue.findIndex(other => other.order > order);
      queue.splice(at < 0 ? queue.length : at, 0, entry);
      signal.addEventListener('abort', cancel, { once: true });
    });
    try { return await work(); }
    finally {
      const next = queue.shift();
      if (next) next.go();
      else running -= 1;
    }
  }
  const sessions = new Map<string, Session>();
  const waiting = new Map<string, Guide>();
  const errors = new Map<string, string>();
  const recordings = path.resolve(store.dir);
  const root = guideDir ?? path.join(path.dirname(recordings), 'data', 'guided');
  // Two capture libraries can have different games with the same timestamp.
  const dir = path.resolve(root, '../../recordings') === recordings ? root
    : path.join(root, createHash('sha256').update(recordings).digest('hex'));
  const file = (id: string) => path.join(dir, id + '.json');

  function recording(id: string) {
    const meta = store.get(id);
    const t = store.timeline(id);
    if (!meta?.endedAt || meta.read?.status !== 'done' || !t?.rounds.length) throw new Error('Finish recording and reading this game first.');
    const version = createHash('sha256').update(JSON.stringify([meta.startedAt, meta.bytes, meta.read.version, t.rounds, t.gold, t.level, t.hp, t.shops])).digest('hex');
    return { t, version };
  }

  function load(id: string) {
    const { t, version } = recording(id);
    const saved = waiting.get(id) ?? readOwn(file(id), 'This guided review', (x): x is Guide => savedGuide.safeParse(x).success);
    return { t, version, guide: saved?.version === version ? saved : undefined, archived: saved?.version !== version ? saved : undefined };
  }

  function save(id: string, guide: Guide) {
    mkdirSync(dir, { recursive: true });
    writeOwn(file(id), guide);
    waiting.delete(id);
  }

  function retrySave(id: string) {
    const pending = waiting.get(id);
    if (!pending) return;
    try { save(id, pending); errors.delete(id); }
    catch { /* The player can retry the write without a new AI request. */ }
  }

  /** The guide as the page may see it, without what was made in advance. */
  const shown = ({ traceAhead: _, items, ...guide }: Guide): Guide => ({ ...guide, ...(guide.trace && { items }), steps: guide.steps.map(({ ahead: __, ...step }) => step) });

  function get(id: string): GuideState {
    retrySave(id);
    const { t, guide, archived } = load(id);
    const lineups: GuideState['lineups'] = {};
    const replay: GuideState['replay'] = {};
    if (guide) {
      const units = store.units(id);
      for (const s of guide.steps) if (opened(s)) replay[s.index] = replayEvidence(t, s.index, guide.steps, units);
      const fights = units?.fought ?? [];
      const through = guide.trace ? t.rounds.length - 1 : Math.max(-1,
        ...guide.steps.filter(s => s.call).map(s => opened(s) ? s.index : s.index - 1));
      for (let i = 0; i <= through; i++) {
        const r = t.rounds[i];
        const fight = fights.find(f => f.at >= r.start && f.at < r.end);
        if (fight) lineups[i] = fight.units;
      }
    }
    const session = sessions.get(id);
    const names = guide?.trace && !guide.items ? reference?.() : undefined;
    return { items: names && itemLedger(t, store.units(id), names.item), judging: session?.tasks.has('items'),
      guide: guide && shown(guide), archived: archived && shown(archived), lineups, replay, preparing: session?.preparing, unsaved: waiting.has(id), doing: session?.doing, problem: errors.get(id) };
  }

  async function halt(id: string) {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    session.abort.abort();
    await Promise.allSettled([session.job, ...session.tasks.values()]);
  }

  async function clear(id: string, remove?: () => boolean) {
    if (!store.has(id)) throw new Error('No such recording.');
    await halt(id);
    if (remove && !remove()) return false;
    removeOwn(file(id));
    waiting.delete(id);
    if (remove && existsSync(dir)) {
      for (const name of readdirSync(dir)) {
        if (name.startsWith(id + '.archive.') && name.endsWith('.json')) removeOwn(path.join(dir, name));
      }
    }
    errors.delete(id);
    return true;
  }

  /** Changes the review as it is now, as several requests can finish at about the same time. */
  function edit(id: string, version: string, change: (guide: Guide) => void) {
    const { guide, version: now } = load(id);
    if (!guide || now !== version) throw new Error('The recording was read again. Reopen this review.');
    change(guide);
    waiting.set(id, guide);
    save(id, guide);
  }

  function open(id: string, version: string): Session {
    const known = sessions.get(id);
    if (known?.version === version) return known;
    known?.abort.abort();
    const session: Session = { version, abort: new AbortController(), job: Promise.resolve(), tasks: new Map(), failed: new Set() };
    sessions.set(id, session);
    return session;
  }

  /** Stops everything once a game starts. */
  function watch(id: string, session: Session, work: Promise<void>): Promise<void> {
    const timer = setInterval(() => {
      if (!gameRunning()) return;
      if (session.doing) errors.set(id, 'Review paused while you play.');
      session.abort.abort();
      if (sessions.get(id) === session) sessions.delete(id);
    }, 1000);
    return work.finally(() => clearInterval(timer));
  }

  function tools(id: string, session: Session) {
    const { signal } = session.abort;
    const guard = () => {
      if (gameRunning()) throw new Error('Review paused while you play.');
      signal.throwIfAborted();
    };
    const { t } = recording(id);
    const units = store.units(id);
    const ask = (async (...args) => {
      const { guide } = load(id);
      if (!guide) throw new Error('Start a new review first.');
      const server = await coach();
      guard();
      return turns(id, recordings, guide.app, server, start, signal, { facts: store.facts(id), corrections: store.corrections() })(...args);
    }) as ReturnType<typeof turns>;
    return { t, units, guard, ask, context: gameEvidence(store, id, t, units, reference?.()) };
  }

  /** Puts what was made in advance on the page, for a step that is answered or skipped. */
  function publish(step: Step, skip?: boolean) {
    if (!step.ahead || !(step.answer || skip)) return;
    step.call ??= step.ahead.call;
    delete step.ahead.call;
    step.assessment ??= step.ahead.assessment;
    step.lens ??= step.ahead.lens;
    if (reviewed(step)) delete step.ahead;
  }

  /** Which of a step's requests are still to be made. */
  const missing = (s: Step): Kind[] => !s.call && !s.ahead?.call ? ['call']
    : [...(s.assessment || s.ahead?.assessment ? [] : ['compare' as const]), ...(s.lens || s.ahead?.lens ? [] : ['footage' as const])];

  /** Makes one part of a step, or joins the request already under way for it. */
  function need(id: string, session: Session, index: number, kind: Kind, urgent: boolean): Promise<void> {
    const key = kind + index;
    const known = session.tasks.get(key);
    if (known) return known;
    const work = async () => {
      const { t, units, guard, ask, context } = tools(id, session);
      guard();
      const { steps } = load(id).guide!;
      const saved = steps.find(s => s.index === index)!;
      const step: Step = { ...saved, call: saved.call ?? saved.ahead?.call, lens: undefined };
      if (kind === 'call') step.second = decisionAt(t, index);
      const made = kind === 'call' ? { call: await prepare(ask, t, step, context, units) }
        : kind === 'compare' ? { assessment: await compare(ask, t, step, context, units) }
          : { lens: await reveal(ask, t, step, context, units, steps) as NonNullable<Step['lens']> };
      guard();
      edit(id, session.version, g => {
        const target = g.steps.find(s => s.index === index)!;
        if (made.call) target.second = step.second;
        if (made.call && session.wanted === index) target.call = made.call;
        else target.ahead = { ...target.ahead, ...made };
        publish(target, g.skip);
      });
    };
    return track(id, session, key, urgent ? work() : slot(index, session.abort.signal, work));
  }

  function needTrace(id: string, session: Session, urgent: boolean): Promise<void> {
    const known = session.tasks.get('trace');
    if (known) return known;
    const work = async () => {
      const { t, units, guard, ask, context } = tools(id, session);
      guard();
      const { steps } = load(id).guide!;
      const talk = (all: Step[]) => JSON.stringify(all.map(s => [s.second, s.discussion.length, s.answer]));
      const before = talk(steps);
      const made = await trace(ask, t, steps, context, units);
      guard();
      edit(id, session.version, g => {
        // The player can ask something, or answer again, while it is written.
        if (!g.steps.every(reviewed)) return;
        g.stale = talk(g.steps) !== before;
        if (session.wanted === 'trace') {
          g.trace = made;
          delete g.skip;
        } else g.traceAhead = made;
      });
    };
    return track(id, session, 'trace', urgent ? work() : slot(Infinity, session.abort.signal, work));
  }

  /** Makes everything the trace is drawn from, a few requests at a time, and then the trace. */
  async function straight(id: string, session: Session) {
    session.doing = 'Reading every decision';
    session.wanted = 'trace';
    const left = (index: number) => missing(load(id).guide!.steps.find(s => s.index === index)!);
    const results = await Promise.allSettled(load(id).guide!.steps.map(async ({ index }) => {
      if (left(index)[0] === 'call') await need(id, session, index, 'call', false);
      await Promise.all(left(index).map(kind => need(id, session, index, kind, false)));
    }));
    const failure = results.find(r => r.status === 'rejected');
    if (failure) throw failure.reason;
    session.doing = 'Tracing the decisions through the game';
    await needTrace(id, session, true);
  }

  /** Judges the items. It needs nothing the player says, only that the whole game may be shown. */
  function needItems(id: string, session: Session, urgent: boolean): Promise<void> {
    const known = session.tasks.get('items');
    if (known) return known;
    const work = async () => {
      const { t, guard, ask, context } = tools(id, session);
      guard();
      const ledger = await context.items();
      if (!ledger?.decisions.length) return;
      const items = await judgeItems(ask, t, ledger, context);
      guard();
      edit(id, session.version, g => { g.items = items; });
    };
    return track(id, session, 'items', urgent ? work() : slot(Infinity, session.abort.signal, work));
  }

  function track(id: string, session: Session, key: string, work: Promise<void>) {
    const task = watch(id, session, work).finally(() => session.tasks.delete(key));
    session.tasks.set(key, task);
    // Whoever waits for it hears about a failure. In advance, nobody does.
    task.then(() => ahead(id, session), () => { session.failed.add(key); });
    return task;
  }

  /** There are items to judge. */
  function readable(id: string) {
    const names = reference?.();
    return Boolean(names && itemLedger(recording(id).t, store.units(id), names.item).decisions.length);
  }

  /** Makes the open decision and the one after it ready while the player thinks, and the trace once all of them are answered. */
  function ahead(id: string, session: Session) {
    if (sessions.get(id) !== session || session.abort.signal.aborted || gameRunning() || waiting.has(id)) return;
    let guide: Guide | undefined;
    try { guide = load(id).guide; } catch { return; }
    if (!guide?.preload) return;
    const { steps } = guide;
    const unfinished = steps.findIndex(s => s.call && !reviewed(s));
    const at = unfinished >= 0 ? unfinished : steps.findLastIndex(s => s.call);
    if (at < 0) return;
    for (const step of steps.slice(at, at + 2)) for (const kind of missing(step)) {
      if (!session.failed.has(kind + step.index)) void need(id, session, step.index, kind, false).catch(() => {});
    }
    if (!steps.every(reviewed)) return;
    if (!guide.items && readable(id) && !session.failed.has('items')) void needItems(id, session, false).catch(() => {});
    if (!guide.trace && !guide.traceAhead && !session.failed.has('trace')) void needTrace(id, session, false).catch(() => {});
  }

  async function send(id: string, body: unknown): Promise<GuideState> {
    const action = guideAction.parse(body);
    if (action.type === 'stop' || action.type === 'discard') {
      if (action.type === 'stop') await halt(id);
      else if (sessions.get(id)?.doing) throw new Error('Stop the active request first.');
      const { guide } = load(id);
      const step = guide?.steps.find(s => s.discussion.some(d => !d.reply));
      if (guide && step) {
        step.discussion = step.discussion.filter(d => d.reply);
        waiting.set(id, guide);
        save(id, guide);
        errors.delete(id);
      }
      return get(id);
    }
    if (gameRunning()) throw new Error('Reviews open again once your game is over.');
    if (sessions.get(id)?.doing) throw new Error('Wait for the coach or stop this step first.');
    retrySave(id);
    if (waiting.has(id)) throw new Error('Save the last answer before continuing.');
    const { t, version, guide: previous, archived } = load(id);
    if (previous && action.type === 'start') throw new Error('This game already has a review.');
    const guide: Guide | undefined = action.type === 'start' ? { app: action.app, preload: action.preload, skip: action.skip, steps: [], version } : previous;
    if (!guide) throw new Error('Start a new review first.');
    if (archived) writeOwn(path.join(dir, id + '.archive.' + Date.now() + '.json'), archived);
    const pending = guide.steps.find(s => s.discussion.some(d => !d.reply));
    const unfinished = guide.steps.some(s => s.call && !reviewed(s));
    const current = pending ?? guide.steps.find(s => s.call && !reviewed(s)) ?? guide.steps.findLast(s => s.call);
    // An overview from before it named what to change can be made again too.
    if (action.type === 'rebuild' && (!guide.trace || (!guide.stale && guide.trace.improve) || pending)) throw new Error('No overview to rebuild.');
    const update = action.type === 'recoach' ? guide.steps.find(s => s.index === action.index) : undefined;
    if (action.type === 'recoach' && (!update || !reviewed(update) || pending || unfinished)) throw new Error('Finish the current decision first.');
    const redo = action.type === 'redo' ? guide.steps.find(s => s.index === action.index) : undefined;
    if (action.type === 'redo' && (!redo || !reviewed(redo) || pending || unfinished)) throw new Error('Finish the current decision first.');
    if (action.type === 'items' && (!guide.trace || pending || !readable(id))) throw new Error('There are no items to judge yet.');
    if (guide.trace && !pending && !redo && !update && action.type !== 'ask' && action.type !== 'rebuild' && action.type !== 'items') throw new Error('This review is complete.');
    if (action.type === 'trace' && pending) throw new Error('Finish the open question first.');
    const session = open(id, version);
    session.failed.clear();
    session.wanted = undefined;
    if (action.type === 'answer' || action.type === 'ask') {
      const chosen = guide.steps.find(s => s.index === action.index);
      if (!chosen?.call || pending) throw new Error('Finish the current decision first.');
      if (action.type === 'answer') {
        if (chosen !== current || chosen.answer || (action.answer.choice !== undefined && !chosen.call.options[action.answer.choice])) throw new Error('Choose an available play.');
        const pause = cutAt(t, chosen.index, chosen.second).visible.rounds.at(-1)!;
        if (action.answer.choice != null && !playable(chosen.call, pause, action.answer.choice)) throw new Error('Choose a playable option.');
        const rolling = rollState(pause, chosen.call, action.answer);
        if (action.answer.plannedLevel != null && action.answer.plannedLevel !== rolling.levelStart) throw new Error('Choose an affordable rolling level.');
        const bank = rolling.goldStart;
        if (bank != null && (action.answer.floor ?? 0) > bank) throw new Error('The gold floor exceeds the bank.');
        chosen.answer = action.answer;
        chosen.reward = action.answer.loot ? { source: action.answer.lootSource, detail: action.answer.loot } : undefined;
        publish(chosen);
      } else {
        if (!reviewed(chosen)) throw new Error('Finish the review of this round first.');
        chosen.discussion.push({ question: action.question });
      }
    } else if (action.type === 'trace') {
      guide.skip = true;
      for (const s of guide.steps) publish(s, true);
      if (guide.traceAhead && guide.steps.every(reviewed)) {
        guide.trace = guide.traceAhead;
        delete guide.traceAhead;
        delete guide.skip;
      }
    } else if (!guide.skip && current?.call && !opened(current)) throw new Error('Make your call first.');
    else if (action.type === 'continue' && !pending && !unfinished) {
      // What was made in advance arrives in this response.
      const next = guide.steps.find(s => !s.call);
      if (next?.ahead?.call) {
        next.call = next.ahead.call;
        delete next.ahead.call;
      } else if (guide.steps.length && !next && guide.traceAhead) {
        guide.trace = guide.traceAhead;
        delete guide.traceAhead;
      }
    }
    save(id, guide);
    errors.delete(id);

    /** What the player has to wait for, if anything. */
    const wait = async (doing: string, kinds: [number, Kind][]) => {
      session.doing = doing;
      const failure = (await Promise.allSettled(kinds.map(([index, kind]) => need(id, session, index, kind, true)))).find(r => r.status === 'rejected');
      if (failure) throw failure.reason;
    };
    const question = async (index: number) => {
      session.wanted = session.preparing = index;
      await wait('Inspecting the board at ' + t.rounds[index].stage, [[index, 'call']]);
    };
    const run = async () => {
      if (!guide.steps.length) {
        session.doing = 'Choosing decisions across the game';
        const { ask, units } = tools(id, session);
        const steps = await plan(ask, t, units);
        session.abort.signal.throwIfAborted();
        edit(id, version, g => { g.steps = steps; });
        if (guide.skip) return straight(id, session);
        return question(steps[0].index);
      }
      if (action.type === 'items') {
        session.doing = 'Judging your items';
        return needItems(id, session, true);
      }
      if (update) {
        // Keep the original question, answer and discussion intact, including on failure.
        session.doing = 'Updating coaching for ' + t.rounds[update.index].stage;
        const { ask, units, context } = tools(id, session);
        const copy = { ...update, lens: undefined, assessment: undefined };
        const [judgment, seen] = await Promise.allSettled([
          compare(ask, t, copy, context, units), reveal(ask, t, copy, context, units, guide.steps),
        ]);
        if (judgment.status === 'rejected') throw judgment.reason;
        if (seen.status === 'rejected') throw seen.reason;
        session.abort.signal.throwIfAborted();
        return edit(id, version, g => {
          Object.assign(g.steps.find(s => s.index === update.index)!, { assessment: judgment.value, lens: seen.value, refreshed: true });
          if (g.trace || g.traceAhead) g.stale = true;
        });
      }
      if (redo) {
        session.doing = 'Refreshing the decision';
        const { ask, units, context } = tools(id, session);
        const fresh: Step = { index: redo.index, reward: redo.reward, second: decisionAt(t, redo.index), discussion: [] };
        fresh.call = await prepare(ask, t, fresh, context, units);
        session.abort.signal.throwIfAborted();
        return edit(id, version, g => {
          g.steps[g.steps.findIndex(s => s.index === redo.index)] = fresh;
          delete g.trace;
          delete g.traceAhead;
          delete g.stale;
          delete g.skip;
        });
      }
      const talking = guide.steps.find(s => s.discussion.some(d => !d.reply));
      if (talking) {
        session.doing = 'Rechecking the footage';
        const { ask, units, context } = tools(id, session);
        const result = await reveal(ask, t, talking, context, units, guide.steps);
        session.abort.signal.throwIfAborted();
        return edit(id, version, g => {
          Object.assign(g.steps.find(s => s.index === talking.index)!.discussion.at(-1)!, result);
          if (g.trace || g.traceAhead) g.stale = true;
        });
      }
      if (guide.skip) return straight(id, session);
      const step = guide.steps.find(s => !reviewed(s));
      if (step?.call) {
        if (step.answer) await wait('Finishing the comparison', missing(step).map(kind => [step.index, kind]));
      } else if (step && action.type !== 'answer') await question(step.index);
      else if (!step && (action.type === 'rebuild' || (action.type === 'continue' && !guide.trace))) {
        session.doing = 'Tracing the decisions through the game';
        session.wanted = 'trace';
        await needTrace(id, session, true);
      }
    };
    session.job = watch(id, session, run()).catch((error: unknown) => {
      if (!session.abort.signal.aborted) errors.set(id, error instanceof Error ? error.message : String(error));
    }).finally(() => {
      session.doing = session.preparing = undefined;
      ahead(id, session);
    });
    return get(id);
  }

  /** The player corrected something: what was coached there, and the trace, can be made again. */
  function outdate(id: string, stage?: string) {
    let found;
    try { found = load(id); } catch { return; }
    const { guide, t } = found;
    if (!guide) return;
    for (const s of guide.steps) if (reviewed(s) && (!stage || t.rounds[s.index].stage === stage)) s.refreshed = false;
    if (guide.trace || guide.traceAhead) guide.stale = true;
    waiting.set(id, guide);
    save(id, guide);
  }

  async function close() {
    await Promise.all([...sessions.keys()].map(halt));
    for (const id of waiting.keys()) retrySave(id);
  }
  return { get, send, clear, halt, close, outdate };
}
