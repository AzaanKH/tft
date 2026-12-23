import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fetchTftData, ingest } from './cdragon';
import { comparePatch, latestPatch, openDb } from './db';
import { storeDiff } from './diff';
import { readAugments } from './augments';
import { fetchAugments, fetchDdragon, ingestDdragon } from './ddragon';
import { exportPatch, mirrorImages } from './export';
import { ingestNotes } from './notes';
import { clientFromEnv, crawl, RANKED_QUEUE } from './riot';
import { itemHolderStats, sampleSize, traitStats, unitStats, type StatRow } from './stats';
import { learnStrength } from './strength';
import type { ExplorerData } from '../src/explorer/data';

const USAGE = `Usage: npm run kb -- <command>

  patch <patch> <set> <start>
                            Register when a TFT patch went live, e.g. patch 19.2 19 2026-12-16T12:00Z.
                            Riot no longer reports a match's patch, so matches are labeled by this calendar
  static <patch>            Load the set's units, traits and items from Riot Data Dragon (Set 19 on)
  ingest [patch]            Load Set 18-and-earlier data from CommunityDragon (League version numbers)
  diff [from] [to]          Compute changes between two ingested patches (default: newest two)
  notes <patch> <url>       Store the text of an official patch-notes page
  me <Name#TAG> [count]     Check the Riot key: resolve your Riot ID and list recent matches
  crawl [--tiers challenger,grandmaster] [--max 500] [--per-player 10] [--days 14]
                            Collect ranked matches on the newest ingested patch
  stats units|traits [--min 30]
  stats items <character_id> [--min 20]
  export [patch] [--out public/data]
                            Write the explorer's snapshot of a patch (default: newest) for the app to load
  strength [patch] [--out public/data]
                            Learn what wins from an exported snapshot, for the app's "Who wins?" page.
                            export does this too
  augments [patch] [--out public/data]
                            Read what each augment gives from Riot's public list, for "Who wins?".
                            export does this too
  status                    Show what the knowledge base holds

  crawl tiers: challenger, grandmaster, master, diamond, emerald, platinum, gold, silver, bronze, iron`;

function table(rows: StatRow[]) {
  console.table(rows.map((row) => ({
    key: row.key,
    boards: row.boards,
    avg: row.avgPlacement.toFixed(2),
    top4: `${(row.top4Rate * 100).toFixed(1)}%`,
    win: `${(row.winRate * 100).toFixed(1)}%`,
    play: `${(row.playRate * 100).toFixed(1)}%`,
  })));
}

function writeStrength(data: ExplorerData, out: string) {
  const model = learnStrength(data);
  writeFileSync(path.join(out, `strength-${data.patch}.json`), JSON.stringify(model));
  console.log(`Learned from ${model.games} games. On games it hadn't seen, it picked 1st over 2nd ${(model.close * 100).toFixed(1)}% of the time.`);
}

async function writeAugments(data: ExplorerData, version: string, out: string) {
  const list = readAugments(await fetchAugments(version), data, version);
  const images = await mirrorImages({ ...data, units: [], traits: [], items: list.augments.map(({ id, name, image }) => ({ id, name, kind: 'augment', image })),
    imageBase: `https://ddragon.leagueoflegends.com/cdn/${version}/img` }, path.join(out, 'img'));
  writeFileSync(path.join(out, `augments-${data.patch}.json`), JSON.stringify(list));
  console.log(`${list.augments.length} augments, ${list.augments.filter(a => a.gifts.length).length} give something "Who wins?" can place. ${images.failed.length} icons unavailable.`);
}

