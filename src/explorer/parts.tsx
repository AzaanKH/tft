import { useState } from 'react';
import type { ExplorerData } from './data';
import type { Summary } from './engine';

const COST_CLASS: Record<number, string> = { 1: 'c1', 2: 'c2', 3: 'c3', 4: 'c4', 5: 'c5' };
export const costClass = (cost: number) => COST_CLASS[cost] ?? (cost > 5 ? 'c7' : 'c1');

const initials = (name: string) =>
  name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2) || name.slice(0, 1);

/** Data Dragon art, falling back to initials when offline or when an image is missing. */
function Art({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    : <span aria-hidden="true">{initials(name)}</span>;
}

export function UnitIcon({ data, unit, star, items = [], size = 44, named = false }: {
  data: ExplorerData; unit: number; star?: number; items?: number[]; size?: number; named?: boolean;
}) {
  const u = data.units[unit];
  if (!u) return null;
  const src = u.image && data.imageBase ? `${data.imageBase}/${u.image}` : undefined;
  return (
    <span aria-label={u.name + ", cost " + u.cost} className="unit-icon" style={{ width: size }} title={[u.name, ...items.map((i) => data.items[i]?.name ?? '')].filter(Boolean).join(' · ')}>
      {star !== undefined && <span className="unit-icon__stars" aria-label={`${star} star`}>{'★'.repeat(star)}</span>}
      <span className={`unit-icon__art ${costClass(u.cost)}`} style={{ width: size, height: size }}>
        <Art src={src} name={u.name} />
      </span>
      {named && <span className="unit-icon__name">{u.name}</span>}
      {items.length > 0 && (
        <span className="unit-icon__items">
          {items.map((i, k) => <ItemIcon key={k} data={data} item={i} size={Math.round(size / 3) + 1} />)}
        </span>
      )}
    </span>
  );
}

export function ItemIcon({ data, item, size = 20 }: { data: ExplorerData; item: number; size?: number }) {
  const it = data.items[item];
  if (!it) return null;
  return (
    <span className="item-icon" style={{ width: size, height: size }} title={it.name}>
      <Art src={it.image && data.imageBase ? `${data.imageBase}/${it.image}` : undefined} name={it.name} />
    </span>
  );
}

export function TraitIcon({ data, trait, size = 18 }: { data: ExplorerData; trait: number; size?: number }) {
  const t = data.traits[trait];
  if (!t?.image || !data.imageBase) return null;
  return <img className="trait-icon" src={`${data.imageBase}/${t.image}`} alt="" style={{ width: size, height: size }} loading="lazy" />;
}

/** How trustworthy an average is, from the width of its 95% interval. */
export function reliability(ci: number): 'solid' | 'rough' | 'thin' {
  return ci <= 0.25 ? 'solid' : ci <= 0.5 ? 'rough' : 'thin';
}

export function Avg({ s }: { s: Pick<Summary, 'avg' | 'ci' | 'n'> }) {
  if (!s.n) return <span className="avg avg--none">no boards</span>;
  const r = reliability(s.ci);
  return (
    <span className={`avg avg--${r}`} title={`Approximate 95% interval: ±${s.ci.toFixed(2)}`}>
      <b className={s.avg <= 3.75 ? 'good' : s.avg >= 5 ? 'bad' : ''}>{s.avg.toFixed(2)}</b>
      <small>±{Number.isFinite(s.ci) ? s.ci.toFixed(2) : '—'}</small>
    </span>
  );
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
export const tierName = (t: string) => t[0].toUpperCase() + t.slice(1);
