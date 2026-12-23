import { describe, expect, it } from 'vitest';
import { classifyItem, hashKey, ingest, patchOf, renderText, type RawTftData } from './cdragon';
import { openDb } from './db';
import { inSet } from './ddragon';
import { diffPatches } from './diff';
import { htmlToText } from './notes';
import { crawl, RateLimiter, RiotClient, storeMatch, type RiotMatch } from './riot';
import { itemHolderStats, unitStats } from './stats';

function tftData(hp: number, extraUnit = false): RawTftData {
  return {
    items: [
      { apiName: 'TFT_Item_BFSword', name: 'B.F. Sword', desc: '+@AD*100@% Attack Damage', effects: { AD: 0.1 }, tags: ['component'] },
      { apiName: 'TFT_Item_InfinityEdge', name: 'Infinity Edge', desc: 'Gain <b>@CritChance@%</b> crit.', effects: { CritChance: 35 }, composition: ['a', 'b'] },
      { apiName: 'DA_InfinityEdge', name: 'Infinity Edge', desc: '', effects: {}, composition: ['a', 'b'] },
      { apiName: 'DA_18_BigGrabBag', name: 'Big Grab Bag', desc: 'Gain @Gold@ gold.', effects: { Gold: 2 } },
    ],
    setData: [
      { number: 18, mutator: 'TFTSet18_PAIRS', champions: [], traits: [] },
      {
        number: 18,
        mutator: 'TFTSet18',
        items: ['TFT_Item_BFSword', 'TFT_Item_InfinityEdge', 'DA_InfinityEdge'],
        augments: ['DA_18_BigGrabBag'],
        champions: [
          {
            apiName: 'DA_18_Ahri', name: 'Ahri', cost: 4, traits: ['Brawler'],
            stats: { hp, attackSpeed: 0.6000000238418579 },
            ability: { name: 'Bomb', desc: 'Deal @Damage@ %i:scaleAP% magic damage.', variables: [{ name: 'Damage', value: [0, 100, 150, 300] }] },
          },
          ...(extraUnit ? [{ apiName: 'DA_18_Sett', name: 'Sett', cost: 4, traits: [], stats: {} }] : []),
        ],
        traits: [{
          apiName: 'DA_18_Brawler', name: 'Brawler',
          desc: 'Team gains @BrawlerTeamHealth@ Health.<br><row>(@MinUnits@) @BrawlerHealthPercent*100@%</row><br><row>(@MinUnits@) @BrawlerHealthPercent*100@%</row>',
          effects: [
            { minUnits: 2, maxUnits: 3, style: 1, variables: { '{da2472a7}': 120, '{f1ed73eb}': 0.25 } },
            { minUnits: 4, maxUnits: 5, style: 3, variables: { '{da2472a7}': 120, '{f1ed73eb}': 0.4 } },
          ],
        }],
      },
    ],
  };
}

