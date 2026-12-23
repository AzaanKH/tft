import type { Augment, AugmentList, Gift } from '../src/learn/augments';
import { components } from '../src/learn/itemLessons';
import type { ExplorerData } from '../src/explorer/data';

interface RawAugment { id: string; name: string; description?: string; image?: { full: string } }

const count = (word: string) => /^an?$/i.test(word) ? 1 : Number(word);
/** An anvil shows as many as Portable Forge, whose text says so: "Choose 1 of 4 Artifacts". */
const ANVIL = 4;
const parts = new Set([...Object.values(components), 'Spatula', 'Frying Pan'].map(name => name.toLowerCase()));

/** One thing out of a "Gain a, b and c" list, or nothing if the calculator has no use for it. */
function gift(text: string, items: Map<string, string>, last?: Gift): Gift | undefined {
  const timed = /\s+(?:in \d+ rounds?|after \d+ player combats?)$/i;
  const later = timed.test(text) ? { later: true } : {};
  const said = text.replace(timed, '').replace(/\s+now$/i, '').replace(/^1 of (\d+) /i, '1 of$1 ').trim();
  if (/^another$/i.test(said)) return last && { ...last, count: 1, later: true };
  const slots = said.match(/^\+(\d+) max team size$/i);
  if (slots) return { what: 'slot', count: Number(slots[1]), ...later };
  const [, amount, of, rest] = said.match(/^(\d+|an?) (?:of(\d+) )?(.+)$/i) ?? [];
  if (!amount) return;
  const base = { count: count(amount), ...later };
  const choice = of ? { offers: Number(of) } : {};
  // One that has to match the champion it comes with can't be any emblem, and the text doesn't say which champion.
  if (/^random emblems?$/i.test(rest) || /^emblem of a random trait$/i.test(rest)) return { what: 'emblem', ...base };
  const built = rest.match(/^random completed items?(?: that builds from (.+))?$/i);
  if (built) return { what: 'completed', ...(built[1] && { from: built[1] }), ...base };
  if (/^completed item anvils?$/i.test(rest)) return { what: 'completed', offers: ANVIL, ...base };
  if (/^artifact anvils?$/i.test(rest)) return { what: 'artifact', offers: ANVIL, ...base };
  if (/^(random |more random )*artifacts?$/i.test(rest)) return { what: 'artifact', ...choice, ...base };
  if (/^radiant items?$/i.test(rest)) return { what: 'radiant', ...choice, ...base };
  // Each of these lets you field one more unit.
  if (/^tactician'?s (crown|cape|shield)$/i.test(rest)) return { what: 'slot', ...base };
  const name = items.get(rest.toLowerCase()) ?? items.get(rest.replace(/ item$/i, '').toLowerCase());
  return name && !parts.has(name.toLowerCase()) ? { what: 'item', name, ...base } : undefined;
}

/** Reads the items, emblems and team slots an augment hands you. Anything with another condition is left out. */
export function readGifts(text: string, items: Map<string, string>): Gift[] {
  const gifts: Gift[] = [];
  // Its holder pushes someone off the board, which isn't a gift the calculator can place.
  if (/take up \+\d+ team slot/i.test(text)) return gifts;
  for (const sentence of text.split(/(?<=(?<!B\.F)[.!])\s+/)) {
    const now = sentence.match(/^(?:Gain|Choose) (.+)$/i);
    const then = sentence.match(/^(?:After \d+ (?:player combats?|combats?|rounds?)|On Stage \d-\d), gain (.+)$/i);
    const list = (now ?? then)?.[1].replace(/[.!]$/, '').replace(/, an item which .*/i, '');
    if (!list) continue;
    for (const part of list.split(/,\s*and\s+|,\s*|\s+and\s+/)) {
      const found = gift(part.trim(), items, gifts.at(-1));
      if (found) gifts.push({ ...found, ...(then && { later: true }) });
    }
  }
  return gifts;
}

export function readAugments(raw: RawAugment[], data: ExplorerData, version: string): AugmentList {
  const items = new Map(data.items.map(item => [item.name.toLowerCase(), item.name]));
  // The export has these two by file name only.
  for (const [name, id] of [['manager emblem', 'DA_Manager19_Emblem'], ['hyperpop emblem', 'DA_GlitterBomb19_Emblem']])
    if (items.has(id.toLowerCase())) items.set(name, id);
  const augments = raw.map(({ id, name, description = '', image }): Augment => {
    const text = description.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/’/g, "'")
      // Some name the tournament their designer won.
      .replace(/ [A-Z][\w' ]+ (?:Championship|Crown), \d{4}$/, '').trim();
    return { id, name, text, ...(image && { image: `tft-augment/${image.full}` }), gifts: readGifts(text, items) };
  });
  return { patch: data.patch, version, augments: augments.sort((a, b) => a.name.localeCompare(b.name)) };
}
