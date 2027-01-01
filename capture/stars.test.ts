import { expect, it } from 'vitest';
import type { ReadUnits, Timeline } from '../src/capture/api';
import { timelineWithStars } from './stars';
import type { RecordingStore } from './store';

const timeline: Timeline = { rounds: ['3-1', '3-2', '3-3'].map((stage, i) => ({ stage, start: i * 10, end: i * 10 + 10 })), gold: [], hp: [] };
const unit = (rounds: [number, number][], stars: (number | undefined)[]) => ({ from: 0, rounds, held: stars.map((s) => ({ stars: s, items: [] })), pictures: [] });
const store = (units?: ReadUnits) => ({ timeline: () => timeline, units: () => units }) as unknown as RecordingStore;

it('counts the units with one star in each round, without those whose stars could not be read', () => {
  const units = [unit([[0, 3], [1, 3]], [1, 2]), unit([[0, 4], [1, 4]], [undefined, 1]), { from: 0, rounds: [[1, 5]] as [number, number][], pictures: [] }];
  expect(timelineWithStars(store({ units, bought: [] }), 'a')!.rounds.map((r) => r.oneStar)).toEqual([{ n: 1, of: 1 }, { n: 1, of: 2 }, undefined]);
  // The saved reading stays as it was.
  expect(timeline.rounds[0]).not.toHaveProperty('oneStar');
});

it('leaves a timeline alone when its units were never read', () => {
  expect(timelineWithStars(store(), 'a')).toBe(timeline);
});