describe('CommunityDragon ingest', () => {
  it('reads the patch from CommunityDragon and Riot version strings', () => {
    expect(patchOf('16.22.8348910+branch.releases-16-22.content.release')).toBe('16.22');
    expect(patchOf('Linux Version 16.22.834.8910 (Nov 05 2026/10:00:00) [PUBLIC] <Releases/16.22>')).toBe('16.22');
  });

  it('resolves hashed variable names', () => {
    expect(hashKey('BrawlerTeamHealth')).toBe('{da2472a7}');
    expect(hashKey('BrawlerHealthPercent')).toBe('{f1ed73eb}');
  });

  it('renders tooltips and leaves unknown variables visible', () => {
    expect(renderText('Deal @Damage@ and @Missing@ %i:scaleAP%<br>for @Pct*100@%', { Damage: [0, 1, 2, 3], Pct: 0.25 }))
      .toBe('Deal 1/2/3 and [Missing]\nfor 25%');
  });

  it('stores the standard set, classifies items and borrows empty tooltips', () => {
    const db = openDb(':memory:');
    expect(ingest(db, tftData(900), '16.22.1+x', 0)).toMatchObject({ patch: '16.22', setNumber: 18, units: 1, items: 4 });
    const items = Object.fromEntries(
      (db.prepare('SELECT api_name, kind, text FROM items').all() as { api_name: string; kind: string; text: string }[])
        .map((row) => [row.api_name, row]),
    );
    expect(items.TFT_Item_BFSword).toMatchObject({ kind: 'component', text: '+10% Attack Damage' });
    expect(items.DA_InfinityEdge).toMatchObject({ kind: 'completed', text: 'Gain 35% crit.' });
    expect(items.DA_18_BigGrabBag.kind).toBe('augment');
    const trait = db.prepare('SELECT text FROM traits').get() as { text: string };
    expect(trait.text).toBe('Team gains 120 Health.\n(2) 25%\n(4) 40%');
    expect(classifyItem({ apiName: 'DA_BlueBuffRadiant', name: 'x' }, new Set())).toBe('radiant');
  });

  it('diffs two patches at field level and ignores float noise', () => {
    const db = openDb(':memory:');
    ingest(db, tftData(900), '16.21.1+x', 0);
    ingest(db, tftData(950, true), '16.22.1+x', 0);
    const changes = diffPatches(db, '16.21', '16.22');
    expect(changes).toEqual([
      { entity: 'unit', apiName: 'DA_18_Ahri', name: 'Ahri', field: 'stats.hp', old: '900', new: '950' },
      { entity: 'unit', apiName: 'DA_18_Sett', name: 'Sett', field: 'added', old: null, new: 'Sett' },
    ]);
  });
});

function match(id: string, version = '16.22', queue = 1100): RiotMatch {
  return {
    metadata: { match_id: id },
    info: {
      game_version: `Linux Version ${version}.834.8910 [PUBLIC]`,
      game_datetime: 1,
      queue_id: queue,
      tft_set_number: 18,
      participants: [1, 2, 3, 4, 5, 6, 7, 8].map((placement) => ({
        puuid: `p${placement}`,
        placement,
        level: 8,
        last_round: 30,
        gold_left: 0,
        units: placement <= 2
          ? [{ character_id: 'DA_18_Ahri', tier: 2, itemNames: placement === 1 ? ['IE', 'IE'] : [] }]
          : [{ character_id: 'DA_18_Sett', tier: 1 }],
        traits: [{ name: 'DA_18_Brawler', num_units: 2, tier_current: placement <= 4 ? 1 : 0 }],
      })),
    },
  };
}

