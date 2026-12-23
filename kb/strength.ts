import type { ExplorerData } from '../src/explorer/data';
import { chance, features, fewest, itemCount, unitFeatures, type Fighter, type StrengthModel, type TraitRule } from '../src/learn/strength';

type Row = { place: number; board: Fighter[] };

/** Solves a symmetric system in place. Small and dense, so plain elimination will do. */
function solve(matrix: Float64Array[], right: number[]) {
  const n = right.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(matrix[r][i]) > Math.abs(matrix[pivot][i])) pivot = r;
    [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
    [right[i], right[pivot]] = [right[pivot], right[i]];
    for (let r = i + 1; r < n; r++) {
      const by = matrix[r][i] / matrix[i][i];
      if (!by) continue;
      for (let c = i; c < n; c++) matrix[r][c] -= by * matrix[i][c];
      right[r] -= by * right[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) right[i] -= matrix[i][c] * right[c];
    right[i] /= matrix[i][i];
  }
  return right;
}

/**
 * Works out who has which trait. The export has no roster, but it has the count of every active trait on every board,
 * and only one roster adds up to all of them. A trait that no roster explains, such as Collab, is left out.
 */
export function learnTraits(data: ExplorerData): TraitRule[] {
  const emblems = data.items.flatMap((item, i) => item.kind === 'emblem' || /_Emblem$/.test(item.id) ? [i] : []);
  const width = data.units.length + emblems.length;
  return data.traits.flatMap((trait, t): TraitRule[] => {
    const rows = data.boards.flatMap(board => {
      const active = board[4].find(([id]) => id === t);
      return active ? [{ units: board[3], count: active[1] }] : [];
    });
    if (rows.length < 50) return [];
    const steps = [...new Set(data.boards.flatMap(b => b[4].filter(([id]) => id === t).map(([, , step]) => step)))]
      .map(step => Math.min(...data.boards.flatMap(b => b[4].filter(([id, , s]) => id === t && s === step).map(([, n]) => n))));
    for (const byStars of [false, true]) {
      const sample = rows.map(({ units, count }) => {
        const x = new Map<number, number>();
        for (const [unit, stars, items] of units) {
          x.set(unit, Math.max(x.get(unit) ?? 0, byStars ? stars : 1));
          for (const item of items) {
            const k = emblems.indexOf(item);
            if (k >= 0) x.set(data.units.length + k, (x.get(data.units.length + k) ?? 0) + (byStars ? stars : 1));
          }
        }
        return { x: [...x], count };
      });
      const matrix = Array.from({ length: width }, (_, i) => { const row = new Float64Array(width); row[i] = .5; return row; });
      const right = Array<number>(width).fill(0);
      for (const { x, count } of sample) for (const [i, a] of x) {
        right[i] += a * count;
        for (const [j, b] of x) matrix[i][j] += a * b;
      }
      const member = solve(matrix, right).map(w => w > .75);
      const adds = sample.map(({ x, count }) => x.reduce((n, [i, a]) => n + (member[i] ? a : 0), 0) === count);
      const share = (of: boolean[]) => of.filter(Boolean).length / of.length;
      if (share(adds) < .97) continue;
      // Sona joins a different band each game, so her own boards don't add up. Leave out anyone like that.
      const units = data.units.filter((_, i) => member[i] && share(adds.filter((_, k) => sample[k].x.some(([j]) => j === i))) > .95).map(u => u.id);
      // One champion's own trait says nothing the champion doesn't.
      if (units.length < 2) return [];
      const emblem = emblems.find((_, k) => member[data.units.length + k]);
      return [{ name: trait.name, units, ...(emblem !== undefined && { emblem: data.items[emblem].name }), ...(byStars && { byStars }), steps: [...new Set(steps)].sort((a, b) => a - b) }];
    }
    return [];
  });
}

