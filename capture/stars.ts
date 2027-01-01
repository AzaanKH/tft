import type { Timeline } from '../src/capture/api';
import type { RecordingStore } from './store';

/** A timeline with how many units had one star going into each fight. That needs no names, which take long to work out. */
export function timelineWithStars(store: RecordingStore, id: string): Timeline | undefined {
  const timeline = store.timeline(id);
  const units = timeline && store.units(id)?.units;
  if (!units) return timeline;
  const counts = new Map<number, { n: number; of: number }>();
  for (const { rounds, held } of units) rounds.forEach(([round], i) => {
    const stars = held?.[i]?.stars;
    if (!stars) return;
    const count = counts.get(round) ?? { n: 0, of: 0 };
    counts.set(round, { n: count.n + (stars === 1 ? 1 : 0), of: count.of + 1 });
  });
  return { ...timeline, rounds: timeline.rounds.map((r, i) => (counts.has(i) ? { ...r, oneStar: counts.get(i) } : r)) };
}
