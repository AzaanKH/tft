import path from 'node:path';
import type { ChatAppId, FightReviews } from '../src/capture/api';
import type { ChatOptions, Start } from './chat';
import { gameEvidence } from './guideEvidence';
import { NO_PICTURES } from './guided';
import { lookAtFight, turns } from './guideTurns';

interface Looking { stage: string; abort: AbortController; job: Promise<void> }

/** Why fights were lost, one request each, and only when the player asks. */
export function createFights({ store, coach, start, gameRunning, reference }: Pick<ChatOptions, 'store' | 'coach' | 'gameRunning' | 'reference'> & { start: Start }) {
  const looking = new Map<string, Looking>();
  const problems = new Map<string, string>();

  const get = (id: string): FightReviews => ({ reviews: store.fights(id), looking: looking.get(id)?.stage, problem: problems.get(id) });

  function look(id: string, stage: string, app: ChatAppId): FightReviews {
    if (gameRunning()) throw new Error('Reviews open again once your game is over.');
    if (looking.has(id)) throw new Error('The coach is still looking at another fight.');
    if (store.get(id)?.noPictures) throw new Error(NO_PICTURES);
    const t = store.timeline(id);
    const index = t?.rounds.findIndex((r) => r.stage === stage) ?? -1;
    if (!t || index < 0) throw new Error('No such round.');
    problems.delete(id);
    const abort = new AbortController();
    const timer = setInterval(() => { if (gameRunning()) { problems.set(id, 'Stopped, because a game started.'); abort.abort(); } }, 1000);
    const work = async () => {
      const server = await coach();
      abort.signal.throwIfAborted();
      const units = store.units(id);
      const names = reference?.();
      const ask = turns(id, path.resolve(store.dir), app, server, start, abort.signal, { facts: store.facts(id), corrections: store.corrections(), augments: store.get(id)?.augments });
      const review = await lookAtFight(ask, t, index, gameEvidence(store, id, t, units, names), units, names?.item ?? ((item) => item));
      abort.signal.throwIfAborted();
      if (store.has(id)) store.saveFight(id, stage, review);
    };
    const job = work().catch((error: unknown) => {
      if (!abort.signal.aborted) problems.set(id, error instanceof Error ? error.message : String(error));
    }).finally(() => { clearInterval(timer); looking.delete(id); });
    looking.set(id, { stage, abort, job });
    return get(id);
  }

  async function halt(id: string): Promise<void> {
    const now = looking.get(id);
    now?.abort.abort();
    await now?.job;
  }

  return { get, look, halt, close: async () => { await Promise.all([...looking.keys()].map(halt)); } };
}
