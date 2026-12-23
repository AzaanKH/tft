import {
  budget, choices, finished, full, levelPrice, lines, matchup, playTurn, poolFor, pressure, stage, targets, targetText, units,
  type Outcome, type Plan, type Run, type Unit,
} from './journey';
import { champion, comps } from './rosters';
import { tempoGoal } from './tempo';
import { scarcity, scoutHint } from './scouting';

const left = (s: Run, id: Unit) => units[id].goal - s.copies[id];
const copies = (n: number) => `${n} ${n === 1 ? 'copy' : 'copies'}`;
const progress = (s: Run, id: Unit) => full(s, id)
  ? `${champion(s, id)} ${units[id].goal === 9 ? 3 : 2}★` : targetText(s, id);

export function spot(s: Run): [string, string] {
  const [carry, tank] = comps[s.line].duo;
  const front = matchup(s) === 'frontline';
  const limited = scarcity(s);
  if (limited) return ['Who can still upgrade?', limited];
  if (lines[s.line].cost) {
    const missing = full(s, 'star') ? 'guard' : full(s, 'guard') ? 'star' : undefined;
    if (missing) {
      const name = champion(s, missing);
      const done = missing === 'star' ? tank : carry;
      const need = left(s, missing);
      const job = missing === 'star' ? `${done} buys time, but ${name} still needs to finish their tank.` :
        `${done} has the damage. Can ${name} survive their next cast?`;
      return [`${name} is ${copies(need)} away`, `${job} Stay at level ${s.level}. How deep do you roll for the second 3★?`];
    }
    const story = front ? `Their burst tests ${tank}. Can ${carry} get another cast?` :
      `Their tank keeps surviving the last cast. Can ${carry} finish the fight?`;
    if (s.copies.star === 8 && s.copies.guard === 8) return ['Two upgrades within reach', `${story} A shop with both costs ${lines[s.line].cost * 2}g plus the refresh.`];
    return [`${carry} and ${tank} · how deep?`, `${story} ${carry} needs ${copies(left(s, 'star'))} and ${tank} needs ${left(s, 'guard')}.`];
  }
  if (!s.turn) return ['Three pairs. Roll or save?',
    (s.fragile ? front ? `${champion(s, 'tank')} fell before ${champion(s, 'holder')} could cast again.` :
      `${champion(s, 'holder')} couldn’t finish their tank before overtime.` :
      `${champion(s, 'holder')} is getting two casts. Your last loss was by one unit.`) +
    ` How much would you spend before switching to ${carry}?`];
  if (s.turn === 1) {
    const pairs = targets(s).filter(u => !full(s, u)).map(u => champion(s, u));
    return [pairs.length ? 'Another roll before stage 4?' : 'Your pairs are upgraded',
      pairs.length ? `Still paired up · ${pairs.join(', ')}. ${full(s, 'tank') ? 'Your upgraded tank buys another cast.' : champion(s, 'tank') + ' is still 1★.'} How much is another hit worth?` :
        'Do these upgrades buy enough time to keep the bank intact?'];
  }
  if (s.level === 7) {
    const cash = budget(s, 8);
    if (cash < 0) return ['Short on XP gold', `You’re ${-cash}g away from 8. How expensive was your stage 3 search?`];
    if (cash < 6) return ['Can one more slot hold?', `You’d have ${cash}g after XP. One refresh and a four-cost take 6g.`];
    return ['The lobby is going 8',
      `Level 8 costs ${levelPrice(s)}g and leaves ${cash}g. Would you roll for ${carry} and ${tank} now or save for a bigger search?`];
  }
  const open = targets(s).filter(id => !full(s, id));
  const { nine } = lines[s.line];
  if (!open.length && nine) {
    const cash = budget(s, 9);
    return cash < 0 ? ['Both upgrades are in. Push for 9?', `Level 9 is ${-cash}g away. Every roll from here delays the slot for ${nine}.`] :
      ['The ninth slot is funded', `Buying 9 leaves ${cash}g. Is a stronger board worth more than the interest this round?`];
  }
  if (!open.length) return ['Both upgrades are in', 'How much of your next level can you afford after this stretch?'];
  return ['How much deeper?', `${open.map(id => `${champion(s, id)} needs ${copies(left(s, id))}`).join('. ')} for 2★. ${front ? 'Their burst tests your frontline.' : 'Their tanks test your damage.'}`];
}