describe('Riot match statistics', () => {
  it('aggregates final boards per unit and per held item', () => {
    const db = openDb(':memory:');
    storeMatch(db, match('NA1_1'));
    storeMatch(db, match('NA1_1'));
    storeMatch(db, match('NA1_2'));
    const units = unitStats(db, '16.22', 1);
    expect(units[0]).toMatchObject({ key: 'DA_18_Ahri', boards: 4, avgPlacement: 1.5, top4Rate: 1, winRate: 0.5, playRate: 0.25 });
    expect(units[1]).toMatchObject({ key: 'DA_18_Sett', boards: 12, avgPlacement: 5.5 });
    // Two copies of an item on one unit count as one board holding it.
    expect(itemHolderStats(db, '16.22', 'DA_18_Ahri', 1)).toEqual([
      { key: 'IE', boards: 2, avgPlacement: 1, top4Rate: 1, winRate: 1, playRate: 0.5 },
    ]);
  });

  it('spaces requests to respect every rate window', async () => {
    let now = 0;
    const limiter = new RateLimiter(
      [{ limit: 2, perMs: 1000 }, { limit: 3, perMs: 10_000 }],
      () => now,
      async (ms) => { now += ms; },
    );
    const sentAt: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      await limiter.acquire();
      sentAt.push(now);
    }
    expect(sentAt).toEqual([0, 0, 1000, 10_000, 10_000]);
  });

  it('crawls only ranked matches on the target patch and retries after a 429', async () => {
    const db = openDb(':memory:');
    const responses: Record<string, unknown> = {
      '/tft/league/v1/challenger?queue=RANKED_TFT': { entries: [{ puuid: 'a' }, { puuid: 'b' }] },
      '/tft/match/v1/matches/by-puuid/a/ids?count=5': ['M1', 'M2', 'M3'],
      '/tft/match/v1/matches/by-puuid/b/ids?count=5': ['M1', 'M4'],
      '/tft/match/v1/matches/M1': match('M1'),
      '/tft/match/v1/matches/M2': match('M2', '16.21'),
      '/tft/match/v1/matches/M3': match('M3', '16.22', 1090),
      '/tft/match/v1/matches/M4': match('M4'),
    };
    const calls: string[] = [];
    let throttled = false;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const { host, pathname, search } = new URL(url);
      expect((init.headers as Record<string, string>)['X-Riot-Token']).toBe('key');
      calls.push(`${host.split('.')[0]}${pathname}`);
      if (pathname.endsWith('/M4') && !throttled) {
        throttled = true;
        return new Response('', { status: 429, headers: { 'retry-after': '1' } });
      }
      return Response.json(responses[pathname + search]);
    }) as typeof fetch;
    const client = new RiotClient({
      apiKey: 'key', region: 'americas', platform: 'na1', fetchImpl,
      limiter: new RateLimiter([], () => 0), sleep: async () => {},
    });

    const result = await crawl(db, client, { patch: '16.22', tiers: ['challenger'], maxMatches: 10, perPlayer: 5 });
    expect(result).toEqual({ stored: 2, skippedOtherPatch: 1, skippedOtherQueue: 1, players: 2 });
    expect(calls[0]).toBe('na1/tft/league/v1/challenger');
    expect(calls.filter((call) => call.endsWith('/M1'))).toHaveLength(1);
    expect(calls.filter((call) => call.endsWith('/M4'))).toHaveLength(2);
  });

  it('labels matches without a version by the patch calendar for their set', () => {
    const db = openDb(':memory:');
    db.prepare('INSERT INTO patch_calendar VALUES (?, ?, ?)').run('19.1', 19, 1_000);
    db.prepare('INSERT INTO patch_calendar VALUES (?, ?, ?)').run('19.2', 19, 5_000);
    const unreal = (id: string, at: number, set = 19): RiotMatch => {
      const m = match(id);
      return { ...m, info: { ...m.info, game_version: 'TFT Unreal Version ?.?.?.?', game_datetime: at, tft_set_number: set } };
    };
    expect(storeMatch(db, unreal('A', 4_999))).toBe('19.1');
    expect(storeMatch(db, unreal('B', 5_000))).toBe('19.2');
    expect(storeMatch(db, unreal('C', 500))).toBeUndefined();
    expect(storeMatch(db, unreal('D', 9_000, 20))).toBeUndefined();
    expect(inSet('DA_Sett19', 19) && inSet('DA_19_Ahri', 19) && !inSet('DA_Sett190', 19) && !inSet('DA_18_Ahri', 19)).toBe(true);
  });

  it('resolves a Riot ID on the regional host and escapes the name', async () => {
    let requested = '';
    const fetchImpl = (async (url: string) => {
      requested = url;
      return Response.json({ puuid: 'p1', gameName: 'Tactician One', tagLine: 'NA1' });
    }) as typeof fetch;
    const client = new RiotClient({
      apiKey: 'key', region: 'americas', platform: 'na1', fetchImpl, limiter: new RateLimiter([], () => 0),
    });

    expect((await client.account('Tactician One', 'NA1')).puuid).toBe('p1');
    expect(requested).toBe('https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Tactician%20One/NA1');
  });
});

describe('patch notes', () => {
  it('keeps article text and drops scripts', () => {
    expect(htmlToText('<body><nav>x</nav><article><h2>Units</h2><script>bad()</script><ul><li>Ahri: 900 &rarr; 950</li></ul></article></body>'))
      .toBe('Units\n- Ahri: 900 &rarr; 950');
  });
});