/** Logistic regression on the difference between two boards from one game, with a pull toward zero. */
function fit(games: Row[][], rules: TraitRule[], pull: number, rounds = 220) {
  const index = new Map<string, number>();
  const encoded = games.map(game => game.map(({ place, board }) => ({ place, ids: features(board, rules).map(key => {
    if (!index.has(key)) index.set(key, index.size);
    return index.get(key)!;
  }) })));
  // Most of two boards cancels out, so keep only what differs.
  const pairs = encoded.flatMap(game => game.flatMap(a => game.filter(b => b.place > a.place).map(b => {
    const by = new Map<number, number>();
    for (const i of a.ids) by.set(i, (by.get(i) ?? 0) + 1);
    for (const i of b.ids) by.set(i, (by.get(i) ?? 0) - 1);
    const kept = [...by].filter(([, n]) => n);
    return { ids: Int32Array.from(kept, ([i]) => i), by: Float64Array.from(kept, ([, n]) => n) };
  })));
  const size = index.size;
  const stacks = [...index].filter(([key]) => key.startsWith('+')).map(([, i]) => i);
  const [w, m, v, g] = Array.from({ length: 4 }, () => new Float64Array(size));
  for (let round = 1; round <= rounds; round++) {
    for (let i = 0; i < size; i++) g[i] = w[i] * pull / pairs.length;
    for (const { ids, by } of pairs) {
      let z = 0;
      for (let k = 0; k < ids.length; k++) z += w[ids[k]] * by[k];
      const miss = (1 - chance(z)) / pairs.length;
      for (let k = 0; k < ids.length; k++) g[ids[k]] -= miss * by[k];
    }
    const rate = .03 * (1 - round / (rounds + 1)) + .002;
    for (let i = 0; i < size; i++) {
      m[i] = .9 * m[i] + .1 * g[i];
      v[i] = .999 * v[i] + .001 * g[i] * g[i];
      w[i] -= rate * (m[i] / (1 - .9 ** round)) / (Math.sqrt(v[i] / (1 - .999 ** round)) + 1e-8);
    }
    for (const i of stacks) if (w[i] < 0) w[i] = 0;
  }
  return Object.fromEntries([...index].map(([key, i]) => [key, w[i]]));
}

const total = (board: Fighter[], rules: TraitRule[], weights: Record<string, number>) => features(board, rules).reduce((n, key) => n + (weights[key] ?? 0), 0);

export function learnStrength(data: ExplorerData, folds = 5, pull = 30): StrengthModel {
  const rules = learnTraits(data);
  const byGame = new Map<number, Row[]>();
  for (const [match, place, , units] of data.boards) {
    const board = units.map(([unit, stars, items]) => ({ unit: data.units[unit].id, cost: data.units[unit].cost, stars, items: items.map(i => data.items[i].name) }));
    byGame.set(match, [...byGame.get(match) ?? [], { place, board }]);
  }
  // Boards that lose early look nothing like the ones you compare, so learn from the top four only.
  const all = [...byGame.values()].filter(g => g.length === 8).map(g => g.filter(r => r.board.length >= fewest));
  const games = all.map(g => g.filter(r => r.place <= 4));
  if (games.length < 200) throw new Error('Needs at least 200 complete games on this patch.');
  const seen: { z: number; first: boolean }[] = [];
  // How it does on the boards it didn't learn from, since your own game can end 5th or lower.
  const both: number[] = [], one: number[] = [];
  for (let fold = 0; fold < folds; fold++) {
    const weights = fit(games.filter((_, i) => i % folds !== fold), rules, pull);
    for (const game of all.filter((_, i) => i % folds === fold)) {
      const marks = game.map(({ place, board }) => ({ place, z: total(board, rules, weights) }));
      for (const a of marks) for (const b of marks) if (a.place < b.place) {
        if (b.place <= 4) seen.push({ z: a.z - b.z, first: a.place === 1 && b.place === 2 });
        else (a.place > 4 ? both : one).push(a.z - b.z);
      }
    }
  }
  // The scale that makes the games it never saw most likely.
  let scale = 1, best = Infinity;
  for (let s = .3; s <= 1.5; s += .01) {
    const loss = seen.reduce((n, { z }) => n - Math.log(chance(z * s)), 0);
    if (loss < best) [best, scale] = [loss, s];
  }
  const check = (gaps: number[]) => {
    const sorted = gaps.map(z => { const p = chance(z * scale); return { said: Math.max(p, 1 - p), right: p > .5 }; });
    return [.5, .6, .7, .8, .9].map((from, i, steps) => {
      const group = sorted.filter(s => s.said >= from && s.said < (steps[i + 1] ?? 2));
      const mean = (f: (s: typeof group[number]) => number) => Math.round(group.reduce((n, s) => n + f(s), 0) / (group.length || 1) * 1000) / 1000;
      return { from, said: mean(s => s.said), was: mean(s => +s.right), pairs: group.length };
    });
  };
  const close = seen.filter(s => s.first);
  const weights = fit(games, rules, pull);
  const units = games.flatMap(g => g.flatMap(r => r.board));
  const typical = [0, 1, 2, 3].map(count => {
    const like = units.filter(f => itemCount(f) === count);
    return like.reduce((n, f) => n + unitFeatures(f).reduce((t, key) => t + (weights[key] ?? 0), 0), 0) / (like.length || 1);
  });
  return {
    patch: data.patch, games: games.length, boards: games.flat().length, traits: rules, scale: Math.round(scale * 100) / 100, typical,
    weights: Object.fromEntries(Object.entries(weights).filter(([, w]) => Math.abs(w) > .001).map(([key, w]) => [key, Math.round(w * 1e4) / 1e4])),
    checks: check(seen.map(s => s.z)), lower: { both: check(both), one: check(one) }, close: Math.round(close.filter(s => s.z > 0).length / close.length * 1000) / 1000,
  };
}