// Base the review on the information available at the decision. The reveal separately
// shows the outcome, including situations where good reasoning led to a missed shop.
export function lesson(o: Outcome) {
  const s = o.before;
  const cost = lines[s.line].cost;
  const risk = pressure(s);
  const [carry, tank] = comps[s.line].duo;
  const over = finished(o.after);
  const limited = scarcity(s, targets(s, o.playedLevel), over) ?? scarcity(s, undefined, over);
  if (limited) return `${limited} ${!o.after.hp ? 'Rewind to look for another way to protect HP.' :
      over ? 'That was the last decision of this run.' : 'Recheck before the next decision.'}`;
  if (!o.after.hp) return `The fight on ${o.ticks.at(-1)!.round} ended the run. Rewind to the last round where you could afford to roll. Which upgrade would have helped against this opponent?`;
  if (cost) {
    const open = targets(s).filter(id => !full(s, id));
    const finish = o.hits.filter(h => h.copies === 9);
    const plan = o.plan;
    const trade = plan.id === 'hold' ? `At ${s.gold}g there wasn’t a spare 2g above 50. Rebuilding traded a fight for another income round.` :
      plan.id === 'light' ? `You spent the surplus above 50g. ${o.bankAfterRolls < 50 ? 'Buying a hit crossed the interest line.' : 'Saving the surplus would have earned no extra interest.'}` :
        risk * 2 >= s.hp ? over ? 'Two losses like this would have ended the run, so a hit mattered more than interest.' : 'Two more losses like this could end your run. A hit now matters more than interest you may never collect.' :
          `A deeper roll gave you more chances. ${o.bankAfterRolls >= 50 ? 'You stopped before losing any interest.' : over ? 'With no round left to rebuild, that cost you nothing.' : 'It takes longer to rebuild the next roll budget.'}`;
    if (full(o.after, 'star') && full(o.after, 'guard')) {
      const last = finish.at(-1)!;
      return `${champion(s, last.unit)} completed the pair ${last.roll ? 'before combat' : 'in the free shop'} on ${last.round}. Both itemized units are 3★. From here the gold goes into levels.`;
    }
    if (open.length === 1) {
      const id = open[0];
      const relevant = (matchup(s) === 'frontline') === (id === 'guard');
      return `${champion(s, id)} was ${copies(left(s, id))} away. ${relevant ? 'That upgrade directly answers this matchup.' : over ? 'Your completed upgrade had to carry this fight.' : 'Your completed upgrade buys time to slow roll.'} ${trade}`;
    }
    const helpful = matchup(s) === 'frontline' ? 'guard' : 'star';
    const near = s.copies.star >= s.copies.guard ? 'star' : 'guard';
    const priority = scoutHint(s, undefined, over) ?? (s.copies.star === s.copies.guard ? `Both were equally close. ${champion(s, helpful)} helps more against this opponent.` :
      near === helpful ? `${champion(s, near)} was closer to 3★ and helps more in this fight.` :
        `${champion(s, near)} was closer to 3★, but ${champion(s, helpful)} helps more against this opponent.`);
    const scope = o.plan.focus === 'both' ? `A refresh with both units costs ${2 + cost * 2}g including purchases.` :
      `Skipping ${champion(s, o.plan.focus === 'carry' ? 'guard' : 'star')} saves ${cost}g per copy but gives up a second way to hit.`;
    if (finish.length) {
      const other = finish[0].unit === 'star' ? 'guard' : 'star';
      const pool = poolFor(o.after, other);
      if (over) return `${champion(s, finish[0].unit)} hit 3★. ${champion(s, other)} was still ${copies(left(o.after, other))} away when the run ended. ${trade}`;
      if (pool.held) return `${champion(s, finish[0].unit)} hit 3★. You still need ${pool.need} ${champion(s, other)} from ${pool.remaining} left. Does that first hit buy time for a rival to sell? ${trade}`;
      return `${champion(s, finish[0].unit)} hit 3★. ${champion(s, other)} needs ${copies(left(o.after, other))}. Keep rolling at ${o.after.level} for the other core upgrade. ${trade}`;
    }
    return `${priority} ${scope} ${trade}`;
  }
  if (s.turn < 2) {
    const open = targets(s).filter(id => !full(s, id));
    if (!open.length) return 'The immediate upgrades are in. The next decision is how soon to pay for an extra unit.';
    const preferred = matchup(s) === 'frontline' ? 'tank' : 'holder';
    const threat = risk <= 3 ? 'A close fight limits how much HP even a useful hit can save.' :
      `At about ${risk} HP a fight, a hit on ${champion(s, open.includes(preferred) ? preferred : open[0])} could buy another round.`;
    return `${threat} ${open.length === 1 ? 'Only one pair is left.' : `${open.length} pairs give you several ways to improve.`} Three refreshes take 6g before units. Saving keeps that gold for ${carry} and ${tank}.`;
  }
  const open = targets(s, 8).filter(id => !full(s, id));
  if (o.plan.levelUp && o.playedLevel === 9)
    return `You bought 9 on ${stage(s)} with ${budget(s, 9)}g left. ${open.length ? `${open.map(id => champion(s, id)).join(' and ')} still ${open.length === 1 ? 'needs' : 'need'} 2★, so that gold can’t roll this round.` : `${lines[s.line].nine} joins a board that already has both upgrades.`}`;
  if (!open.length && over) return 'Both targets are upgraded, and that was the last decision of this run.';
  if (!open.length) return `Both targets are upgraded. ${lines[s.line].nine && s.level === 8 ? 'Gold you save now goes toward the ninth slot.' : 'The next chunk of gold can fund another slot.'}`;
  const cash = budget(s, 8);
  return `${cash < 6 ? 'There was little room to buy units after XP.' : `You had ${cash}g to work with at ${Math.max(8, o.playedLevel)}.`} ${open.length === 1 ? 'One target makes each refresh more speculative.' : 'Either upgrade can improve the board.'} ${risk * 3 >= s.hp ? 'Waiting risked most of your remaining HP.' : over ? 'There was no later shop to wait for.' : 'Waiting buys more shops if you can absorb the losses.'}`;
}

