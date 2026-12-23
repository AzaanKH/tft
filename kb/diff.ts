import { transaction, type Db } from './db';

export interface PatchChange {
  entity: 'unit' | 'trait' | 'item';
  apiName: string;
  name: string;
  field: string;
  old: string | null;
  new: string | null;
}

type Row = Record<string, unknown> & { api_name: string; name: string };

function normalize(value: unknown): unknown {
  // Game data stores floats like 0.6000000238418579; compare at tooltip precision.
  if (typeof value === 'number') return Math.round(value * 10000) / 10000;
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, normalize(v)]),
    );
  }
  return value;
}

function show(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : JSON.stringify(normalize(value));
}

/** Walk objects and arrays of objects so changes read as `effects.1.variables.x`, not a whole blob. */
function flatten(path: string, value: unknown, out: Map<string, string | null>) {
  const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (isObject(value)) {
    for (const [key, inner] of Object.entries(value as object)) flatten(`${path}.${key}`, inner, out);
  } else if (Array.isArray(value) && value.some(isObject)) {
    value.forEach((inner, index) => flatten(`${path}.${index}`, inner, out));
  } else {
    out.set(path, show(value));
  }
}

function fields(row: Row, plain: string[], json: string[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const key of plain) out.set(key, show(row[key]));
  for (const key of json) flatten(key, JSON.parse(String(row[key] ?? 'null')), out);
  return out;
}

const SPECS = [
  { entity: 'unit', table: 'units', plain: ['name', 'cost', 'ability_name', 'ability_desc'], json: ['traits', 'stats', 'ability_vars'] },
  { entity: 'trait', table: 'traits', plain: ['name', 'desc'], json: ['effects'] },
  { entity: 'item', table: 'items', plain: ['name', 'desc'], json: ['effects', 'composition'] },
] as const;

export function diffPatches(db: Db, from: string, to: string): PatchChange[] {
  const changes: PatchChange[] = [];
  for (const spec of SPECS) {
    const load = (patch: string) =>
      new Map((db.prepare(`SELECT * FROM ${spec.table} WHERE patch = ?`).all(patch) as Row[])
        .map((row) => [row.api_name, row]));
    const before = load(from);
    const after = load(to);

    for (const [api, row] of after) {
      const prior = before.get(api);
      if (!prior) {
        changes.push({ entity: spec.entity, apiName: api, name: row.name, field: 'added', old: null, new: row.name });
        continue;
      }
      const oldFields = fields(prior, [...spec.plain], [...spec.json]);
      const newFields = fields(row, [...spec.plain], [...spec.json]);
      for (const field of new Set([...oldFields.keys(), ...newFields.keys()])) {
        const oldValue = oldFields.get(field) ?? null;
        const newValue = newFields.get(field) ?? null;
        if (oldValue !== newValue) {
          changes.push({ entity: spec.entity, apiName: api, name: row.name, field, old: oldValue, new: newValue });
        }
      }
    }
    for (const [api, row] of before) {
      if (!after.has(api)) {
        changes.push({ entity: spec.entity, apiName: api, name: row.name, field: 'removed', old: row.name, new: null });
      }
    }
  }
  return changes;
}

export function storeDiff(db: Db, from: string, to: string): PatchChange[] {
  const changes = diffPatches(db, from, to);
  transaction(db, () => {
    db.prepare('DELETE FROM patch_changes WHERE from_patch = ? AND to_patch = ?').run(from, to);
    const insert = db.prepare('INSERT INTO patch_changes VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const c of changes) insert.run(from, to, c.entity, c.apiName, c.name, c.field, c.old, c.new);
  });
  return changes;
}
