import { classifyItem } from './cdragon';
import { transaction, type Db } from './db';

/**
 * Riot's Data Dragon. CommunityDragon stops at Set 18, so this is the static
 * source from Set 19 on. It has names, costs and icons only: no trait
 * membership, trait breakpoints or ability text.
 */
const BASE = 'https://ddragon.leagueoflegends.com';

export interface DdragonEntry {
  id: string;
  name: string;
  cost?: number;
  image?: { full: string; icon?: string };
}

export interface DdragonData {
  /** Data Dragon version, e.g. 16.24.1. It follows the League client, not TFT patches. */
  version: string;
  champions: DdragonEntry[];
  traits: DdragonEntry[];
  items: DdragonEntry[];
}

export async function fetchDdragon(version = 'latest'): Promise<DdragonData> {
  let resolved = version;
  if (version === 'latest') {
    const versions = await fetch(`${BASE}/api/versions.json`);
    if (!versions.ok) throw new Error(`Data Dragon versions: HTTP ${versions.status}`);
    resolved = ((await versions.json()) as string[])[0];
  }
  const file = async (name: string) => {
    const response = await fetch(`${BASE}/cdn/${resolved}/data/en_US/${name}.json`);
    if (!response.ok) throw new Error(`Data Dragon ${resolved} ${name}: HTTP ${response.status}`);
    return Object.values(((await response.json()) as { data: Record<string, DdragonEntry> }).data);
  };
  const [champions, traits, items] = await Promise.all([file('tft-champion'), file('tft-trait'), file('tft-item')]);
  return { version: resolved, champions, traits, items };
}

/** Every augment in the live set, with Riot's own text. */
export async function fetchAugments(version: string): Promise<{ id: string; name: string; description?: string; image?: { full: string } }[]> {
  const response = await fetch(`${BASE}/cdn/${version}/data/en_US/tft-augments.json`);
  if (!response.ok) throw new Error(`Data Dragon ${version} tft-augments: HTTP ${response.status}`);
  return Object.values(((await response.json()) as { data: Record<string, { id: string; name: string; description?: string; image?: { full: string } }> }).data);
}

/** Set ids carry the set number as a standalone run of digits: DA_Sett19, DA_19_Ahri. */
export function inSet(id: string, setNumber: number): boolean {
  return new RegExp(`(?<!\\d)${setNumber}(?!\\d)`).test(id);
}

export function ingestDdragon(db: Db, data: DdragonData, patch: string, setNumber: number, now = Date.now()) {
  const units = data.champions.filter((unit) => inSet(unit.id, setNumber));
  const traits = data.traits.filter((trait) => inSet(trait.id, setNumber));
  return transaction(db, () => {
    for (const table of ['units', 'traits', 'items']) {
      db.prepare(`DELETE FROM ${table} WHERE patch = ?`).run(patch);
    }
    db.prepare('INSERT OR REPLACE INTO patches VALUES (?, ?, ?, ?, ?)')
      .run(patch, `ddragon ${data.version}`, setNumber, `TFTSet${setNumber}`, now);
    const insertUnit = db.prepare('INSERT INTO units VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const unit of units) {
      insertUnit.run(patch, unit.id, unit.name, unit.cost ?? 0, (unit.cost ?? 0) > 0 ? 1 : 0, '[]', '{}', null, null, null, '{}');
    }
    const insertTrait = db.prepare('INSERT INTO traits VALUES (?, ?, ?, ?, ?, ?)');
    for (const trait of traits) insertTrait.run(patch, trait.id, trait.name, null, null, '[]');
    // Items are shared across sets (TFT_Item_*), so all are kept; augments are not loaded.
    const insertItem = db.prepare('INSERT INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const item of data.items) {
      insertItem.run(patch, item.id, item.name, classifyItem({ apiName: item.id, name: item.name }, new Set()), null, null, '{}', '[]');
    }
    return { patch, setNumber, ddragon: data.version, units: units.length, traits: traits.length, items: data.items.length };
  });
}
