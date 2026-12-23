import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Shuffle, X } from 'lucide-react';
import type { ExplorerData } from './data';
import { lobbies, pairsRight, signalsFor, summarize, type Board } from './engine';
import { TraitIcon, UnitIcon, ordinal, tierName } from './parts';

/** Fisher-Yates with a seed, so a lobby keeps its shuffled order while you rank it. */
function shuffled<T>(list: T[], seed: number): T[] {
  const out = [...list];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function RankLobby({ data, boards }: { data: ExplorerData; boards: Board[] }) {
  // Riot sometimes reports a player with no units, and there is nothing to judge on an empty board.
  const all = useMemo(() => lobbies(boards).filter((lobby) => lobby.every((b) => b.units.length > 0)), [boards]);
  const signals = useMemo(() => signalsFor(data), [data]);
  const table = useMemo(() => new Map(signals.map(signal => {
    const groups = new Map<number, Board[]>();
    for (const board of boards) {
      const value = signal.value(board);
      const group = groups.get(value) ?? [];
      group.push(board);
      groups.set(value, group);
    }
    return [signal.id, new Map([...groups].map(([value, group]) => [value, summarize(group)]))];
  })), [signals, boards]);
  const [lobbyIdx, setLobbyIdx] = useState(() => Math.floor(Math.random() * all.length));
  const [picks, setPicks] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [history, setHistory] = useState<number[]>([]);

  const lobby = all[lobbyIdx];
  const order = useMemo(() => (lobby ? shuffled(lobby, lobbyIdx * 7919 + 17) : []), [lobby, lobbyIdx]);
  const page = useRef<HTMLDivElement>(null);
  const view = `${lobbyIdx} ${revealed}`;
  const shown = useRef(view);
  useEffect(() => {
    // The answer and a new question are both at the top, and the button that brought them is gone.
    if (shown.current === view) return;
    shown.current = view;
    page.current?.querySelector('h1')?.focus({ preventScroll: true });
    const main = page.current?.closest('main');
    if (main) main.scrollTop = 0;
  }, [view]);
  if (!lobby) return <div className="lab-page"><p className="empty">No complete lobbies in this snapshot yet.</p></div>;

  const tier = data.matches[lobby[0].match]?.[0] ?? -1;
  const score = revealed ? pairsRight(picks, lobby) : undefined;
  const guessOf = (id: number) => picks.indexOf(id) + 1;
  const misses = revealed ? lobby.map((b) => ({ b, off: Math.abs(guessOf(b.id) - b.placement) })) : [];
  const worst = misses.reduce<{ b: Board; off: number } | undefined>((w, m) => (!w || m.off > w.off ? m : w), undefined);

  const toggle = (id: number) => {
    if (revealed) return;
    setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  const lockIn = () => {
    setRevealed(true);
    setHistory((h) => [...h, pairsRight(picks, lobby).right]);
  };
  const next = () => {
    let n = Math.floor(Math.random() * all.length);
    if (all.length > 1) while (n === lobbyIdx) n = Math.floor(Math.random() * all.length);
    setLobbyIdx(n); setPicks([]); setRevealed(false);
  };

  const cards = revealed ? [...lobby] : order;
  const average = history.length ? history.reduce((a, b) => a + b, 0) / history.length : undefined;

  const face = (b: Board) => {
    const carry = b.units.reduce((best, unit) => (unit[2].length > best[2].length ? unit : best));
    return <UnitIcon data={data} unit={carry[0]} size={34} />;
  };

  return (
    <div className="lab-page rank" ref={page}>
      {score ? (
        <section className="rank-lead" aria-live="polite">
          <strong className="lead-number">{score.right}</strong>
          <div>
            <h1 tabIndex={-1}>of {score.total} pairs in the right order</h1>
            <p>
              Each pair of boards counts once: you get it when you put the one that finished higher above the other.
              {worst && worst.off >= 2 && ` Your biggest miss: you put a board ${ordinal(guessOf(worst.b.id))} and it finished ${ordinal(worst.b.placement)}. It is outlined below.`}
            </p>
          </div>
          <p className="rank-fine">
            The evidence under each board is how every board on this patch with the same feature finished, across
            {' '}{boards.length.toLocaleString()} boards. It says what tends to finish well, not why this game went the way it did.
            The last two players fought for 1st, so final boards rarely separate 1st from 2nd.
          </p>
        </section>
      ) : (
        <header className="rank-head">
          <h1 tabIndex={-1}>Who finished where?</h1>
          <p>
            Eight final boards from one real {tier >= 0 ? `${tierName(data.tiers[tier])} ` : ''}game. Pick them from 1st down to 8th.
            Health and when each player was knocked out stay hidden.
          </p>
        </header>
      )}

      <div className="rank-strip">
        <ol aria-label="Your order">
          {Array.from({ length: 8 }, (_, i) => {
            const b = lobby.find((x) => x.id === picks[i]);
            const off = b && revealed ? Math.abs(i + 1 - b.placement) : 0;
            return (
              <li key={i} data-filled={b ? true : undefined}>
                <span>{ordinal(i + 1)}</span>
                {b && face(b)}
                {b && revealed && <small className={off === 0 ? 'good' : off >= 2 ? 'bad' : ''}>{off === 0 ? 'right' : `was ${ordinal(b.placement)}`}</small>}
                {b && !revealed && <button type="button" aria-label={`Take back ${ordinal(i + 1)}`} title="Take back" onClick={() => toggle(b.id)}><X size={13} /></button>}
              </li>
            );
          })}
        </ol>
        {average !== undefined && <span className="rank-average"><b>{average.toFixed(1)}</b> of 28 on average over {history.length} lobb{history.length === 1 ? 'y' : 'ies'}</span>}
        {!revealed ? <>
          <span className="rank-count">{picks.length} of 8 ranked</span>
          <button className="button button--plain" onClick={() => setPicks([])} disabled={!picks.length}><RotateCcw size={15} /> Clear</button>
          <button className="button" onClick={next}><Shuffle size={15} /> New lobby</button>
          <button className="button button--primary" onClick={lockIn} disabled={picks.length < 8}>Lock in ranking</button>
        </> : <button className="button button--primary" onClick={next}>Next lobby</button>}
      </div>

      <section className="lobby-grid">
        {cards.map((b) => {
          const pick = guessOf(b.id);
          const isWorst = revealed && worst?.b.id === b.id && worst.off >= 2;
          const activeTraits = [...b.traits].sort((x, y) => y[2] - x[2] || y[1] - x[1]).slice(0, 6);
          return (
            <article key={b.id} className={`${pick ? 'is-picked' : ''} ${isWorst ? 'is-worst' : ''}`}>
              <button className="lobby-card" onClick={() => toggle(b.id)} aria-pressed={pick > 0} disabled={revealed}>
                <span className="lobby-card__head">
                  {revealed ? (
                    <>
                      <span className="lobby-card__place">{ordinal(b.placement)}</span>
                      <span className={`lobby-card__guess ${pick === b.placement ? 'good' : Math.abs(pick - b.placement) >= 2 ? 'bad' : ''}`}>
                        you said {ordinal(pick)}
                      </span>
                    </>
                  ) : (
                    <span className="lobby-card__pick">{pick ? ordinal(pick) : 'Pick'}</span>
                  )}
                  {isWorst && <span className="lobby-card__miss">Biggest miss</span>}
                  <span className="lobby-card__level">Level {b.level}</span>
                </span>
                <span className="lobby-card__units">
                  {[...b.units].sort((x, y) => (data.units[x[0]]?.cost ?? 0) - (data.units[y[0]]?.cost ?? 0)).map(([u, star, items], k) => (
                    <UnitIcon key={k} data={data} unit={u} star={star} items={items} size={52} named />
                  ))}
                </span>
              </button>
              <details open={isWorst || undefined}>
                <summary>{revealed ? 'Traits, items and evidence' : 'Traits and items'}</summary>
                <div className="lobby-card__traits">
                  {activeTraits.map(([t, n, tierReached]) => (
                    <span key={t} className={`trait-pill trait-pill--${Math.min(tierReached, 4)}`}>
                      <TraitIcon data={data} trait={t} size={14} />{n} {data.traits[t]?.name}
                    </span>
                  ))}
                </div>
                <div className="loadout">
                  {b.units.map(([u, , items], i) => items.length > 0 && (
                    <span key={i}><strong>{data.units[u]?.name}</strong> {items.map(id => data.items[id]?.name).join(', ')}</span>
                  ))}
                </div>
                {revealed && (
                  <div className="evidence">
                    {signals.map((s) => {
                      const v = s.value(b);
                      const row = table.get(s.id)?.get(v);
                      if (!row) return null;
                      return (
                        <p key={s.id}>
                          <span>{s.label(v)}</span>
                          <span>
                            boards like this average <b className={row.avg <= 3.75 ? 'good' : row.avg >= 5 ? 'bad' : ''}>{row.avg.toFixed(2)}</b> <small>{Number.isFinite(row.ci) ? `±${row.ci.toFixed(2)}` : 'margin unknown'}, {row.n.toLocaleString()} boards, average level {row.level.toFixed(1)}</small>
                          </span>
                        </p>
                      );
                    })}
                  </div>
                )}
              </details>
            </article>
          );
        })}
      </section>
    </div>
  );
}
