import type { RosterUnit, RoundReading } from '../capture/api';

/** Where one champion stood going into your fights. */
export interface Places {
  name: string;
  fights: number;
  /** Fights by hex, the one with the most first. */
  hexes: { hex: number; fights: number }[];
  /** Rounds in which it stood somewhere else than in the fight before. */
  moved: { game: string; stage: string; at: number }[];
  /** Fights that could be compared with the one before. */
  compared: number;
}

export interface Game { id: string; units: RosterUnit[]; rounds: RoundReading[] }

/** The shared draft: nobody fights. */
export const isCarousel = (stage: string) => stage[0] !== '1' && stage.endsWith('-4');

/** Every champion that has a name, the one with the most fights first. */
export function placesOf(games: Game[]): Places[] {
  const found = new Map<string, Places>();
  for (const { id, units, rounds } of games) {
    const stood = new Map<string, Map<string, number[]>>();
    for (const { name, rounds: at } of units) {
      if (!name) continue;
      const mine = stood.get(name) ?? new Map<string, number[]>();
      stood.set(name, mine);
      for (const [stage, hex] of at) mine.set(stage, [...mine.get(stage) ?? [], hex]);
    }
    const fights = rounds.filter((r) => !isCarousel(r.stage));
    for (const [name, mine] of stood) {
      const places = found.get(name) ?? { name, fights: 0, hexes: [], moved: [], compared: 0 };
      found.set(name, places);
      for (const [i, { stage, board }] of fights.entries()) {
        // Where a fight could not be read, there is no telling when it moved.
        const [now, before] = [mine.get(stage), i ? mine.get(fights[i - 1].stage) : undefined];
        if (now) places.fights += 1;
        for (const hex of new Set(now)) {
          const known = places.hexes.find((h) => h.hex === hex);
          if (known) known.fights += 1; else places.hexes.push({ hex, fights: 1 });
        }
        // With two copies there is no telling which one moved.
        if (now?.length !== 1 || before?.length !== 1) continue;
        places.compared += 1;
        if (now[0] !== before[0]) places.moved.push({ game: id, stage, at: board!.at });
      }
      places.hexes.sort((a, b) => b.fights - a.fights || a.hex - b.hex);
    }
  }
  return [...found.values()].filter((p) => p.fights).sort((a, b) => b.fights - a.fights || a.name.localeCompare(b.name));
}
