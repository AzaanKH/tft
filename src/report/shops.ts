import { sameName, type RoundReading, type ShopOffer, type Timeline } from '../capture/api';
import { roundAt } from '../film/timeline';

/** A champion on a card in one of your shops. */
export interface Copy { at: number; stage: string; bought: boolean }

/** The free shop comes as the last fight ends, a moment before the round counter moves on. */
const EARLY = 5;
const stageOfShop = (rounds: RoundReading[], { at }: ShopOffer) => roundAt(rounds, at + EARLY).stage;

/** The shops of a game. One that comes once it is over is nobody's choice. */
const during = ({ rounds, shops = [] }: Timeline) => shops.filter((shop) => shop.at < rounds.at(-1)!.end - EARLY);

/** How many shops came up in each round, in order. Rounds without any are left out. */
export function shopsByRound(timeline: Timeline): Map<string, number> {
  const count = new Map<string, number>();
  for (const shop of during(timeline)) {
    const stage = stageOfShop(timeline.rounds, shop);
    count.set(stage, (count.get(stage) ?? 0) + 1);
  }
  return count;
}

/** The champions you bought, by round, in order. */
export function boughtByRound(timeline: Timeline): Map<string, string[]> {
  const bought = new Map<string, string[]>();
  for (const { cards, bought: taken } of timeline.shops ?? []) {
    for (const [card, at] of taken) {
      const { stage } = roundAt(timeline.rounds, at + EARLY);
      bought.set(stage, [...bought.get(stage) ?? [], cards[card]]);
    }
  }
  return bought;
}

/** Every time the shop offered a champion, in order. */
export const copiesOf = (timeline: Timeline, champion: string): Copy[] => during(timeline).flatMap((shop) =>
  shop.cards.flatMap((name, card) => (name && sameName(name, champion) ? [{ at: shop.at, stage: stageOfShop(timeline.rounds, shop), bought: shop.bought.some(([c]) => c === card) }] : [])));