export function resultText(o: Outcome) {
  const s = o.after;
  if (!s.hp) return `Eliminated on ${o.ticks.at(-1)!.round}`;
  const hits = o.hits.filter(h => h.copies === units[h.unit].goal);
  if (hits.length) return hits.map(h => `${champion(s, h.unit)} ${h.copies === 9 ? 3 : 2}★${hits.length > 1 ? '' : h.roll ? ` on roll ${h.roll}` : ` in the ${h.round} free shop`}`).join(' · ');
  if (o.hits.length) return [...new Set(o.hits.map(h => h.unit))].map(id => targetText(s, id)).join(' · ');
  if (!o.rolls) return o.plan.levelUp ? `Level ${o.playedLevel} · no paid rolls` : 'You banked the gold';
  return `No hit in ${o.rolls} ${o.rolls === 1 ? 'roll' : 'rolls'}`;
}

// Only project the XP budget before the leveling window. Once there, compare actual
// gold and board strength rather than pretending both players spent gold on XP.
export function compare(o: Outcome, alternative?: Plan['id']) {
  const s = o.before;
  const options = choices(s, o.plan.focus).filter(p => p.id !== o.plan.id);
  const preferRoll = lines[s.line].cost || o.plan.id === 'hold';
  const other = options.find(p => p.id === alternative) ??
    (preferRoll ? options.find(p => p.id === 'light') ?? options.find(p => p.id === 'deep') : undefined) ?? options[0];
  if (!other) return;
  const target = lines[s.line].cost ? 0 : s.turn < 2 ? 8 : lines[s.line].nine && s.level < 9 && stage(s) < '5-5' ? 9 : 0;
  const toTurn = target === 9 ? lines[s.line].stages.indexOf('5-5') : target === 8 ? 2 : 0;
  function project(outcome: Outcome) {
    let end = outcome.after;
    let income = outcome.interest;
    while (end.turn < toTurn && !finished(end)) {
      const plans = choices(end);
      const following = playTurn(end, plans.find(p => p.id === 'level') ?? plans[0]);
      end = following.after;
      income += following.interest;
    }
    return { outcome, end, income, cash: target ? budget(end, target) : end.gold };
  }
  const actual = project(o);
  const counter = project(playTurn(s, other));
  return { actual, counter, target, options, projected: toTurn > s.turn + 1,
    checkpoint: lines[s.line].stages[Math.max(toTurn, s.turn + 1)] };
}

