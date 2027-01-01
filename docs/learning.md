# Practice and post-game coaching

Run `npm run dev` and open **Learn**. Start with Roll budget or try a ranked-board quiz. Use the dice to favor a mode you haven’t tried yet. In quizzes, a miss returns once after two intervening rounds if the deck has enough questions left. Scores, streaks and the retry queue last for the session. Switch tabs without losing a half-built item set.

Give each mode a **Keep it**, **Maybe** or **Pass**, then add a note. **Copy all feedback** collects the four active ratings and notes for you to paste into chat. The app keeps them in this browser or desktop profile when local storage works. Clipboard restrictions bring up a selectable text box. Feedback is separate from the coach.

## Rolling practice

**Learn → Roll budget** opens on a decision. Pick a line by its carry and compare **Your board** with a **Ranked example**. Select any champion for their stars, cost and items. Compare a different spending plan after the reveal or rewind on the timeline to play it yourself.

| Line | Practice window | Comp and decision |
| --- | --- | --- |
| Ahri | 4-2 to 4-5 | Synthwave at level 8. How many temporary upgrades can you buy before looking for 2★ Ahri and Garen? |
| Kayle | 8 on 4-2, 9 around 5-5 | Roll at 8 for 2★ Kayle and Yorick, then save for a ninth slot. Every deeper roll pushes level 9 further away, and the comparison after each play shows by how much. |
| Vayne | 8 on 4-2, 9 around 5-5 | Juggernauts. The same level timing as Kayle, but neither Vayne nor Zac can appear before level 7, so you reach 8 with no copies of either. |
| Qiyana | First around 4-2, both by 4-5 | True Damage. Roll for Qiyana and Gragas at 6 from 3-2. |
| Jax | First around 4-2, both by 4-5 | Bodyguards. Roll for Jax and Nasus at 6 from 3-2. Seraphine is the third 3★ once both are in. |
| Ashe | First around 4-2, both by 4-5 | Beach Pop. Roll for Ashe and Annie at 6 from 3-2. Reassess on 4-1 before level 8 boards come online. |
| Draven | First around 4-5, both by 5-1 | Illbeats. Stay at 7 for Draven and Braum. A refresh that hits both costs 8g including purchases. Buying 8 would cut the share of 3-cost slots from 43% to 32%. |

