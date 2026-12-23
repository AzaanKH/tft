import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './db';
import { TIERS } from './db';
import type { DdragonData } from './ddragon';
import type { ExplorerData, ExportBoard, ExportTrait, ExportUnit } from '../src/explorer/data';

export type { ExplorerData };

export function exportPatch(db: Db, patch: string, ddragon?: DdragonData, now = Date.now()): ExplorerData {
  const icon = new Map<string, string>();
  for (const c of ddragon?.champions ?? []) if (c.image) icon.set(`unit:${c.id}`, `tft-champion/${c.image.icon ?? c.image.full}`);
  for (const i of ddragon?.items ?? []) if (i.image) icon.set(`item:${i.id}`, `tft-item/${i.image.full}`);
  for (const t of ddragon?.traits ?? []) if (t.image) icon.set(`trait:${t.id}`, `tft-trait/${t.image.full}`);

  const units: ExplorerData['units'] = [];
  const items: ExplorerData['items'] = [];
  const traits: ExplorerData['traits'] = [];
  const unitIdx = new Map<string, number>();
  const itemIdx = new Map<string, number>();
  const traitIdx = new Map<string, number>();

  const unitMeta = new Map((db.prepare('SELECT api_name, name, cost FROM units WHERE patch = ?').all(patch) as
    { api_name: string; name: string; cost: number }[]).map((u) => [u.api_name, u]));
  const itemMeta = new Map((db.prepare('SELECT api_name, name, kind FROM items WHERE patch = ?').all(patch) as
    { api_name: string; name: string; kind: string }[]).map((i) => [i.api_name, i]));
  const traitMeta = new Map((db.prepare('SELECT api_name, name FROM traits WHERE patch = ?').all(patch) as
    { api_name: string; name: string }[]).map((t) => [t.api_name, t]));

  // Ids missing from the static data (rare: renamed or hidden items) keep their raw id as the name.
  const unit = (id: string) => {
    let i = unitIdx.get(id);
    if (i === undefined) {
      const meta = unitMeta.get(id);
      i = units.push({ id, name: meta?.name ?? id, cost: meta?.cost ?? 0, image: icon.get(`unit:${id}`) }) - 1;
      unitIdx.set(id, i);
    }
    return i;
  };
  const item = (id: string) => {
    let i = itemIdx.get(id);
    if (i === undefined) {
      const meta = itemMeta.get(id);
      i = items.push({ id, name: meta?.name ?? id, kind: meta?.kind ?? 'other', image: icon.get(`item:${id}`) }) - 1;
      itemIdx.set(id, i);
    }
    return i;
  };
  const trait = (id: string) => {
    let i = traitIdx.get(id);
    if (i === undefined) {
      i = traits.push({ id, name: traitMeta.get(id)?.name ?? id, image: icon.get(`trait:${id}`) }) - 1;
      traitIdx.set(id, i);
    }
    return i;
  };

  const matchRows = db.prepare('SELECT match_id, tier, game_datetime FROM matches WHERE patch = ? ORDER BY game_datetime')
    .all(patch) as { match_id: string; tier: string | null; game_datetime: number }[];
  const matchIdx = new Map(matchRows.map((m, i) => [m.match_id, i]));
  const matches = matchRows.map((m): [number, number] => [m.tier ? TIERS.indexOf(m.tier as never) : -1, m.game_datetime]);

  const boardUnits = new Map<string, ExportUnit[]>();
  for (const u of db.prepare(`SELECT u.match_id, u.idx, u.character_id, u.tier, u.items FROM participant_units u
      JOIN matches m USING (match_id) WHERE m.patch = ?`).all(patch) as
      { match_id: string; idx: number; character_id: string; tier: number; items: string }[]) {
    const key = `${u.match_id}:${u.idx}`;
    const list = boardUnits.get(key) ?? [];
    list.push([unit(u.character_id), u.tier, (JSON.parse(u.items) as string[]).map(item)]);
    boardUnits.set(key, list);
  }
  const boardTraits = new Map<string, ExportTrait[]>();
  for (const t of db.prepare(`SELECT t.match_id, t.idx, t.name, t.num_units, t.tier_current FROM participant_traits t
      JOIN matches m USING (match_id) WHERE m.patch = ?`).all(patch) as
      { match_id: string; idx: number; name: string; num_units: number; tier_current: number }[]) {
    const key = `${t.match_id}:${t.idx}`;
    const list = boardTraits.get(key) ?? [];
    list.push([trait(t.name), t.num_units, t.tier_current]);
    boardTraits.set(key, list);
  }

  const boards = (db.prepare(`SELECT p.match_id, p.idx, p.placement, p.level FROM participants p
      JOIN matches m USING (match_id) WHERE m.patch = ?`).all(patch) as
      { match_id: string; idx: number; placement: number; level: number | null }[])
    .map((p): ExportBoard => {
      const key = `${p.match_id}:${p.idx}`;
      return [matchIdx.get(p.match_id)!, p.placement, p.level ?? 0, boardUnits.get(key) ?? [], boardTraits.get(key) ?? []];
    });

  return {
    patch,
    generatedAt: now,
    imageBase: ddragon ? `https://ddragon.leagueoflegends.com/cdn/${ddragon.version}/img` : '',
    tiers: TIERS,
    units, items, traits, matches, boards,
  };
}

/** Downloads every icon the snapshot names into `dir`, keeping files already there. */
export async function mirrorImages(data: ExplorerData, dir: string, fetchImpl: typeof fetch = fetch) {
  const files = [...new Set([...data.units, ...data.items, ...data.traits].map((e) => e.image).filter((f): f is string => Boolean(f)))];
  const result = { downloaded: 0, kept: 0, failed: [] as string[] };
  const queue = [...files];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const target = path.join(dir, file);
      if (existsSync(target)) { result.kept += 1; continue; }
      const response = await fetchImpl(`${data.imageBase}/${file}`);
      if (!response.ok) { result.failed.push(file); continue; }
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, Buffer.from(await response.arrayBuffer()));
      result.downloaded += 1;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return result;
}
