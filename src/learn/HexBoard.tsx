import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Music } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { costClass } from '../explorer/parts';
import { unitNamed } from './challenges';
import { COLS, ROWS, gap, props, rowOf, colOf, spot, type Piece, type Point } from './hexes';
import { Portrait } from './TrainingBoard';
import './positioning.css';

const rows = ['Front row', 'Second row', 'Third row', 'Back row'];
/** A hex is 1 wide, and 2/√3 tall. */
const tall = 2 / Math.sqrt(3);
const hexes = [...Array(COLS * ROWS).keys()];

export function HexArt({ data, name }: { data?: ExplorerData; name: string }) {
  const unit = data && unitNamed(data, name);
  return <span className={`hex-art ${costClass(unit?.cost ?? 0)}`} data-prop={props.has(name)}>
    <span>{props.has(name) ? <Music aria-hidden="true"/> : <Portrait data={data} entry={unit} name={name}/>}</span>
  </span>;
}

const said = (piece: Piece) => [piece.name, ...(piece.items ?? [])].join(', ');

/** What the threat does, drawn over the boards. */
export interface Marks { hexes: number[]; hits: Piece[]; lines: [Point, Point][] }

/**
 * Your board, with the other player's across from it when there is one.
 * Click a unit and then a hex, or drag it there. Arrow keys walk the hexes.
 */
export function HexBoard({ data, you, them, picked, onPick, onPlace, named = [], lit = [], marks }: {
  data?: ExplorerData; you: Piece[]; them?: Piece[];
  picked?: string; onPick?: (name?: string) => void; onPlace?: (name: string, hex: number) => void;
  /** Units that show their name. */
  named?: string[]; lit?: string[]; marks?: Marks;
}) {
  const [focus, setFocus] = useState(24);
  const [over, setOver] = useState<number>();
  const field = useRef<HTMLDivElement>(null);
  const top = them ? 0 : ROWS;
  const depth = (them ? 2 : 1) * ROWS;
  const height = (depth * .75 + .25) * tall;
  const place = ({ x, y }: Point) => ({ left: `${x / (COLS + .5) * 100}%`, top: `${(y - top) * .75 * tall / height * 100}%` });
  const middle = ({ x, y }: Point) => [x + .5, ((y - top) * .75 + .5) * tall];
  function walk(event: KeyboardEvent, hex: number) {
    if (event.key === 'Escape') return onPick?.();
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    const [col, row] = [colOf(hex) + step[0], rowOf(hex) + step[1]];
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;
    const next = row * COLS + col;
    setFocus(next);
    field.current?.querySelector<HTMLElement>(`[data-hex="${next}"]`)?.focus();
  }
  function tap(hex: number) {
    const here = you.find(p => p.hex === hex);
    if (picked && here?.name !== picked) onPlace?.(picked, hex);
    else onPick?.(picked ? undefined : here?.name);
  }
  const labels = [...(them ?? []).map(piece => ({ piece, side: 'them' as const })), ...you.filter(p => p.hex >= 0).map(piece => ({ piece, side: 'you' as const }))];
  return <div className="hex-board" ref={field} data-picked={!!picked} style={{ '--ratio': (COLS + .5) / height, '--hex': `${100 / (COLS + .5)}%`, '--tall': `${tall / height * 100}%` } as CSSProperties}>
    {them && <div role="group" aria-label="Their board">{hexes.map(hex => {
      const piece = them.find(p => p.hex === hex);
      return <span key={hex} className="hex hex--them" style={place(spot(hex, 'them'))} data-lit={!!piece && lit.includes(piece.name)}
        {...(piece ? { role: 'img', /* Counted as you see it, from your own left. */ 'aria-label': `Their ${rows[rowOf(hex)].toLowerCase()}, hex ${COLS - colOf(hex)}: ${said(piece)}`, title: said(piece) } : { 'aria-hidden': true })}>
        {piece && <HexArt data={data} name={piece.name}/>}
      </span>;
    })}</div>}
    <div role="group" aria-label="Your board">{hexes.map(hex => {
      const piece = you.find(p => p.hex === hex);
      return <button key={hex} type="button" className="hex" data-hex={hex} style={place(spot(hex))} tabIndex={hex === focus ? 0 : -1} disabled={!onPlace}
        aria-label={`${rows[rowOf(hex)]}, hex ${colOf(hex) + 1}: ${piece ? said(piece) : 'empty'}`} title={piece && said(piece)}
        aria-pressed={!!piece && piece.name === picked} data-lit={!!piece && lit.includes(piece.name)} data-over={over === hex}
        data-area={marks?.hexes.includes(hex)} data-hit={marks?.hits.some(p => p.hex === hex)}
        draggable={!!piece && !!onPlace} onClick={() => tap(hex)} onFocus={() => setFocus(hex)} onKeyDown={event => walk(event, hex)}
        onDragStart={event => { event.dataTransfer?.setData('text/plain', piece!.name); onPick?.(piece!.name); }}
        onDragEnd={() => { setOver(undefined); onPick?.(); }}
        onDragOver={event => { event.preventDefault(); setOver(hex); }}
        onDrop={event => { event.preventDefault(); setOver(undefined); if (picked) onPlace?.(picked, hex); }}>
        {piece && <HexArt data={data} name={piece.name}/>}
      </button>;
    })}</div>
    {!!marks?.lines.length && <svg className="hex-lines" viewBox={`0 0 ${COLS + .5} ${height}`} aria-hidden="true">
      {marks.lines.map(([a, b], i) => {
        const [[x1, y1], [x2, y2]] = [middle(a), middle(b)];
        // Start past the first portrait so the line reads as leaving it.
        const start = Math.min(.45, gap(a, b) / 4) / (Math.hypot(x2 - x1, y2 - y1) || 1);
        return <path key={i} d={`M${x1 + (x2 - x1) * start} ${y1 + (y2 - y1) * start}L${x2} ${y2}`}/>;
      })}
    </svg>}
    {labels.map(({ piece, side }) => (!!piece.items || named.includes(piece.name)) &&
      <span key={side + piece.name} className="hex-label" aria-hidden="true" style={place(spot(piece.hex, side))}>
        {named.includes(piece.name) && <b data-side={side}>{piece.name}</b>}
        {!!piece.items && <span>{piece.items.map((item, i) => <i key={i}><Portrait data={data} entry={data?.items.find(it => it.name === item)} name={item}/></i>)}</span>}
      </span>)}
  </div>;
}
