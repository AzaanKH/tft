import { useContext, useState, type ReactNode } from 'react';
import type { Timeline } from '../capture/api';
import { ItemIcon } from '../explorer/parts';
import type { Guide, GuideState, ItemVerdict } from './guide';
import { Claim } from '../report/told';
import { Catalog } from './GuideVisuals';
import type { ItemDecision, ItemLedger } from './itemSchema';

const WORDS: Record<ItemDecision['kind'], Record<ItemVerdict['verdict'], string>> = {
  slam: { good: 'Good slam', bad: 'Wrong slam', unclear: 'Close call' },
  hold: { good: 'Worth holding', bad: 'Should have slammed', unclear: 'Close call' },
  idle: { good: 'Worth waiting', bad: 'Should have equipped', unclear: 'Close call' },
};
const DID = { slam: 'Slammed', hold: 'Held', idle: 'Left on the bench' };
/** As many alternatives as fit on a line. */
const SHOWN = 7;

function Items({ names, size }: { names: string[]; size: number }) {
  const data = useContext(Catalog);
  return <span className="guide-slam-icons">{names.map((name, i) => {
    const item = data?.items.findIndex((x) => x.name === name) ?? -1;
    return data && item >= 0 ? <ItemIcon key={i} data={data} item={item} size={size} /> : <span key={i}>{name}</span>;
  })}</span>;
}

/** Every item the player slammed or held, in the order of the game, beside the video of the one that is open. */
export function GuideItems({ id, timeline, ledger, review, judging, locked, judge, replay, rule }: {
  id: string; timeline: Timeline; ledger: ItemLedger; review?: Guide['items']; judging: GuideState['judging']; locked: boolean;
  judge: () => void; replay: (index: number, second: number) => ReactNode; rule: (text: string) => ReactNode;
}) {
  const { decisions, unspent, fights, waited } = ledger;
  const { rounds } = timeline;
  const verdict = (i: number) => review?.verdicts.find((v) => v.decision === i);
  // The costliest mistake is open first, or before there are verdicts the hold that cost the most health.
  const weight = (i: number) => decisions[i].lost + (verdict(i)?.verdict === 'bad' ? 1000 : !review && decisions[i].kind === 'hold' ? 500 : 0);
  const [picked, pick] = useState<number | 'gold'>();
  const open = picked ?? decisions.map((_, i) => i).sort((a, b) => weight(b) - weight(a))[0] ?? 'gold';
  const seen = open === 'gold' ? unspent : decisions[open];
  if (!seen) return null;
  const stages = (d: ItemDecision) => rounds[d.index].stage + (d.until > d.index ? ' to ' + rounds[d.until].stage : '');
  return <section className="guide-slams" aria-labelledby="guide-slams">
    <h2 id="guide-slams">Slam or greed?</h2>
    <p>{waited ? <>You started <strong>{waited} of {fights}</strong> fights with loose components that made an item.</> : <>You never started a fight with an item left to make.</>} {review?.summary}</p>
    <div className="guide-columns">
      <div className="guide-left">{replay(seen.index, seen.at)}</div>
      <div className="guide-stack">
        {!review && (judging ? <p role="status" className="guide-notice"><i className="guide-pulse" />The coach is judging these…</p>
          : <div className="guide-notice">These were read from your recording. <button type="button" className="button" disabled={locked} onClick={judge}>Judge them with AI</button><small>1 request</small></div>)}
        <ol>
          {decisions.map((d, i) => {
            const said = verdict(i);
            const label = said ? WORDS[d.kind][said.verdict] : DID[d.kind];
            return <li key={i}>
              <button type="button" aria-expanded={open === i} data-verdict={said?.verdict} onClick={() => pick(i)}>
                <b>{stages(d)}</b><Items names={d.items} size={30} /><strong>{label}</strong>
              </button>
              {open === i && <div>
                {said && <Claim recording={id} stage={rounds[d.index].stage} text={said.why}><p>{said.why}</p></Claim>}
                {said?.instead && <p className="guide-slam-instead"><Items names={[said.instead.item]} size={26} />
                  <span>Make <strong>{said.instead.item}</strong>{said.instead.holder && <> for {said.instead.holder}</>} at {said.instead.stage}.</span></p>}
                {!said?.instead && d.could.length > 0 && <p className="guide-slam-instead"><span>{d.kind === 'slam' ? 'Other options' : 'Could have made'}</span><Items names={d.could.slice(0, SHOWN)} size={26} />
                  {d.could.length > SHOWN && <span>and {d.could.length - SHOWN} more</span>}</p>}
                {d.made?.map((m) => <p key={m.item}><strong>{m.item}</strong> could be made from {rounds[m.since].stage}. You had it by {rounds[m.index].stage}.</p>)}
                <small>{[d.holders?.length && 'On ' + d.holders.join(' and '), d.fights > 1 && d.fights + ' fights',
                  d.lost ? d.lost + ' health lost' + (d.fights > 1 ? ' over them' : ' in this fight') : 'No health lost'].filter(Boolean).join(', ')}</small>
              </div>}
            </li>;
          })}
          {unspent && <li>
            <button type="button" aria-expanded={open === 'gold'} onClick={() => pick('gold')}><b>{rounds[unspent.index].stage}</b><span>Knocked out</span><strong>{unspent.gold} gold unspent</strong></button>
            {open === 'gold' && <div><p>This gold was still in your bank going into your last fight. Look at what the shop, your bench and your level could have used.</p></div>}
          </li>}
        </ol>
        {review && rule(review.next)}
      </div>
    </div>
  </section>;
}