The practice windows are flexible benchmarks informed by [BunnyMuffins’ Set 19 timing guide](https://bunnymuffins.lol/tft-leveling-guide/) and the Mobalytics [reroll guide](https://mobalytics.gg/tft/guides/how-to-play-reroll-comps). Kayle and Vayne follow the level timing in their [line guides](#line-guides). Splitting each window into a first upgrade and both upgrades is a coaching choice for these itemized duos. Ranked final boards contain no hit times. Spending floors and fight outcomes are illustrative.

**Can I slow roll?** samples 256 repeatable shop sequences from the current level, XP, bank and owned copies, buying both reachable upgrades. It assumes you survive, spend only excess gold on refreshes and buy affordable hits. It includes income, loot, natural shops and paid shops through the target round. A free shop the round after the target is too late. The first round in which at least half the samples have hit is calculated separately for one and both 3★ units. Once past the window, the check covers only the current decision. Rival counts stay fixed during the forecast. Special shops, unlock weights, untracked holdings and combat outcomes are omitted.

### Practice scouting

Open **Scout the lobby**, under the choices, before making a decision. Try **Ashe → Slow roll** on both 3-2 and 3-3 in the first deal. On 3-5 you have 60g and seven copies each of Ashe and Annie. **Try a rival** gives one other player five Ashe and three Annie. Predict which upgrade is more at risk, then open **Can I slow roll?** Compare the two columns. Change the count on another seat or choose **Rival 1 out** and watch how the same random draws play out. The hands you see in a single run can still be lucky or unlucky.

1. For a post-game review, use **Film room** and pause your own recording at a planning round when you looked at other boards. Count each opponent’s fielded units and bench in the same round. A 1★ counts as one copy, a 2★ as three and a 3★ as nine. A 2★ with two singles is five. Your own copies are already included. Choose a numbered seat and add stars or set the total directly.
2. Use **Early pairs** or **Level 8** to enter separate counts for the current board and later targets. Assume unseen holdings are unknown. Try the minimum you saw, then repeat with plausible extra copies. One player holding six copies has the same immediate effect on the pool as two players holding three each. Who might sell or keep buying changes the next decision.
3. Each seat carries forward until you edit it. Reduce a count for a sale. **Rival 1 out** returns everything held by that player across all tiers. [Shared pool rules](https://tft.ninja/guides/game-mechanics/the-shop) explain why sales and eliminations matter. **Clear all rivals** keeps the sampled draw sequence. **Restore script** on deals 1 and 2 resumes the authored examples. Rewinding a decision restores the assumptions used at that point.
4. Read the pool strip as your copies, then rival copies, then available copies. The standard bag has 30, 25, 18, 10 or 9 copies per champion for tiers 1–5 respectively, per [TFT Academy’s Set 19 tables](https://tftacademy.com/tools/tables). With seven Draven and ten held elsewhere only one remains. Two are needed for 3★. Spending more cannot finish Draven until at least one comes back. Consider what a Braum upgrade would do for the next fight. The exercise skips blocked upgrades and lets you recheck when there is no feasible target.

**Where do I get these counts?** also shows how often the champion appears on multiple final boards among complete eight-player ranked games in the 19.2 export where at least one player fielded it. Each player counts once per champion. Finishes happen at different times. Match history cannot establish simultaneous holdings, bench copies, planned comps or sales at a particular stage. Those historical rates never populate the simulation. [Riot’s TFT rules](https://developer.riotgames.com/docs/tft) exclude live opponent tracking and dynamic in-game recommendations. Use these exercises for practice or after the game.

**Copy for coach** includes the assumed rival counts for every decision. In the odds lab and the coach’s `compare_roll_plans` tool, use the total across rivals for each distinct pair. For example, `pairs: [3, 3, 4]` with `heldByPair: [6, 1, 0]` models two differently contested three-cost pairs and an open four-cost pair. This overrides the older uniform `contested` setting. The odds lab assumes two copies owned per target.

### Three experiments

- On Ahri under pressure, try up to three rolls on 3-2 and save on 3-5. Deal 1 offers Illaoi on roll two. Paying 4g for refreshes and 2g for the copy costs another 3g in interest through 4-2. You have 19g after buying 8 and 42 HP. Saving throughout leaves 28g after XP and 22 HP in these illustrative fights. Try a different deal or switch opponents and reassess the same search.
- On Ashe Deal 1, slow roll on 3-2 and 3-3. You reach 3-5 with 60g, seven Ashe and seven Annie. **Can I slow roll?** uses the same sampled offers for both spending limits and counts only paid-shop completions before this fight. Compare a five-refresh miss with a deeper search. On a stable board you can afford to miss. If losing the next fight would knock you out, the later timing is irrelevant.
- On Draven Deal 1, buy both and slow roll on 3-5 and 3-6. You start 4-1 with seven of each. Try slow rolling against **Burst damage**, rewind 4-1 and choose **Heavy tanks**. The same shop finishes Braum and leaves Draven one short. Compare how much HP Braum protects. On 4-2 decide how deep you would go for Draven if the early shops miss.

### How to read the evidence

The reference lineups occur in the 19.2 ranked export. The example count includes all final boards at that level with the exact champions, regardless of placement, items or stars. The view prefers a recorded board where both targets are upgraded with three items each. Its stars and items come from that single board. Without matching data, only an example lineup is shown. Front and back rows are illustrative because the export lacks positioning. The practice round uses selected supports and item holders, with an assumed bench for extra slots and automatic transfers. It does not reconstruct the history of that ranked game.

### What the exercise simulates

- **Switch shops** starts a new run. Deals 1 and 2 are authored examples until you edit rival counts. Sampled deals use five slots with a repeatable seed per deal, level, round and refresh. They subtract your tracked copies and entered rival copies from each champion and its cost tier. Slot weights stay fixed within each shop and excess duplicates are discarded. Special shops and unlock weights are omitted. Repeat a decision with the same holdings and buying strategy to reproduce the offers.
- **Facing** changes the opponent for this decision without restarting. Tank upgrades help more against burst, carry upgrades against heavy tanks. Illustrative losses also reflect pressure, stage and level. Zero HP ends a run. The ranked export contains no round-by-round combat or economy evidence.
- **Both** on a reroll line buys relevant copies in shop order. A single shared shop can finish two upgrades. A single-target choice skips the other unit for this decision, including natural offers before the next checkpoint. You can change focus each round. Reroll floors apply to refreshes. With 52g a slow roll can spend 2g on a shop, then buy a hit below 50g. Rebuilding without rolling becomes an option when you have less than 52g. Both itemized units are core to each scenario, so the run stays at the reroll level until both hit or time runs out.
- Each counted round you survive adds 5g, interest of 1g per 10g held up to 5g, and 2 XP. Buying 4 XP costs 4g and excess XP carries over. The jumps into levels 7, 8 and 9 require 36, 60 and 68 XP. Ahri buys 7 on 3-5, and Kayle and Vayne on 4-1, all automatically. Carousel is skipped. Neutral rounds give 8g of illustrative loot. On 3-7 the Ahri line also gets an Ahri. The Kayle line gets a Yorick, because Kayle is locked until level 7. The Vayne line gets neither, because both of its 4-costs are locked until level 7. [Vayne needs five star levels across Rock or Trickshot champions, and Zac needs five different Beach Pop or Juggernaut champions](https://tftanalytics.com/en/unlocks). The practice board meets both at 7. The run assumes you unlock Kayle at 7. Braum stands in for Pyke, who needs 85 gold after a fight. No sales, streaks, win gold or augment effects.
- Before the leveling window, **Compare with** projects both branches to 4-2 with no more paid rolls. It subtracts remaining XP costs to put both budgets on the same footing. From 4-2, the Kayle and Vayne lines project to level 9 on 5-5 the same way. If a later comparison ends at different levels, it flags the XP cost separately. **Review shops and income** shows which units came from each refresh or natural shop.

### Optional odds lab

Choose **Open odds lab** for a separate probability experiment. **Back to scenarios** restores your run.

In the 4-1 example, name the upgrade that would change your next fight. Compare two 3-cost pairs plus one 4-cost pair against the 4-cost alone. With seven rolls at level 7, the base model gives an 89% chance of at least one upgrade across the three targets, a 48% chance of two distinct upgrades and a 20% chance of finding the specific 4-cost. A supporting unit counts only if you would actually buy it and play it.

Choose a gold floor or adjust the roll limit. **Roll once** draws one paid shop. **Run to stop** continues from that point. The simulation buys the first qualifying copies and stops at your goal or roll limit. **Reset** clears the trial while keeping the plan. A lucky run can reward a poor decision. Compare the risk before and after changing the plan.

The model is pinned to 19.2. Level odds and base bag sizes come from [TFT Academy’s Set 19 tables](https://tftacademy.com/tools/tables), cross-checked against [TFT Flow](https://tftflow.com/tables/set19/shop-odds-pool-size-xp-table). The expanded pool assumes all regular 1–5 cost unlocks have full weight. [Riot’s unlock rules](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-1/) include guarantees and changes to appearance weights. Neither pool setting reconstructs the exact shop for a specific game.

- Each pair represents two owned copies of a distinct one-star champion. The model subtracts those copies plus any extra copies out per target from both its bag and its tier pool. All other copies remain available. It ignores 7-costs, guarantees, discounts, special shops and changing pool weights.
- For each target, its slot probability is the level’s chance of its cost tier times its remaining share of that tier. For five independent slots per roll and total target probability p, the chance of at least one upgrade in r paid rolls is `1 − (1 − p)^(5r)`. For two, subtract the probability of seeing exactly one distinct target as well. Duplicates count once.
- Expected rolls sum the probability of still searching before each refresh up to the cap. The expected number of purchases for a two-upgrade goal is the chance of reaching one plus the chance of reaching two. These are averages across attempts, including misses.
- Keep enough gold to buy the most expensive reachable target or two, pay 2g per refresh, and assume 1 interest per 10g left up to 5. The floor assumes the full refresh budget and purchase reserve are used. A miss or early hit can leave more gold. XP and future income are excluded.
- Timing prompts divide HP by last damage, rounded up, to illustrate the cost of waiting if losses repeat. Two or fewer losses to elimination raises urgency, three to four invites a short search, and five or more leaves room to save. These are practice heuristics. They do not forecast combat or determine an optimal spend.

## Team planner

**Learn → Team planner** shows everything worth knowing about a comp before you play it. Pick one of the 23 ready comps or choose **Your own** and add champions. Drag them on the board to move them. Click one to take it off or to build the comp around it. The planner keeps your last comp.

- **Who holds what.** The big items are the usual build: the item used most, then the one used most beside it, then the one used most beside those two. Only items anyone can build count. Hover over an item for its numbers. **All items in Explorer** opens the champion there.
- **Which boards count.** All of them field the champion the comp is built around, and as many of its other champions as leaves 400 boards (or 100 for rare comps), but at least half of them. The page says how many. When fewer than 150 of those boards have a champion with every slot filled, its items come from every board with that champion, and the page says so.
- **Better, worse or no clear difference.** An item is compared with other full builds on boards of the same level, with the champion at the same star. A plain average would credit an item for boards that were already ahead. An item needs 30 boards, a margin of at most half a place and a difference outside a 99% margin. With 95%, one or two of the thirty items on each champion would be called wrong by chance.
- **Slam or wait.** For every champion that usually ends up full, two comparisons at the same level and star: another item in the last slot against the usual build, and that slot empty against another item. In the 19.2 games the first cost 0.04 places (±0.03) and the second 0.63 (±0.07). It is one answer for all comps, because a single comp has too few boards with a slot left empty. Final boards don't show when an item was built, and a player with an empty slot often got fewer items, so part of that gap is not about waiting.
- **Radiants, artifacts and emblems.** Radiants and artifacts are counted on every board with the champion, as one comp has too few. They come in order of use, from ten boards up, and only those that pass the same test as other items get a green or red edge. Emblems come from the comp's own boards.
- **Augments.** TFT Academy's picks were read from its comp pages on December 29, 2026 and are kept by hand in `src/learn/augmentPicks.ts`. The second list matches what an augment hands out with the comp's items and with traits that three or more of its champions share. Riot leaves augments out of match history, so neither list comes with results.

The planner shows no average placement for a comp. Boards that field all nine champions had to survive long enough to reach level 9, so big comps would always look best.

## Emblems

**Learn → Emblems** goes from emblems to comps. Click up to five emblems, two of the same if you have them, and it lists the comps that use the most of them: the usual team, who wears each emblem and the trait level it reaches. **Open in team planner** takes the comp there. With nothing picked, the page lists every emblem with the comps that play it.

- **A comp** is named after the champion with the most damage items on a board. Items count as damage or defence by their components.
- **When an emblem counts.** Only when its trait would have been a step lower without it. An emblem on a board that had the trait anyway, or never reached it, was just an item. K/DA adds up stars, so its emblem is worth the stars of its wearer.
- **When a comp uses it.** On at least 20 of its boards and 2% of them, or 10 boards for a second copy. A comp is said to use several at once when at least five boards did. Otherwise the page says that no comp does.
- **Better or worse** compares the boards that used as many of your emblems at once as the comp is listed for with the same comp without them, at the same level and with its carry at the same star. Comps are not compared with each other: one that rerolls a cheap champion stays on a low level by choice, so it would look better than it is.

### Three random emblems

The Trait Tree gives three random emblems. In a test with 400 random hands, only one had a comp that really used all three, so there is mostly nothing to look up. When no comp used all of your emblems at once, the page looks at where they would fit instead:

- **Room for an emblem.** Hexline takes the emblems off every real board, counts its traits and checks whether yours would have raised one. If not, it counts how many champions of the trait were missing. K/DA counts stars, taken as two for each champion.
- **The order.** Comps are sorted by how many champions they are short of using all of your emblems, on average over their boards. The team shown comes from the boards with the most room, and the traits and missing champions beside it are counted on that team. Carries of nearly the same team count as one comp, and the page names the others.
- **Was it right?** Checked on the 19.2 players who wore three different emblems: at the same level, those on one of the first two comps for their emblems finished 0.26 places better (±0.20) than everyone else. For all five comps it was 0.18 (±0.19), which is not a clear difference. So the order is a hint about what fits, not a ranking of strength.
- **Using all three.** Of the boards that wore three emblems, whichever they were, those where all three raised a trait finished 0.38 places better (±0.19) at the same level than those where two did. That compares players' own choices, so it doesn't prove that a third emblem is what helped.
- **Deal me a Trait Tree** gives you a random hand to practice with.

**By comp** turns the list around: every comp with the emblems that would raise a trait on at least 60% of its boards. Look for the row with the most of yours.

The rosters come from the same file as [Who wins?](#who-wins). Without it (`npm run kb -- strength`), this part and **By comp** are missing.

Emblems stays open during a game, like Explorer: you look up stats from ranked games that were played before. Hexline never reads your emblems from the game.

## Line guides

**Learn → Line guides** explains how to play six lines from patch 19.2: Qiyana and Evelynn, Ashe with Lulu and Annie, Jax with Nasus and Seraphine, Draven with Kai’Sa and Braum, Kayle with Yorick, and Vayne with Zac and Graves. Each shows the units and their items, when to level, where to roll, what to do in each stage and what makes the line worth playing. **Practice this line** opens the matching Roll budget run. Under a run, **Read the Kayle guide** (or whichever line you are on) goes the other way. An unfinished run is kept if it is already on that line. Reading a guide does not count as an exercise.

The climb shows your level over the game, with the level where the line spends its gold in orange. The rounds are not to scale, because two level-ups can be one round apart. Timing, unlocks and tips come from the patch 19.2b guides on TFT Academy and Mobalytics, read on December 22, 2026. **See the full guide** opens the TFT Academy page. Items follow those guides and the most common builds in the ranked export. The text is written by hand in `src/learn/guides.ts`, so it does not follow a new patch by itself. If your ranked games are from another patch, the guide says so.

**How it finished in ranked** is counted from the loaded 19.2 games. A board belongs to a line when it has the first two champions. For Kayle and Vayne, the carry must also hold at least two items. The rows compare average placement by level, by how many of the three core units reached 3★ (reroll lines only) and by whether another player in the same game finished with the same line. A group needs 30 boards to appear. None of these is a cause: players who are ahead live longer, level higher and upgrade more. “Alone” counts final boards only, so a player who gave the line up earlier in that game is missed.

## Positioning

**Learn → Positioning** has two exercises. **Fix the board** shows your board across from another, draws what one ability will do, and asks you to move units until it goes your way. There are ten, from Thresh's Captivate to Janna's tornado. **Place your board** gives you a line's final units on the bench and asks you to place them. Its feedback is a short list of rules, each with a reason, not a match against one correct hex.

The final boards come from TFT Academy and the threats from Mobalytics, BunnyMuffins and champion ability text, all patch 19.2 and read on December 22, 2026. The board uses the game's hex distances. Tests check that every guide board passes its own rules, that every rule can fail, that each threat starts unsolved, and that each has more than one answer. Real fights also depend on range, movement and timing, which the exercise leaves out.

## Openers

**Learn → Openers** starts from what you were given. Pick units and components, and the closest of 11 openers move to the front. Each shows its early board next to the final board of a line it can become, with the units that stay lit up, the items that move to a new holder, and what to do in stages 3 and 4. There are 23 lines to go to. Lines that have a guide also link to it and to its practice run.

The matching counts what you picked. It does not rate how strong an opener is, because ranked match history has final boards only. When two of an opener's items need the same component, it says which one you could make *instead*. Openers and stage notes come from BunnyMuffins, and final boards from TFT Academy.

## Who wins?

**Learn → Who wins?** compares two late boards. Start each side from a guide's final board or an empty one, or load the last two boards from a ranked game. Then change champions, stars and items. The page shows the chance that one board finishes above the other, what helps each side most, and how far your last change moved it. Under 60% it says the boards are too close to call.

It is a logistic model, trained by `npm run kb -- strength` and at the end of every `npm run kb -- export`. It learns from pairs of top-four boards in the same ranked game. Each board is described by its units, stars, items, who holds them, active traits and team size. The export does not list which champion has which trait, so `kb/strength.ts` works that out from the active trait counts. Sona joins a different band each game, so her trait is not counted.

On patch 19.2 it learned from 19,077 boards in 4,801 games, played up to December 22, 2026. Each game was scored by a model that had not seen it:

| When it said | It was right | Pairs |
| --- | --- | --- |
| 50–60% | 54% | 3,566 |
| 60–70% | 65% | 3,741 |
| 70–80% | 76% | 4,438 |
| 80–90% | 86% | 5,681 |
| 90% or more | 96% | 11,000 |

Those rows are for two top-four boards. The page can also load boards that finished lower, so it keeps their record apart and quotes the one that fits:

| When it said | Right, both 5th or lower | Right, one 5th or lower |
| --- | --- | --- |
| 50–60% | 55% | 60% |
| 60–70% | 64% | 73% |
| 70–80% | 74% | 86% |
| 80–90% | 85% | 95% |
| 90% or more | 96% | 99.5% |

It picked 1st over 2nd 71% of the time. Those two boards usually fought each other last, so this is the hardest case and the closest to a real fight. The version before it, trained on 2,300 games from before the December 18 balance changes, was also tested on 2,501 games played after them. It picked 1st over 2nd 71% of the time (give or take 2) and every row of its table was off by 1 point at most. So small balance changes within a patch did not throw it off, and doubling the games made it steadier rather than much sharper.

Ranked games you load on the page were part of the final training, so it does slightly better on those.

Its limits:

- It predicts who finishes higher. A board can also place well because of earlier rounds, so this is not a fight simulator.
- It cannot see positioning or health, and it only sees an augment's items, emblems and team slots (below).
- Items and champions are credited with what good boards had in common. That does not prove the item caused the win. Adding a star, item, trait step or unit is never allowed to lower a board.
- Thief's Gloves take all three slots, so putting them on a unit that already holds items can lower it. The two items they rolled that round are left out when a board is loaded.
- Boards with fewer than 7 units get no answer, because almost none reached the top four. A star level seen fewer than 30 times for that cost, such as a 3★ 5-cost, cannot be picked.
- Guides give no star levels, so their boards start with each unit's most common one on top-four boards.

### Your own games

**Load one of your games**, or **See what would have helped** in Match report, puts your last board on side A. Side B is the player who finished one place above you, or 2nd place if you won. If the other boards of that game aren't saved, side B stays empty for you to fill. Either side can switch to any other board from that game.

**What would have helped A most** lists the one upgrade, the one item and the one new unit that raise A's chance most against that B. It leaves out changes you could hardly expect to make: a 3★ is only offered where it is the usual sight for that champion on top-four boards, and a new unit arrives at 2★, or at 1★ if it costs 4 or 5. If the board already filled its level, the new unit replaces someone and takes over their items. It does not know your gold, shops or augments. Treat it as a question to check in the video, not as the mistake that lost the game.

Hexline saves the other seven boards with your recording by placement only, without names or account ids, and only if there is one for every place. Games linked before that are filled in the next time the recorder starts. Someone who sold their board before going out can show up with only a few units left.

### Trying augments

**Try augments** compares up to three augments on either board. Riot removed augments from match history in November 2024, so nobody can measure from it which ones win, and these are **not** augment win rates. The page only works out what the things an augment hands you would do for the board:

- Named items and emblems go where they raise the chance most. **Put it on A** shows where, once per augment until you undo it.
- Random gifts are dealt 60 times. The range covers the middle 80% of those deals.
- When you choose, it takes the best of what is offered. An anvil's text gives no number, so Hexline assumes four options, the number on Portable Forge.
- A team slot, including Tactician's Crown, Cape and Shield, holds an ordinary unit with no items.
- An emblem that has to match a champion's class or traits, and an item that makes its holder take up another team slot, are left out, because the page can't work out what you would really get.
- Champions, components, gold, and downsides such as Cursed Crown's double damage are not counted.

About a quarter of the augments give something it can judge. The rest are listed under **Can't be judged here**. The list and texts come from Riot's public Data Dragon files through `npm run kb -- augments`, which `export` also runs. For one carry's damage with different items, the page links to [TFT Simulator](https://tftsimulator.app).

## Slam or greed

In **Learn → Item bench**, choose a comp and decide whether to combine two components now or reserve one for a different item. Each of the seven practice lines has a resistance decision and a healing decision. Before choosing, ask which enemy matters, which ally will reach them and how many fights the board can afford to wait.

Try **Beach Pop** with **Losing HP**. Ashe can make Last Whisper now or hold the Glove for Infinity Edge. Make a choice, then use **Replay same drop** to try the other play. Switch to **Already covered** to give Taric Evenshroud without changing the next drop. Would you still put Last Whisper on Ashe if Taric stayed alive through both fights? What if Ashe switched targets?

- **Try the other drop** alternates between a needed part and a miss. The two examples are handpicked. Their selection tells you nothing about drop odds. When you wait, every offered recipe uses two of your three parts and shows what remains.
- **Can the holder skip the item?** counts final boards featuring both listed champions with a three-item build on the intended holder. Normal and Radiant copies of the target both count. If available, a top-four finish without that item shows one alternative. Build comparisons exclude Thief’s Gloves and its Radiant version because their gear changes each round.
- **Shred, Sunder and Anti-heal** show how each effect fits the carry, how another unit might deliver it and what can go wrong. The counts include any final board with the duo, even if its other champions differ from the example lineup. Each effect counts once per board. The teammate count requires that the carry held no tracked item for that effect. These are inventory snapshots. They can include temporary items and omit abilities, traits, artifacts and augments as sources of the effect.

The scenarios use [Set 19 recipes](https://tftdesk.com/en/items/) and [combined item effects](https://mobalytics.gg/tft/items/combined). The damage examples isolate a single modifier with the [positive resistance formula](https://www.tftnumbers.com/wiki/armor-and-magic-resist), multiplying damage by 100 / (100 + resistance). Their health totals and fight windows are illustrative. The export has no slam times, component offers or HP saved. A lucky next drop earns no points.

Champion details change the tradeoff. [Annie](https://mobalytics.gg/tft/champions/annie) can apply Wound herself. [Evelynn](https://tftanalytics.com/en/champions/evelynn) ignores 40% of magic resist. [Yuumi](https://mobalytics.gg/tft/champions/yuumi) and [Leona](https://mobalytics.gg/tft/champions/leona) can lower magic resist. The damage types follow the Set 19 descriptions for [Ahri](https://mobalytics.gg/tft/champions/ahri), [Kayle](https://tftanalytics.com/en/champions/kayle), [Qiyana](https://tftanalytics.com/en/champions/qiyana), [Vayne](https://tftanalytics.com/en/champions/vayne), [Jax](https://tftanalytics.com/en/champions/jax), [Ashe](https://mobalytics.gg/tft/champions/ashe) and [Draven](https://mobalytics.gg/tft/champions/draven). The scenarios require a matching 19.2 roster. **Build quiz** remains available for other exports.

## What counts as evidence

Three quizzes read the newest export listed in `public/data/index.json`. The inspected 19.2 export contains 4,801 ranked games and 38,408 final boards. The game’s tier is the crawl source. The sample does not represent all TFT players. Calculations count each board once per feature, even if it has two copies of the same unit.

| Exercise | What you practice | How Hexline checks the answer |
| --- | --- | --- |
| Board duel · Hard | Pick a focus and compare two closely matched final boards. | Same lobby, level, team size (7–10) and number of three-item holders (at least two). At most one item and one upgraded 4+ cost unit apart, with at most 12g difference in base copy value. Their actual placements differ by one or two. |
| Board duel · Classic | Read upgrades and item concentration. | Same final level, five to ten units each, at least two placements apart. Both modes draw one pair per eligible complete lobby. Finishes do not reveal a direct fight result. |
| Find the third · Comp read | Use common items, level and traits to recognize a core. | Start with a pair on at least 60 boards. The most frequent teammate has at least 25% share and leads both displayed alternatives by at least 10 percentage points. Compare with overall usage and see one board that fielded all three. |
| Find the third · What’s rising? | Separate popularity from change in popularity. | Compare each teammate’s share among boards with the pair in two periods. Pick the largest increase among the three displayed. A clue highlights a rising trait when available. |
| Item bench · Build quiz | Assemble a plausible set and recognize flexible slots. | Choose three distinct items from six. The target is the most frequent exact trio available from those choices, in any order. A question needs 60 boards with a three-item holder and 10 examples of the target. Tied puzzles are skipped. The pool uses items classified as `other` excluding component, emblem and unique-item IDs. |

**Hard** estimates base copy value from shop cost times 1, 3 or 9 copies at one, two or three stars. **Comp read** shows the most frequent final level and up to three common active traits across boards with the pair. An item appears on a core champion if it was their most frequent item and appeared on at least 15% of those boards.

**What’s rising?** splits games at the median start time separately within each crawl tier, then pools the earlier and later groups. Games with missing times and tiers without a usable split are skipped. Each pair needs at least 80 boards per period. Each choice needs eight appearances in both periods. The winner must gain at least six percentage points and beat both alternatives by at least three points of growth. The context and example lineup come from the later group. This short sample can reflect changes in who was sampled. It does not predict the next patch.

These thresholds are exercise design choices. They make an answer readable and rule out ties. They do not establish statistical significance. Final boards omit failed pivots, units sold earlier, components offered, health, positioning and the order of fights. Matching on level still leaves other differences. Popularity and final placement cannot identify the best play in a particular round.

## While you are in a game

Riot does not allow an app to help with a game while it is played. When Hexline sees that you are in one, Learn waits until it is over and then opens again as you left it. The [line guides](#line-guides), the [team planner](#team-planner) and [Emblems](#emblems) stay open, as they only look up what was known before your game. **Review with AI** and the tools for connected AI apps wait too. In a browser without the capture service, Hexline cannot tell that you are playing.

## Using an LLM

**Copy for coach** after a reveal puts the question context, your choice, observed evidence and a practice prompt on the clipboard. Paste it into a model to discuss the tradeoff. **Capture → Copy board for coach** does the same for your own linked final board, omitting account, match, recording and file identifiers. A linked match currently has no reliable patch field. Confirm the patch before comparing it with a snapshot.

No model subscription or credentials are required for Learn. The optional MCP server reads the ranked export, your finished recordings and the lessons you saved from reviews. It has no tool to start or change a recording, and none for settings, feedback, environment secrets or live game state. A recording appears only after it has been read, which happens once the game is closed. Frames can only be taken from between its first and last round, where the recording shows the game.

What the tools return goes to the model provider of the client you connect. For recordings that includes full frames of your screen, with other players' names and anything else that was visible. Connect it only where you want that data used.

### Review a game in Film room

Open **Film room** and press the game's name in the header to switch between recordings. Unlinked games can be reviewed once you use **Read video** in Capture.

- The number on the left is your health after the round the video is in, with your gold and level at its start and end. The lobby after that round is on the right. A question mark or “Not readable” means a value could not be read.
- The landscape along the bottom is everyone's health in the video's own time. Yours is the thick line. Point at a player in the lobby to make their line stand out, or press them to keep it. Drag anywhere on the landscape to seek, or focus it: arrow keys move by one second, Page Up and Page Down by one round. The **Round** list also jumps to a round.
- **Frames** shows small pictures of the video above the landscape. **Gold** swaps the landscape for starting and ending gold and the change in health of every round.
- **Events** opens on the rounds where you lost health, and keeps the knockout. **All rounds** adds the rest and your level increases. Gold and health beside an event are the last values read that round. A round with no health loss could be a carousel or a fight.
- Press **Lobby after** a round for the full standings with what the round cost each player, and your final board and traits if the game is linked.

#### Name your units

The small map at the top left shows where your units stood going into the round's fight. After each fight the game shows a list of who fought. Hexline reads it and works out who stood where, so most units already have their name. It asks you about the ones that are left.

- Press **Name your units** under the map. Hexline shows a unit cut from the video, the one with the most rounds first. Pick one of the names it offers, or type a few letters and press Enter. **Skip** goes on to the next one.
- If the lists leave only a few champions, Hexline offers just those. That happens when two units always fought together. One answer often settles the other too. Otherwise the names offered first are what the unit looks like, or what you bought last before it showed up.
- A name that comes only from a unit you named before is marked **looks the same**. Anything unclear stays without a name. In four test games, nine in ten places on the boards had a name before the first question.
- **No champion** lists units the game shows with an unknown picture, such as summoned ones. They need no name.
- Leave the damage list open for a moment after a fight when you can. If you click a unit or look at somebody else's board right then, that round has no list, and Hexline may have to ask more.
- Under **Named**, each champion has the rounds it stood on your board. Press one of those to correct the name or take it back. Everything that followed from it changes with it. If a name you did not give is wrong, press **No, someone else**, also when you don't know who. The name does not come back for it, nor for units that look like it.
- With **Hide what's next** on, the pictures, names and suggestions come only from what the video has shown so far.
- Once in a while two units are followed as one, for example when you swap them on the same hex. The lists catch most of that. A round without a list can still show the wrong name.

Below the question, **Your board in** the round you are watching lists every unit with its stars and items, as they were going into the fight.

**Where your units stood** in Match report counts the hexes each named unit started your fights on, in this game or all of them, lists the rounds in which you moved it, and says from which round it had each item and star level. It says what you did, not whether it was right. Use it next to [Positioning](#positioning), or ask in the review chat: the AI gets the names too.

**Your champions in the shop** shows every copy of your final board's champions that came up in your shops: a full dot is one you bought, a ring one you let go. The round buttons open the video at that shop. It counts the shops you had on screen, so copies from orbs, carousels or augments are not in it. Recordings under 1440p are too small to read the names in.

**What waited on your item bench** shows which items sat out two fights or more, as lines along the rounds from 2-1 on. Click one to watch the fight where it began. Two of the same item can't be told apart, so a line says that there always was one of them. **Units** in Film room lists the item bench of the round you are on. Waiting can be right, so ask yourself what each item was waiting for.

#### Compare your last games

Press **Your last games** at the top of Match report once two games have been read. It puts up to ten games under each other on one line of rounds, so that you can see what keeps happening and what happened only once. The four sentences on top choose what the chart shows. Click a round to watch it, or a game to open its report. On the keyboard, Tab goes to a game and the arrow keys go along its rounds.

- **Health:** what each fight cost you. Below it, each stage is compared with what the other players in the same lobbies lost on average, because later stages cost everyone more. A stage is only named when it went the same way in more than half of your games and in at least three, by five health or more each time.
- **Items:** how many components lay on your bench going into each fight, and which items sat out two fights or more.
- **Gold:** what you had left going into each fight, after spending. Only gold from level 8 on is counted as kept, as saving before that is for your rolls.
- **Level:** where you were ahead of or behind the middle player still in.

Press **Review with AI** there to talk about it, through Claude Code or Codex like the review of a single game. The AI gets the same four sentences and every fight behind them, and can look into any of the videos. Rounds in its answers are buttons that open that game in Film room. When you come back, the conversation is where you left it. It is saved apart from the conversations about single games, and stays when you delete a recording. **Start over** deletes it.

If one game makes up most of a count, the sentence says so. A few games can't show why something happens or what it cost you: that is a question to take to the video. In your next game, pick one of the four and try to change only that.

#### Hide what happens next

Press **Hide what’s next** below the video to rethink a game without knowing how it went. Smaller windows show only the crossed-out eye. Hexline remembers the choice.

- The game stops one second into a round, when the board and shop are visible, or right at the start if you had already spent gold by then. Everything later is left out: health, gold, events, frames, the lobby, your final board, your finish, the length of the game and the results in the recording list.
- Write what you would do, then press **Reveal**. That shows only this round. **Next round** goes on to the next question. The video also stops there by itself.
- What you wrote stays with its round, in Hexline's database, and is deleted with the game. Hexline shows it beside what happened and does not say whether it was right. If your saved notes can't be opened, there is no box to write in until they can, so an old note is never written over. One line under the video says so until they open, also with nothing hidden, because a review leaves them out. **Why?** says which file it is and what you can do. If a note can't be saved, that line says so, and Hexline tries again with the next one and when you leave the page. **Try again** does both at once.
- A game opens at 2-1. To start elsewhere, pick a round in the **Round** list and confirm, because skipping ahead shows the rounds before it. The list has every round a game could have, so it does not tell how long yours was.
- **Hide again** hides a round you already revealed, and everything after it.
- **Review with AI** and **Copy request** include what you wrote, marked as your reasoning, and ask the AI not to give away anything that is still hidden. The AI can read the whole game, so this relies on it following that request. Earlier talk about the game stays covered until you ask for it, and so does what you write while it is open. A message you were writing is put aside when you hide a round it could mention, and comes back once that round is revealed.

Open **Events** below the video and press **Review … with AI**. The chat runs through Claude Code or Codex on this computer, with the account you are signed in to there. It needs no API key, and it counts toward that plan's limits. If the app runs on an API key or another provider instead of a plan, a line in the message box says that answers may cost money. Pick the app under the message box. If you switch, the conversation carries on in the other one.

- Each message is sent with the moment the video is at, so “here” means what you are looking at.
- Times in the answers move the video. **Looked at** lists the frames the AI opened.
- When you have agreed on something for your next games, the AI offers it as a lesson. **Save lesson** keeps it, and every later review sees your lessons, in Film room or through any connected app.
- The conversation is saved with the game in Hexline's database on this computer and is deleted with the game. **Start over** deletes it sooner. Claude Code or Codex also keeps its own copy, as it does for every conversation.
- If another program is using the database when an answer is done, the answer stays on screen marked as not saved, and Hexline keeps trying. Leave Hexline open until the mark is gone.
- Chat is closed while the game is running.

For each answer Hexline starts the app's own command (`claude -p` or `codex exec`) with only the coach's read-only tools: no shell, files, web or connectors of yours. If the app reports any other tool, Hexline stops it. The Riot and Overwolf keys are left out of what it is given.

#### What Anthropic and OpenAI allow

Checked on 24 December 2026. Both change their rules, so read them again before you share Hexline with others. This is a reading of the rules, not legal advice.

- Anthropic lets a product [run Claude Code](https://code.claude.com/docs/en/legal-and-compliance) when the program is unmodified, every way of signing in still works, and each person uses and pays for their own account. The maker of the product has to accept Anthropic's [Commercial Terms](https://www.anthropic.com/legal/commercial-terms). Offering a Claude login inside another app is not allowed.
- OpenAI documents [`codex exec`](https://learn.chatgpt.com/docs/non-interactive-mode) for scripts, using the saved sign-in, and the [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk) for building Codex into your own application.

So these have to stay true:

- Hexline starts the program the player installed, as it was published. It never reads, stores or passes on a sign-in, and has no login screen for either company.
- It does not remove a player's own keys for these apps. It says when they may cost money.
- An answer only starts when the player asks for one. Nothing runs on a timer or in the background, and an account is never shared between people.
- The chat says that it is an AI, and what is sent to whom.
- Their names appear only to say which app is used: no logos, and not in the name of Hexline or a feature.

The player's own account rules still apply. Anthropic requires an age of at least 18, OpenAI at least 13, with a parent's permission under 18.

### Review a recorded game in another app

1. Record a game and wait until it opens in Film room.
2. Press **Connect an AI** in the header, connect the app you use, and start a new chat in it. For an app that is not listed, see below.
3. Press **Copy request** in Film room at the round you want to talk about and paste it, or ask “Go through my latest recorded TFT game with me.” Clients that show MCP prompts also list `review_my_game`.

`review_recording` gives the model gold, level and health by round, your augments, where your units stood with the names you gave them, the lobby around you, who you could fight each round, and moments worth a look: the largest health losses, stretches behind the lobby's middle level, rounds that cost health with 50 or more gold left, and the largest spends. These are facts, not verdicts. The model is told to look at the frames, ask what you were thinking, and say when it relies on its own TFT knowledge, which may be wrong for the patch. Correct it when it is.

### What Connect an AI changes

| App | What it does |
|---|---|
| Claude desktop app | Adds `hexline` to `mcpServers` in `claude_desktop_config.json`. The file as it was is kept beside it as `claude_desktop_config.json.before-hexline`. |
| Claude Code | Runs `claude mcp add --scope user hexline`. |
| Codex | Runs `codex mcp add hexline`. |

**Disconnect** removes that entry again. A different server that is also named `hexline` is never replaced or removed. The entry holds the full path of this folder, so connect again if you move it. Restart an app that was open.

### Connect a local stdio client

After `npm install`, point an MCP client at this command. Replace the project path if you move it. The paths below work from any current directory on this machine.

```json
{
  "mcpServers": {
    "hexline": {
      "command": "node",
      "args": [
        "C:/Users/Azaan/Desktop/tft/node_modules/tsx/dist/cli.mjs",
        "C:/Users/Azaan/Desktop/tft/coach/server.ts"
      ]
    }
  }
}
```

From the project root, `npm run --silent coach` also runs the server. It waits for MCP messages on standard input. Use the absolute Node command for clients that launch their own subprocess. No HTTP listener or Riot key is needed. The server speaks the stateless MCP version, 2026-07-28, and still answers clients that open with the older handshake. No tool relies on an earlier call. The server holds one export in memory. Restart it and reload the UI after `npm run kb -- export`. Recordings are read from disk each time, and showing frames needs ffmpeg on PATH or `FFMPEG_PATH`. Rebuild the desktop app to refresh its bundled copy.

| Tool | When to use it |
| --- | --- |
| `snapshot_overview` | Check the patch, export timestamp and games by crawl tier. Request the roster to resolve ambiguous names such as the two Akali IDs in 19.2. |
| `compare_roll_plans` | Compare hypothetical 19.2 budgets with the odds lab model. Try `{"level":7,"gold":48,"pairs":[3,3,4],"heldByPair":[6,1,0],"goal":1,"limits":[2,7,12]}` and compare against `heldByPair: [0,0,0]`. |
| `review_final_boards` | Pass the exact `generatedAt` and one or two `boardIds` from a copied duel. Rejects stale exports and mixed lobbies. |
| `study_core` | Pass one to five distinct names or IDs. Returns boards with all of them and the ten most frequent partners. |
| `list_recordings` | See which of your recorded games are ready to review. |
| `compare_games` | See what your last recorded games, up to ten, have in common, with every fight. Its trends cover one patch: the newest with six games, or the one given as `patch` (`"all"` for every patch). |
| `review_recording` | Start here for a recorded game. Leave out `recording` for the latest. |
| `view_recording` | See the screen at up to four `seconds` of a recorded game. |
| `study_unit` | Pass one name or ID. Returns level-specific baselines and common items and triples among three-item holders. Add your comp in `with` to count only boards that field those units too, and up to three `items` to see how boards holding them did, even if they are rare. |
| `study_item` | Pass an item to see which units hold it, with your comp in `with` if you like. Explorer shows the same under **Item holders**. |

Try the `practice_review` prompt with a copied reveal, or ask the client to “Check the snapshot, show me how common my pair is, then quiz me on the third unit before showing the answer.” The server provides evidence to the client. The model conducts the conversation.

Keep advice to practice and post-game review in line with [Riot’s TFT developer guidance](https://developer.riotgames.com/docs/tft). For transport details see the [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server).

## Frontend review

The desktop build and browser share the renderer. The review used the production web build, the local snapshot, keyboard input and widths of 1,366, 980, 390 and 320 pixels. The recording context test used a linked fixture. Real round extraction and a live recording session were outside these checks.

| Priority | Observation | Change or next step |
| --- | --- | --- |
| 1 | The old landing screen was a mock match. Playback moved a scrubber without playing a video. The comparison and match menu had no action. | Learn opens first. The mock match has since been removed: Film room and Match report show recorded games only. **Hide what’s next** in Film room lets the player write what they would do before revealing a round. |
| 2 | Explorer used the full selection size to describe how far apart two smaller rows had to be. Filtered groups can overlap. | It now explains the per-row margins, labels comparison uncertainty and handles one-board samples. Next, add a one-click path from a reveal to a matching Explorer filter, preserving the user’s previous search. |
| 3 | Rank the lobby presents eight full loadouts and up to 32 lines of evidence after a guess. | Board duel offers a quick entry point. Keep the longer trainer for practice, but prioritize the biggest miss and fold the other explanations under their boards. |
| 4 | Switching to review or capture discarded filters and half-ranked lobbies. The old page also enforced an 860 px minimum width. | Visited pages keep their state, tables mount on first use and Learn adapts to small screens. On narrow screens Film room puts events, standings and chat below the player. |
| 5 | The exported data has duplicate display names and two missing item icons on this patch. | The MCP server asks for exact IDs when needed. The UI falls back to initials. Add variant labels to the roster and flag missing art during export. |

For the next iteration, collect one example of a surprising reveal and one explanation that felt obvious. A useful follow-up test is whether the player can explain a different board using the same idea a day later. A streak on repeated questions alone cannot measure that.
