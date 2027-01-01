import { expect, it } from 'vitest';

it('has every style sheet in its one order, styles.css last', () => {
  const all = Object.keys(import.meta.glob('./**/*.css'));
  const [text] = Object.values(import.meta.glob<string>('./sheets.ts', { query: '?raw', import: 'default', eager: true }));
  const listed = [...text.matchAll(/^import '(.+)';$/gm)].map((m) => m[1]);
  expect([...listed].sort()).toEqual(all.sort());
  expect(listed.at(-1)).toBe('./styles.css');
});
