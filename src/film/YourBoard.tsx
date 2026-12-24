import { READ_LATE, type RosterUnit, type RoundReading } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { costClass } from '../explorer/parts';
import { colOf, rowOf } from '../learn/hexes';
import { HEXES, HEX_HEIGHT, middle, outline, ROW_NAMES, VIEW_BOX } from './hexmap';
import './board.css';

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** "Front row 2 Annie and 5, back row 1 Ziggs", counted from the left. */
function described(hexes: number[], nameAt: (hex: number) => string | undefined): string {
  return ROW_NAMES.flatMap((name, row) => {
    const units = hexes.filter((hex) => rowOf(hex) === row).map((hex) => [colOf(hex) + 1, nameAt(hex)].filter(Boolean).join(' '));
    return units.length ? [`${name} ${list(units)}`] : [];
  }).join(', ');
}

/** Where your units stood going into the round's fight, as you saw it, with portraits of those that have a name. */
export function YourBoard({ round: { stage, board }, units, data, onSeek, onName }: {
  round: RoundReading; units?: RosterUnit[]; data?: ExplorerData; onSeek: (second: number) => void; onName: () => void;
}) {
  if (!board) return null;
  const nameAt = (hex: number) => units?.find((u) => u.rounds.some(([r, h]) => r === stage && h === hex))?.name;
  const championAt = (hex: number) => data?.units.find((u) => u.name === nameAt(hex));
  const portraits = board.hexes.flatMap((hex) => { const unit = championAt(hex); return unit?.image && data!.imageBase ? [{ hex, unit, src: `${data!.imageBase}/${unit.image}` }] : []; });
  return (
    <div className="your-board">
      <button type="button" onClick={() => onSeek(board.at + READ_LATE)} title={`See your board in ${stage}`}
        aria-label={`Your board in ${stage}, ${board.hexes.length} ${board.hexes.length === 1 ? 'unit' : 'units'}: ${described(board.hexes, nameAt)}. See it in the video`}>
        <svg viewBox={VIEW_BOX} aria-hidden="true">
          {HEXES.map((hex) => <polygon key={hex} points={outline(hex)} data-filled={board.hexes.includes(hex) || undefined} />)}
          {portraits.map(({ hex, unit, src }) => {
            const { x, y } = middle(hex);
            return <g key={hex} className={costClass(unit.cost)}>
              <clipPath id={`hex-${hex}`}><polygon points={outline(hex)} /></clipPath>
              <image href={src} x={x - HEX_HEIGHT} y={y - HEX_HEIGHT} width={2 * HEX_HEIGHT} height={2 * HEX_HEIGHT} preserveAspectRatio="xMidYMid slice" clipPath={`url(#hex-${hex})`}><title>{unit.name}</title></image>
              <polygon className="your-board-edge" points={outline(hex)} />
            </g>;
          })}
        </svg>
        <span aria-hidden="true">Your board in {stage}</span>
      </button>
      {units?.some((u) => !u.name) && <button type="button" className="text-button" onClick={onName}>Name your units</button>}
    </div>
  );
}
