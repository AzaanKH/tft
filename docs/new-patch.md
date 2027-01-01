# When a new patch goes live

What to do in Hexline for a new TFT patch, in order. It is written for 19.3, which other sites expect around January 6, 2027.
Riot had not published the notes or the date when this was written on January 1, so take both from Riot.

## 1. The day it goes live

- [ ] Add the patch and its date in **Capture**, under "Patch 19.2 since …". Games from that day on get the new label, including ones already recorded. The date counts from noon. A game played earlier that day keeps the old patch.
- [ ] Add it to `KNOWN` in `src/capture/patches.ts` with the real start time, so that everyone who uses Hexline gets it.
- [ ] Read a first recorded game and look at its timeline. If stage, gold, level, health, shops or items are blank or wrong, the screen has changed: see "The video reader" below.

**What keeps happening** needs nothing. It stays on 19.2 until six 19.3 games have been read, then moves over by itself. You can switch back at any time.

## 2. Official notes

- [ ] Store them: `npm run kb -- notes 19.3 <url>`.
- [ ] Go through them with sections 4 and 5 of this page. Most of a patch is damage and health numbers, and those are not written down anywhere in Hexline. What matters here is anything about shop odds, champion pools, XP, unlocks, items, augments, and the champions in the guides.

## 3. Ranked data

Do this a few days in, when enough games have been played. Until the last step Hexline keeps showing the 19.2 data, labelled as such.

- [ ] Renew `RIOT_API_KEY` in `.env`. Development keys last 24 hours.
- [ ] Register the patch for the ranked data. This calendar is separate from the one in Capture: `npm run kb -- patch 19.3 19 <start, like 2027-01-06T12:00Z>`.
- [ ] `npm run kb -- static 19.3`. It prints the Data Dragon version. 19.2 used 16.24.1. If it still says that, Riot has not updated the names, costs and pictures yet: wait and run it again.
- [ ] `npm run kb -- diff` lists champions, traits and items that were added, removed, renamed or changed cost. It cannot show balance changes, because Data Dragon has none.
- [ ] Collect games. 19.2 has 4,801: challenger 373, grandmaster 422, master 506, diamond 1,200, emerald 1,150, platinum 1,150. Run `npm run kb -- crawl --tiers <tier> --max <number>` for each. `crawl` always takes the newest patch loaded with `static`, so 19.2 can't be topped up after that step.
- [ ] `npm run kb -- export`. **This switches the app over.** It also relearns "Who wins?" and reads the augments. With too few games, Board duel, Find the third and the item numbers get thin.
- [ ] Close Hexline and start it with `npm run app`. That builds the new data into the app and gives the item reader the new pictures.

To go back, put `{"patches":["19.2"]}` in `public/data/index.json`. The export does not delete the 19.2 files.

### What switches off by itself

Once the ranked data is 19.3, these stop showing until their check is changed from `'19.2'`. Change it only after checking what it protects.

| What goes away | Where |
| --- | --- |
| "How it finished in ranked" in Line guides | `guideStats` in `src/learn/guides.ts` |
| How often a unit is contested, in the scouting help | `rankedOverlap` in `src/learn/scouting.ts` and `src/learn/ScoutPanel.tsx` |
| The slam practice. Item bench shows its older build question instead | `canPracticeItems` in `src/learn/SlamPractice.tsx` |
| Real boards as examples in Roll budget | `exampleBoard` in `src/learn/rosters.ts`, and the message in `src/learn/TrainingBoard.tsx` |
| "Team utility" in Board duel | `src/learn/BoardDuel.tsx` |

## 4. Numbers to check against the notes

These are written into the code and **keep being used**, whatever the patch.

| Number | Where | Used by |
| --- | --- | --- |
| Shop odds, copies of each champion, pool sizes | `src/learn/rolling.ts` | Roll budget, the odds lab, Trace, the coach's `compare_roll_plans` |
| XP for each level | `xpNeeded` in `src/learn/journey.ts` | Roll budget, and levels after the next one in Trace |
| Gold per round, interest, 2 XP per round, 4 XP for 4 gold | `src/learn/journey.ts`, `src/learn/rolling.ts`, `src/film/trace.ts` | The same |
| What item effects do, and which components make them | `src/learn/itemLessons.ts` | The slam practice |
| Champions that can be unlocked, and how | `src/learn/guides.ts`, `src/learn/openings.ts` | Line guides, Openers |

When they are right for 19.3, change the patch they name: `RollPractice.tsx`, `DecisionRun.tsx` and `TrainingBoard.tsx` in `src/learn`, `src/film/GuideTrace.tsx`, and `coach/tools.ts`.

## 5. Guides to read again

Written by hand from TFT Academy, Mobalytics and BunnyMuffins. Wait until those sites have updated their own pages, then change the text, the patch and the day it was read.

| Guide | Where | Read |
| --- | --- | --- |
| Six line guides, and the notes on the Annie and Jax nerfs | `src/learn/guides.ts`, `LineGuides.tsx` | December 22 |
| Openers, and the boards they lead to | `src/learn/openings.ts`, `Openers.tsx` | December 22 |
| Positions and threats | `src/learn/hexes.ts`, `Positioning.tsx` | December 22 |
| Lineups in Roll budget | `src/learn/rosters.ts` | From the 19.2 ranked data |
| TFT Academy's augment picks | `src/learn/augmentPicks.ts`, `Planner.tsx` | December 29 |
| The guide boards the guided review refers to | `capture/guideTurns.ts` uses the openers. Change the patch it names | December 22 |

Line guides, Openers and the augment picks say which patch they are from, so they are out of date but not misleading until then.

## 6. The video reader

Only if the first game reads badly.

- **Positions and digits:** `capture/reader/hud.ts` and `capture/reader/templates.ts`.
- **Names:** `capture/reader/letters.ts`.
- **Items:** nothing to edit. It compares against the pictures from `export`, so a new item is unknown until section 3 is done.
- **Augments:** the same. Games with an unknown one are looked at again by themselves once Hexline is restarted after `export`. If none are found, the row above your board has moved: `ROW` in `capture/reader/augments.ts`.

Try a change with `npm run read -- recordings/<time>.mp4`, which writes to `data/reads` and not to the recording.

## 7. Finish

- [ ] Find what still names the old patch:

  ```bash
  git grep -n "19\.2" -- src capture coach kb docs README.md ":!*.test.*"
  ```

  Some should stay: the patch dates, the examples in `kb/cli.ts`, and results in `docs/learning.md` that were measured on 19.2.
- [ ] Update the measured results in `docs/learning.md`, such as how often "Who wins?" is right, or leave them marked as 19.2.
- [ ] `node scripts/check.mjs` and `npx vitest run --maxWorkers=4`.
- [ ] Copy this page's numbers forward for the patch after.
