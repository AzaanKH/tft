import { describe, expect, it } from 'vitest';
import { firstHit, furthest, gap, move, placements, puzzles, setups, solve, solved, spot } from './hexes';

describe('the hex field', () => {
  it('joins the two boards at their front rows', () => {
    // Your left end touches one hex of theirs, their right end. Every other front hex touches two.
    const touching = (hex: number) => [...Array(7).keys()].filter(h => gap(spot(hex), spot(h, 'them')) === 1);
    expect(touching(0)).toEqual([6]);
    expect(touching(3)).toEqual([3, 4]);
  });
  it('counts steps between hexes', () => {
    expect(gap(spot(0), spot(6))).toBe(6);
    expect(gap(spot(0), spot(21))).toBe(3);
    expect(gap(spot(20), spot(27))).toBe(1);
    expect(gap(spot(27), spot(27, 'them'))).toBe(7 + 3);
  });
  it('gives an inner hex six neighbours and a back corner two or three', () => {
    const around = (hex: number) => [...Array(28).keys()].filter(h => gap(spot(hex), spot(h)) === 1).length;
    expect([around(10), around(21), around(27)]).toEqual([6, 3, 2]);
  });
});

describe('placement rules', () => {
  it.each(setups.map(s => [s.line, s] as const))('passes the %s guide board', (line, setup) => {
    expect(setup.rules.filter(rule => !rule.test(placements[line])).map(rule => rule.text)).toEqual([]);
    expect(new Set(placements[line].map(p => p.hex)).size).toBe(placements[line].length);
    // Rules only talk about units in the comp.
    for (const rule of setup.rules) for (const name of rule.units) expect(placements[line].some(p => p.name === name), name).toBe(true);
  });
  it('can fail every rule', () => {
    for (const { line, rules } of setups) for (const rule of rules) {
      const fails = placements[line].some(p => [...Array(28).keys()].some(hex => !rule.test(move(placements[line], p.name, hex))));
      expect(fails, `${line}: ${rule.text}`).toBe(true);
    }
  });
});

describe('puzzles', () => {
  it.each(puzzles.map(p => [p.id, p] as const))('%s starts broken and its answer fixes it', (_, puzzle) => {
    expect(puzzle.goals[0].test(puzzle.you)).toBeTypeOf('string');
    expect(solved(puzzle, solve(puzzle))).toBe(true);
    // Every goal that is not the lesson already holds, so they only guard against giving something up.
    expect(puzzle.answer.length).toBeLessThanOrEqual(2);
    expect(new Set(puzzle.you.map(p => p.hex)).size).toBe(puzzle.you.length);
    expect([...puzzle.you, ...puzzle.them].some(p => p.name === puzzle.threat.name)).toBe(true);
  });
  it('has more than one answer to every puzzle', () => {
    for (const puzzle of puzzles) {
      const found = puzzle.you.flatMap(p => [...Array(28).keys()].map(hex => move(solve(puzzle), p.name, hex))).filter(board => solved(puzzle, board));
      expect(found.length, puzzle.id).toBeGreaterThan(10);
    }
  });
  it('treats a tie for furthest as a risk', () => {
    const far = furthest(spot(3, 'them'), [{ name: 'A', hex: 21 }, { name: 'B', hex: 27 }]);
    expect(far.length).toBeGreaterThan(0);
  });
  it('draws the attack that fails when Kayle has two targets to choose from', () => {
    const swords = puzzles.find(p => p.id === 'swords')!;
    const you = move(move(swords.you, 'Braum', 0), 'Swain', 12);
    const miss = swords.goals[0].test(you);
    expect(miss).toBeTypeOf('string');
    for (const hit of swords.reach(you).hits) expect(miss).toContain(hit.name);
  });
  it('puts what the drawing shows into words, ties included', () => {
    const says = Object.fromEntries(puzzles.map(p => [p.id, [p.says(p.you), p.says(solve(p))]]));
    for (const p of puzzles) for (const you of [p.you, solve(p)]) {
      expect(p.says(you), p.id).toMatch(/^[A-Z].*\.$/);
      // Everyone lit up is named.
      for (const hit of p.reach(you).hits) expect(p.says(you), p.id).toContain(hit.name);
    }
    expect(says.weak[0]).toContain('Braum is the closest enemy to Kayle');
    expect(says.weak[1]).not.toContain('Braum');
    expect(says.janna[0]).not.toContain('Ahri');
    expect(says.janna[1]).toMatch(/crosses .*Ahri/);
    expect(says.mordekaiser[0]).toMatch(/^Mordekaiser pulls .*Jax/);
    expect(says.mordekaiser[1]).toMatch(/of .* and .*, who are equally close/);
  });
  it('says that Jax is pulled for sure when only the places after him are tied', () => {
    const board = puzzles.find(p => p.id === 'mordekaiser')!;
    for (const you of board.you.flatMap(p => [...Array(28).keys()].map(hex => move(board.you, p.name, hex)))) {
      const verdict = board.goals[0].test(you), says = board.says(you);
      const [sure, tie] = says.includes('equally close') ? [says.split(', and ')[0], says.split(' of ').at(-1)!] : [says, ''];
      expect(verdict, says).toEqual(tie.includes('Jax') ? expect.stringContaining('ties') : sure.includes('Jax') ? expect.stringMatching(/always pulled|The four closest/) : true);
    }
    expect(board.goals[0].test(move(board.you, 'Kennen', 4))).toMatch(/always pulled/);
  });
  it('stops a shot at the first unit in its path', () => {
    const board = [{ name: 'Tank', hex: 4 }, { name: 'Carry', hex: 27 }];
    expect(firstHit(spot(27, 'them'), board, board[1]).name).toBe('Tank');
    expect(firstHit(spot(27, 'them'), move(board, 'Tank', 0), board[1]).name).toBe('Carry');
  });
});