export function laterRolls(comparison: NonNullable<ReturnType<typeof compare>>) {
  const { actual, counter, target, checkpoint } = comparison;
  if (!target || !actual.end.hp || !counter.end.hp) return;
  if (target === 9) return actual.end.level === 9 ? `On ${checkpoint}, you’d already be level 9.` :
    actual.cash < 0 ? `On ${checkpoint}, you’d be ${-actual.cash}g short of level 9.` :
      `On ${checkpoint}, you could buy level 9 with ${actual.cash}g left.`;
  const limited = scarcity(actual.end, targets(actual.end, target));
  if (limited) return limited;
  const reserve = (s: Run) => left(s, 'carry') * 4;
  const rolls = (path: typeof actual) => Math.floor((path.cash - reserve(path.end)) / 2);
  const goal = `${champion(actual.end, 'carry')} 2★`;
  if (rolls(actual) < 1)
    return `On ${checkpoint}, you’d need ${reserve(actual.end) + 2 - actual.cash}g more for one refresh and the remaining copies of ${goal}.`;
  const instead = rolls(counter) >= 0 ? ` instead of ${rolls(counter)}` : '';
  return `Reserving ${reserve(actual.end)}g for ${goal} leaves ${rolls(actual)} paid ${rolls(actual) === 1 ? 'roll' : 'rolls'}${instead} if you skip other buys.`;
}

export function recap(history: Outcome[]) {
  const s = history.at(-1)!.after;
  const goal = lines[s.line].cost ? s.level : 8;
  const summary = targets(s, goal).map(id => progress(s, id)).join(' · ');
  // A recap follows the last decision, so it gives no advice about the next one.
  const limited = scarcity(s, targets(s, goal), true);
  if (limited) return `${summary}. ${limited}`;
  if (!s.hp) return `${summary}. Where would you have traded gold for another fight?`;
  const tempo = tempoGoal(s);
  if (tempo) {
    const hits = history.flatMap(o => o.hits).filter(h => h.copies === 9);
    const timing = hits.map(h => `${champion(s, h.unit)} 3★ on ${h.round}`).join(' · ');
    if (hits.length === 2) {
      const pace = hits[1].round < tempo.first ? 'Ahead of the practice window.' :
        hits[1].round <= tempo.both ? 'Both hit inside the tempo target.' : 'Both hit after the tempo target.';
      return `${timing}. ${pace} The next level would have cost ${levelPrice(s)}g.`;
    }
    return `${timing || summary}. ${hits.length ? progress(s, full(s, 'star') ? 'guard' : 'star') + ' remaining. ' : ''}The ${tempo.both} checkpoint passed. Did you have room to spend deeper before the lobby spiked?`;
  }
  const reached = history.find(t => t.playedLevel === goal);
  const last = history.find(t => t.playedLevel === 9);
  const nine = !lines[s.line].nine ? '' : last ? ` Level 9 came on ${stage(last.before)}.` :
    budget(s, 9) >= 0 ? ' You ended with enough gold for level 9.' : ` You finished ${-budget(s, 9)}g short of level 9.`;
  return reached ? `${summary}. You reached ${goal} on ${stage(reached.before)} with ${budget(reached.before, goal)}g after XP.${nine}` :
    `You stayed at level ${s.level}. ${budget(s, goal) >= 0 ? `You ended with enough for ${goal}, and ${budget(s, goal)}g to spare.` : `You ended ${-budget(s, goal)}g short of ${goal}.`} Did the earlier upgrades buy you time?`;
}