async function main() {
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env is fine for commands that need no key.
  }
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      tiers: { type: 'string', default: 'challenger,grandmaster' },
      max: { type: 'string', default: '500' },
      'per-player': { type: 'string', default: '10' },
      days: { type: 'string', default: '14' },
      min: { type: 'string' },
      db: { type: 'string' },
      out: { type: 'string', default: path.join('public', 'data') },
    },
  });
  const [command, ...args] = positionals;
  const db = openDb(values.db);
  const requirePatch = () => {
    const patch = latestPatch(db);
    if (!patch) throw new Error('No patch ingested yet. Run: npm run kb -- ingest');
    return patch;
  };

  const riotClient = () => clientFromEnv();

  switch (command) {
    case 'patch': {
      const [patch, set, start] = args;
      const startsAt = Date.parse(start ?? '');
      if (!patch || !Number(set) || Number.isNaN(startsAt)) {
        throw new Error('patch needs <patch> <set> <start>, e.g. patch 19.2 19 2026-12-16T12:00Z');
      }
      db.prepare('INSERT OR REPLACE INTO patch_calendar VALUES (?, ?, ?)').run(patch, Number(set), startsAt);
      console.table(db.prepare(
        "SELECT patch, set_number, datetime(starts_at / 1000, 'unixepoch') AS starts_utc FROM patch_calendar ORDER BY starts_at",
      ).all());
      break;
    }
    case 'static': {
      const patch = args[0] ?? '';
      const row = db.prepare('SELECT set_number FROM patch_calendar WHERE patch = ?').get(patch) as
        { set_number: number } | undefined;
      if (!row) throw new Error(`Register the patch first: npm run kb -- patch ${patch || '<patch>'} <set> <start>`);
      console.log(ingestDdragon(db, await fetchDdragon(), patch, row.set_number));
      break;
    }
    case 'ingest': {
      const { data, version } = await fetchTftData(args[0] ?? 'latest');
      console.log(ingest(db, data, version));
      break;
    }
    case 'diff': {
      const patches = (db.prepare('SELECT patch FROM patches').all() as { patch: string }[])
        .map((row) => row.patch).sort(comparePatch);
      const from = args[0] ?? patches.at(-2);
      const to = args[1] ?? patches.at(-1);
      if (!from || !to || from === to) throw new Error('Need two ingested patches to diff.');
      const changes = storeDiff(db, from, to);
      console.log(`${from} -> ${to}: ${changes.length} changes`);
      for (const c of changes.slice(0, 40)) {
        console.log(`  ${c.entity} ${c.name} ${c.field}: ${c.old ?? '-'} -> ${c.new ?? '-'}`.slice(0, 160));
      }
      if (changes.length > 40) console.log(`  ... ${changes.length - 40} more in patch_changes`);
      break;
    }
    case 'notes': {
      if (args.length < 2) throw new Error('notes needs <patch> <url>');
      console.log(`Stored ${await ingestNotes(db, args[0], args[1])} characters for ${args[0]}`);
      break;
    }
    case 'me': {
      const [gameName, tagLine] = (args[0] ?? '').split('#');
      if (!gameName || !tagLine) throw new Error('me needs a Riot ID, e.g. npm run kb -- me "Name#NA1"');
      const client = riotClient();
      const account = await client.account(gameName, tagLine);
      console.log(`${account.gameName}#${account.tagLine} puuid=${account.puuid}`);
      const ids = await client.matchIds(account.puuid, Number(args[1] ?? 5));
      if (!ids.length) console.log('No TFT matches found for this account in this region.');
      for (const id of ids) {
        const { info } = await client.match(id);
        const me = info.participants.find((p) => p.puuid === account.puuid);
        const when = new Date(info.game_datetime).toISOString().slice(0, 16).replace('T', ' ');
        const queue = info.queue_id === RANKED_QUEUE ? 'ranked' : `queue ${info.queue_id}`;
        console.log(`  ${id}  ${when}  ${queue}  placement ${me?.placement ?? '?'}  level ${me?.level ?? '?'}`);
      }
      break;
    }
    case 'crawl': {
      const client = riotClient();
      const patch = requirePatch();
      const start = db.prepare('SELECT starts_at FROM patch_calendar WHERE patch = ?').get(patch) as
        { starts_at: number } | undefined;
      const sinceSec = Math.max(
        Math.floor(Date.now() / 1000) - Number(values.days) * 86_400,
        start ? Math.ceil(start.starts_at / 1000) : 0,
      );
      console.log(`Crawling ranked matches on patch ${patch}`);
      console.log(await crawl(db, client, {
        patch,
        tiers: values.tiers.split(','),
        maxMatches: Number(values.max),
        perPlayer: Number(values['per-player']),
        sinceSec,
        log: console.log,
      }));
      console.log(sampleSize(db, patch));
      break;
    }
    case 'stats': {
      const patch = requirePatch();
      const min = values.min ? Number(values.min) : undefined;
      console.log(`Patch ${patch}, final boards only:`, sampleSize(db, patch));
      if (args[0] === 'units') table(unitStats(db, patch, min));
      else if (args[0] === 'traits') table(traitStats(db, patch, min));
      else if (args[0] === 'items' && args[1]) table(itemHolderStats(db, patch, args[1], min));
      else throw new Error('stats needs units, traits, or items <character_id>');
      break;
    }
    case 'export': {
      const patch = args[0] ?? requirePatch();
      const row = db.prepare('SELECT cdragon_version FROM patches WHERE patch = ?').get(patch) as
        { cdragon_version: string } | undefined;
      // Icons come from Data Dragon; patches loaded with "static" record its version as "ddragon <version>".
      const version = row?.cdragon_version.startsWith('ddragon ') ? row.cdragon_version.slice(8) : undefined;
      const data = exportPatch(db, patch, version ? await fetchDdragon(version) : undefined);
      mkdirSync(values.out, { recursive: true });
      if (data.imageBase) {
        // Serve icons from the app itself: remote images can be blocked by extensions or networks,
        // and the desktop app should work offline. The snapshot then points at ./data/img.
        const fetched = await mirrorImages(data, path.join(values.out, 'img'));
        data.imageBase = './data/img';
        console.log(`Icons: ${fetched.downloaded} downloaded, ${fetched.kept} already present, ${fetched.failed.length} unavailable`);
      }
      writeFileSync(path.join(values.out, `${patch}.json`), JSON.stringify(data));
      writeFileSync(path.join(values.out, 'index.json'), JSON.stringify({ patches: [patch] }));
      console.log(`Wrote ${data.boards.length} boards from ${data.matches.length} matches to ${values.out}`);
      try {
        if (version) await writeAugments(data, version, values.out);
        writeStrength(data, values.out);
      } catch (error) {
        console.log(`Skipped "Who wins?": ${error instanceof Error ? error.message : error}`);
      }
      break;
    }
    case 'augments': {
      const patch = args[0] ?? requirePatch();
      const row = db.prepare('SELECT cdragon_version FROM patches WHERE patch = ?').get(patch) as { cdragon_version: string } | undefined;
      if (!row?.cdragon_version.startsWith('ddragon ')) throw new Error(`Run "npm run kb -- static ${patch}" first.`);
      await writeAugments(JSON.parse(readFileSync(path.join(values.out, `${patch}.json`), 'utf8')) as ExplorerData, row.cdragon_version.slice(8), values.out);
      break;
    }
    case 'strength': {
      const patch = args[0] ?? requirePatch();
      writeStrength(JSON.parse(readFileSync(path.join(values.out, `${patch}.json`), 'utf8')) as ExplorerData, values.out);
      break;
    }
    case 'status': {
      for (const t of ['patch_calendar', 'patches', 'units', 'traits', 'items', 'patch_changes', 'patch_notes', 'matches']) {
        const rows = db.prepare(
          t === 'patch_calendar' || t === 'patches' || t === 'patch_notes' || t === 'patch_changes'
            ? `SELECT COUNT(*) AS n FROM ${t}`
            : `SELECT patch, COUNT(*) AS n FROM ${t} GROUP BY patch`,
        ).all();
        console.log(t, JSON.stringify(rows));
      }
      break;
    }
    default:
      console.log(USAGE);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
