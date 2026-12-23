import { transaction, type Db } from './db';

const BASE = 'https://raw.communitydragon.org';

interface RawChampion {
  apiName: string;
  name: string;
  cost: number;
  traits: string[];
  stats: Record<string, number | null>;
  ability?: { name?: string; desc?: string; variables?: { name: string; value: number[] | null }[] };
}
interface RawTrait {
  apiName: string;
  name: string;
  desc?: string;
  effects: { minUnits: number; maxUnits: number; style: number; variables: Record<string, number | null> }[];
}
interface RawItem {
  apiName: string;
  name: string | null;
  desc?: string | null;
  effects?: Record<string, number | null>;
  composition?: string[];
  tags?: string[];
}
interface RawSetData {
  number: number;
  mutator: string;
  champions: RawChampion[];
  traits: RawTrait[];
  items?: string[];
  augments?: string[];
}
export interface RawTftData {
  items: RawItem[];
  setData: RawSetData[];
}

export type ItemKind =
  | 'component' | 'completed' | 'radiant' | 'artifact' | 'emblem' | 'augment' | 'consumable' | 'other';

/** "16.22.8348910+branch..." or a Riot game_version string -> "16.22". */
export function patchOf(version: string): string | undefined {
  return /(\d+\.\d+)\.\d/.exec(version)?.[1];
}

/** CommunityDragon replaces unknown variable names with `{fnv1a32(lowercase name)}`. */
export function hashKey(name: string): string {
  let hash = 0x811c9dc5;
  for (const char of name.toLowerCase()) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `{${hash.toString(16).padStart(8, '0')}}`;
}

type VarValue = number | number[] | null | undefined;

function lookup(vars: Record<string, VarValue>, name: string): VarValue {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(vars)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return vars[hashKey(name)];
}

function fmt(value: number) {
  return String(Math.round(value * 100) / 100);
}

/**
 * Turn tooltip markup into plain text, substituting `@Var@` and `@Var*100@`.
 * Array values are per-star (index 1..3). Unresolved names stay as `[Var]`.
 */
