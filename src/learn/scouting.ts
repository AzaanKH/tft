import type { ExplorerData } from '../explorer/data';
import { blocked, full, lines, matchup, poolFor, price, watch, type Run, type Unit } from './journey';
import { champion } from './rosters';

export function rivalSummary(s: Run) {
  return (s.rivals ?? []).flatMap((seat, index) => {
    const held = (Object.keys(seat) as Unit[]).filter(id => seat[id]).map(id => `${champion(s, id)} ×${seat[id]}`);
    return held.length ? [`Rival ${index + 1} · ${held.join(', ')}`] : [];
  });
}

/** Which upgrades rivals have made impossible. Once a run is over there is no advice left to give about it. */
export function scarcity(s: Run, ids = watch(s), over = false) {
  const missing = blocked(s, ids);
  if (!missing.length) return;
  if (over) return missing.map(id => `${champion(s, id)} needed ${poolFor(s, id).need} with ${poolFor(s, id).remaining} left.`).join(' ');
  const reasons = missing.map(id => {
    const { short, remaining, need } = poolFor(s, id);
    return `${champion(s, id)} needs ${need} with ${remaining} left. ${short} ${short === 1 ? 'copy has' : 'copies have'} to return.`;
  });
  const available = ids.filter(id => !full(s, id) && !missing.includes(id));
  const path = available.length ? `You can still roll for ${available.map(id => champion(s, id)).join(' or ')}.` :
    'Extra rolls can’t finish these upgrades. Check for a sale, an elimination or a different line.';
  return [...reasons, path].join(' ');
}

/** What rival copies mean for the next roll, or meant for the last one. */
export function scoutHint(s: Run, ids = watch(s), over = false) {
  const warning = scarcity(s, ids, over);
  if (warning) return warning;
  const open = ids.filter(id => !full(s, id));
  const pressured = open.filter(id => poolFor(s, id).held).sort((a, b) => {
    const fractionOut = (u: Unit) => poolFor(s, u).held / (poolFor(s, u).size - s.copies[u]);
    return fractionOut(b) - fractionOut(a);
  });
  if (!pressured.length) return;
  const id = pressured[0];
  const { need, remaining, held } = poolFor(s, id);
  const name = champion(s, id);
  if (over) return `${name} needed ${need} from ${remaining} left, down from ${remaining + held}. Every copy on another bench lowers the odds of each roll.`;
  if (remaining === need) return `You need every remaining ${name}. One more copy on another bench would block the upgrade. What’s your backup?`;
  const pair = open.find(u => u !== id && price(s, u) === price(s, id) && poolFor(s, u).need === need && poolFor(s, u).remaining > remaining);
  if (pair) {
    const easier = champion(s, pair);
    const relevant = matchup(s) === 'frontline' ? ['tank', 'wall', 'guard'] : ['holder', 'carry', 'star'];
    const trade = relevant.includes(pair) ? `Would hitting ${easier} be enough to stop rolling?` :
      `${name} matters more in this fight. How much would you spend past a ${easier} upgrade?`;
    return `Both need ${need}. With ${remaining} ${name} and ${poolFor(s, pair).remaining} ${easier} left, ${easier} is easier to find. ${trade}`;
  }
  const other = open.find(u => u !== id && !poolFor(s, u).held);
  const trade = other && lines[s.line].cost ? `${champion(s, other)} is open. Would that upgrade buy you time to wait for a sale?` :
    'A rival buying more makes waiting riskier. A sale or elimination would free copies. Can you afford another fight?';
  return `${name} needs ${need} from ${remaining} left, down from ${remaining + held}. ${trade}`;
}

// A final board is a record of one player's finish. Never sum those copies as if
// they were all held on the same round. Only compare complete eight-player games.
export function rankedOverlap(data: ExplorerData, name: string) {
  if (data.patch !== '19.2') return;
  const id = data.units.findIndex(u => u.name === name);
  if (id < 0) return;
  const sizes = new Uint8Array(data.matches.length);
  const seen = new Uint8Array(data.matches.length);
  for (const [match, , , units] of data.boards) {
    sizes[match]++;
    if (units.some(([unit]) => unit === id)) seen[match]++;
  }
  let games = 0, shared = 0, played = 0;
  sizes.forEach((count, match) => {
    if (count !== 8) return;
    games++;
    if (seen[match]) played++;
    if (seen[match] > 1) shared++;
  });
  if (played) return { games, played, shared };
}
