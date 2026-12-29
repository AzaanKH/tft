import type { RoundReading, Timeline } from '../capture/api';
import { xpNeeded } from '../learn/journey';
import { interest, planFor, shopOdds, type Cost } from '../learn/rolling';
import type { Answer, Step } from './guide';

type Call = NonNullable<Step['call']>;
type XP = Call['xp'];

/** The visible bar is authoritative. Later bars are estimates using the
 * same adjustment to the reference table. Round once so extra XP carries. */
function neededTo(level: number, xp: NonNullable<XP>, target: number) {
  const adjustment = xp.need - xpNeeded[level];
  let needed = xp.need - xp.have;
  for (let l = level + 1; l < target; l++) needed += Math.max(1, xpNeeded[l] + adjustment);
  return needed;
}

export function levelOffer(pause: RoundReading, xp: XP, levels = 1) {
  if (!xp || xp.have >= xp.need || pause.goldStart == null || !pause.levelStart || pause.levelStart >= 10) return;
  const level = pause.levelStart + levels;
  if (level > 10 || levels < 1) return;
  const cost = Math.ceil(neededTo(pause.levelStart, xp, level) / 4) * 4;
  const bank = pause.goldStart - cost;
  return { cost, bank, level, interestLost: bank < 0 ? undefined : interest(pause.goldStart) - interest(bank) };
}

/** Earliest affordability under plain income, independent of the actual later purchases. */
export function saveForNine(rounds: RoundReading[], from: number, pause: RoundReading, xp: NonNullable<Step['call']>['xp']) {
  if (!xp || !levelOffer(pause, xp) || !pause.levelStart || pause.levelStart >= 9 || pause.goldStart == null) return;
  let needed = neededTo(pause.levelStart, xp, 9);
  let gold = pause.goldStart;
  for (const r of rounds.slice(from)) {
    if (r.stage.endsWith('-4')) continue;
    const price = Math.max(0, Math.ceil(needed / 4) * 4);
    if (gold >= price) return { stage: r.stage, price, bank: gold - price };
    gold += 5 + interest(gold);
    needed -= 2;
  }
}

export function planningGold(t: Timeline, index: number, second: number) {
  const board = t.rounds[index].board;
  if (board && board.at >= second) return t.gold.findLast(([at]) => at <= board.at)?.[1] ?? undefined;
}

/** Old saved options only have a label, so avoid treating 'at level 8'
 * and 'save for 9' as spending XP now. */
export function immediateLevel(option: Call['options'][number]) {
  if (option.targetLevel) return option.targetLevel;
  const match = option.label.match(/\b(?:level(?: up)?(?: to)?|push(?: for| to)?|hit|go)\s*(?:lv\.?\s*)?(10|[2-9])\b(?![ -](?:star|copies|units|cost))/i);
  if (match && !/\b(?:at|stay|remain|roll at|save for|hold for|wait for) level\b/i.test(option.label)) return +match[1];
}

export function rollState(pause: RoundReading, call?: Call, answer?: Answer) {
  const option = answer?.choice == null ? undefined : call?.options[answer.choice];
  const target = option ? immediateLevel(option) : answer?.plannedLevel;
  if (!target && !option?.xpSpend && (!option || option.kind !== 'level' || /\b(save|wait|hold for)\b/i.test(option.label))) return pause;
  const offer = levelOffer(pause, call?.xp, target && pause.levelStart ? target - pause.levelStart : 1);
  return offer && offer.bank >= 0 ? { ...pause, levelStart: offer.level, goldStart: offer.bank } : pause;
}

/** A price is supplied only for a named unit that the player confirms is a pair. */
export function targetOdds(opening: RoundReading, answer?: Answer, call?: Call) {
  const pause = rollState(opening, call, answer);
  // A free-text play may include XP purchases. Require an explicit rolling level.
  if (answer?.play && answer.choice == null && (answer.plannedLevel == null || answer.plannedLevel !== pause.levelStart)) return;
  if (!answer || pause.goldStart == null || !pause.levelStart || !shopOdds[pause.levelStart] || answer.floor == null) return;
  const pairs: Cost[] = [];
  if (answer.frontline && answer.frontCost) pairs.push(answer.frontCost);
  if (answer.backline && answer.backCost) pairs.push(answer.backCost);
  if (!pairs.length || (answer.frontline && !answer.frontCost) || (answer.backline && !answer.backCost)) return;
  const goal = answer.stop === 'both' ? 2 : 1;
  if (pairs.length < goal) return;
  const budget = pause.goldStart - answer.floor;
  if (budget <= 0) return;
  const plan = planFor({ level: pause.levelStart, gold: budget, goal, pairs, wide: false, contested: 0 }, Infinity);
  return { level: pause.levelStart, rolls: plan.cap, reserve: plan.reserve, chance: Math.round(plan.success * 100), goal };
}

/** Replay recorded changes with one different closing bank and health total.
 * Stop a line once it would require a different purchase or another life. */
export function project(rounds: RoundReading[], from: number, bank: number, health: number, fightBank?: number) {
  let goldDelta = 0, hpDelta = 0;
  let goldKnown = true, alive = true;
  return rounds.map((r, i): { hp?: number; gold?: number } => {
    if (i < from || !alive) return {};
    const hp = r.hpEnd === undefined ? undefined : i === from ? health : Math.min(100, r.hpEnd + hpDelta);
    if (hp !== undefined) {
      hpDelta = hp - r.hpEnd!;
      alive = hp > 0;
    }
    // The carousel often covers the bank. Carry the last known difference across
    // the gap without inventing a payment or losing the rest of the trace.
    if (r.goldEnd === undefined || !goldKnown) return { hp };
    const offset = i === from && fightBank != null ? r.goldEnd - fightBank : 0;
    const gold = i === from ? bank + offset : r.goldEnd + goldDelta;
    if (gold < 0) {
      goldKnown = false;
      return { hp };
    }
    goldDelta = gold - r.goldEnd + interest(gold - offset) - interest(r.goldEnd - offset);
    return { gold, hp };
  });
}

/** Preserve option indexes on saved calls, even when hiding a bad suggestion. */
export function playable(call: NonNullable<Step['call']>, pause: RoundReading, index: number) {
  const { kind, xpSpend, targetLevel } = call.options[index];
  const label = call.options[index].label.replace(/\bexperience\b/gi, 'XP');
  const offer = levelOffer(pause, call.xp);
  // Saved questions predate structured XP fields. "At level 8" describes
  // the current board, and "save for 9" describes a later purchase.
  const amount = label.match(/(\d+)\s*(?:g(?:old)?\s*)?(?:(?:of|on|in|into|for|worth of)\s+)?xp\b/i)
    ?? label.match(/\bxp\s*(?:for|with|·|:)\s*(\d+)\s*g/i);
  const level = immediateLevel(call.options[index]);
  const explicit = !!xpSpend || !!amount || /\b(?:buy|spend|sink|dump|put)\b[^,]*\bxp\b/i.test(label);
  const later = /\b(?:save|hold|bank|greed|wait|econ|stay|sit|delay|skip leveling|skip xp)\b/i.test(label);
  const active = level != null && level !== pause.levelStart;
  if (!explicit && !active && later) return true;
  if (!explicit && !targetLevel && !active && kind !== 'level') return true;
  if (!offer) return false;
  const target = level ?? offer.level;
  const purchase = target === offer.level ? offer : target === offer.level + 1 ? levelOffer(pause, call.xp, 2) : undefined;
  if (!purchase || purchase.bank < 0) return false;
  if (xpSpend != null && xpSpend !== purchase.cost) return false;
  return !amount || +amount[1] === purchase.cost;
}