export function renderText(desc: string | null | undefined, vars: Record<string, VarValue>): string {
  if (!desc) return '';
  return desc
    .replace(/@([A-Za-z0-9_:.]+?)(?:\*(\d+(?:\.\d+)?))?@/g, (_match, name: string, factor?: string) => {
      const value = lookup(vars, name);
      const scale = factor ? Number(factor) : 1;
      if (typeof value === 'number') return fmt(value * scale);
      if (Array.isArray(value)) {
        const stars = value.slice(1, 4).map((entry) => fmt(entry * scale));
        return new Set(stars).size === 1 ? stars[0] : stars.join('/');
      }
      return `[${name}]`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/%i:[A-Za-z0-9_]+%/g, '')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/\\n|\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function classifyItem(item: RawItem, augments: Set<string>): ItemKind {
  const api = item.apiName;
  if (augments.has(api)) return 'augment';
  if (item.tags?.includes('component')) return 'component';
  if (/Emblem/i.test(api)) return 'emblem';
  if (/Radiant/i.test(api)) return 'radiant';
  if (/Artifact/i.test(api)) return 'artifact';
  if (/Consumable/i.test(api)) return 'consumable';
  if (item.composition?.length === 2) return 'completed';
  return 'other';
}

export async function fetchTftData(patch: string): Promise<{ data: RawTftData; version: string }> {
  const [meta, data] = await Promise.all([
    fetch(`${BASE}/${patch}/content-metadata.json`),
    fetch(`${BASE}/${patch}/cdragon/tft/en_us.json`),
  ]);
  if (!data.ok) throw new Error(`CommunityDragon ${patch}: HTTP ${data.status}`);
  // Older patch folders sometimes lack the metadata file; the folder name is the patch.
  const version = meta.ok ? ((await meta.json()) as { version: string }).version : `${patch}.0`;
  return { data: (await data.json()) as RawTftData, version };
}

/** The standard ranked ruleset for the newest set: mutator is exactly `TFTSet<N>`. */
export function liveSet(data: RawTftData): RawSetData {
  const standard = data.setData.filter((set) => set.mutator === `TFTSet${set.number}`);
  const live = standard.sort((a, b) => a.number - b.number).at(-1);
  if (!live) throw new Error('No standard set found in CommunityDragon data');
  return live;
}

export interface IngestResult {
  patch: string;
  setNumber: number;
  units: number;
  traits: number;
  items: number;
}

export function ingest(db: Db, data: RawTftData, version: string, now = Date.now()): IngestResult {
  const patch = patchOf(version);
  if (!patch) throw new Error(`Cannot read a patch number from "${version}"`);
  const set = liveSet(data);
  const itemsByApi = new Map(data.items.map((item) => [item.apiName, item]));
  const augments = new Set(set.augments ?? []);
  // Set-specific item copies can ship with empty tooltips; borrow from the same-named base item.
  const describedByName = new Map<string, RawItem>();
  for (const item of data.items) {
    if (item.name && item.desc && !describedByName.has(item.name)) describedByName.set(item.name, item);
  }

  return transaction(db, () => {
    for (const table of ['units', 'traits', 'items']) {
      db.prepare(`DELETE FROM ${table} WHERE patch = ?`).run(patch);
    }
    db.prepare('INSERT OR REPLACE INTO patches VALUES (?, ?, ?, ?, ?)')
      .run(patch, version, set.number, set.mutator, now);

    const insertUnit = db.prepare('INSERT INTO units VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const unit of set.champions) {
      const vars = Object.fromEntries((unit.ability?.variables ?? []).map((v) => [v.name, v.value]));
      insertUnit.run(
        patch, unit.apiName, unit.name, unit.cost, unit.traits.length ? 1 : 0,
        JSON.stringify(unit.traits), JSON.stringify(unit.stats ?? {}),
        unit.ability?.name ?? null, unit.ability?.desc ?? null,
        renderText(unit.ability?.desc, vars), JSON.stringify(vars),
      );
    }

    const insertTrait = db.prepare('INSERT INTO traits VALUES (?, ?, ?, ?, ?, ?)');
    for (const trait of set.traits) {
      insertTrait.run(
        patch, trait.apiName, trait.name, trait.desc ?? null,
        renderTrait(trait), JSON.stringify(trait.effects),
      );
    }

    const insertItem = db.prepare('INSERT INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    let items = 0;
    for (const api of new Set([...(set.items ?? []), ...augments])) {
      const item = itemsByApi.get(api);
      if (!item?.name) continue;
      const fallback = item.desc ? undefined : describedByName.get(item.name);
      const desc = item.desc || fallback?.desc || null;
      const own = item.effects ?? {};
      const effects = Object.keys(own).length ? own : (fallback?.effects ?? {});
      insertItem.run(
        patch, api, item.name, classifyItem(item, augments), desc,
        renderText(desc, effects), JSON.stringify(effects), JSON.stringify(item.composition ?? []),
      );
      items += 1;
    }
    return { patch, setNumber: set.number, units: set.champions.length, traits: set.traits.length, items };
  });
}

/** Trait tooltips list one `<row>` per breakpoint; resolve each row against its own breakpoint. */
function renderTrait(trait: RawTrait): string {
  const desc = trait.desc ?? '';
  const parts = desc.split(/(?=<row>)/i);
  let breakpoint = 0;
  return parts
    .map((part) => {
      const isRow = /^<row>/i.test(part);
      const effect = trait.effects[isRow ? Math.min(breakpoint, trait.effects.length - 1) : 0];
      if (isRow) breakpoint += 1;
      return renderText(part, { ...(effect?.variables ?? {}), MinUnits: effect?.minUnits });
    })
    .filter(Boolean)
    .join('\n');
}
