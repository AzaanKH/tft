# Hexline

Hexline is a TFT practice and post-game review app. Learn opens on a roll simulator with three other exercises built from ranked games. Explorer and Rank the lobby use the same ranked games. Capture records games with ffmpeg and links each recording to its Riot match. Film room plays your recorded games with stage, gold, level and health read from the video. Match report sums up one recorded game: your finish and final board, everyone's health round by round, the rounds that cost the most and the lessons you saved.

See [Practice and post-game coaching](docs/learning.md) for the exercise rules, local MCP server setup and frontend review.

It started as an Overwolf Electron design; that main process is archived in `docs/overwolf-archive/`. The app now runs on plain Electron and records the screen itself, so it needs no Overwolf account.

## Run it

```bash
npm install
npm run dev
```

Production and tests:

```bash
npm run build
npm test
node scripts/check.mjs   # types only, app and node side by side; quicker than npx tsc (also: npm run check)
```

Desktop app (a tray app that records your games; needs ffmpeg on PATH and `RIOT_API_KEY` in `.env` for match linking):

```bash
npm run app
```

Hexline opens its window and stays in the system tray when the window is closed. The tray menu has Start/Stop recording,
Record games automatically, Start with Windows (launches straight to the tray), Open recordings folder and Quit. The tray
icon is a violet hexagon while watching, red while recording, peach while saving and grey when off or not set up.
Videos go to `recordings/` in this folder.

Everything else Hexline saves about you is in one SQLite database on your computer, `recordings/hexline.sqlite`: your games and what was read from them, unit names,
chats, notes, guided reviews, lessons, corrections, your focus and the capture settings. Hexline has no server and no account. What you send to an AI app goes to that app's provider.
Pictures, thumbnails and previews stay files, and your Learn ratings and last planned comp are in the app's browser storage.

- The first `npm run app` after this change moves the older JSON files into the database and keeps the originals in `recordings/before-database/`. Until then the old files are read as before. Restart Claude Code or Codex sessions that were open before the move.
- A copy is made once a day as `recordings/hexline.backup.sqlite`. To go back to it, quit Hexline and put it in place of `hexline.sqlite`.
- Deleting a game also removes it from that copy and from `before-database/`.
- The code is in `capture/db.ts` (the database), `capture/importFiles.ts` (the move) and `capture/store.ts` (everything that reads or writes it).

Patch knowledge base (SQLite at `data/kb.sqlite`):

```bash
npm run kb -- patch 19.2 19 2026-12-16T12:00Z  # register when a TFT patch went live (Riot match data no longer names the patch)
npm run kb -- static 19.2       # Set 19+ unit, trait and item names/costs from Riot Data Dragon
npm run kb -- ingest            # Set 18 and earlier from CommunityDragon (League version numbers)
npm run kb -- ingest 16.21      # a specific earlier patch
npm run kb -- diff              # field-level changes between the newest two patches
npm run kb -- notes 16.22 <url> # text of the official patch notes
npm run kb -- me "Name#TAG"     # check RIOT_API_KEY: your PUUID and last 5 matches
npm run kb -- crawl --max 500   # ranked matches (needs RIOT_API_KEY); --tiers diamond,emerald,platinum for lower ranks
npm run kb -- export            # write public/data/<patch>.json for Learn, Explorer, Rank the lobby and MCP
npm run kb -- strength          # retrain "Who wins?" only; export already does this
npm run kb -- augments          # refresh the augment list only; export already does this
npm run kb -- stats units       # also: stats traits, stats items <character_id>
npm run kb -- status
```

Learn, Explorer and Rank the lobby read the snapshot from `kb -- export`. Re-run it after crawling.
Without a snapshot you can still practice Roll budget. Use **Copy for coach** after any reveal for a chat prompt, or connect the optional read-only server with `npm run --silent coach`.
Each match is labeled with the ranked tier it was crawled from. A development or personal Riot key allows
100 requests per 2 minutes, roughly 2,500 matches an hour at most.

## Recording games (no Overwolf)

Use the desktop app (`npm run app`). To work on the UI in a browser instead, run the same recorder headless next to the
dev server:

```sh
npm run capture   # in a second terminal, next to npm run dev; then open the Capture tab
```

The capture service records while a game is on. TFT's client (`TFTClient-Win64-Shipping.exe`) is one program for the lobby
and the games, so Hexline also follows the log it writes (`%LOCALAPPDATA%\TFT\Saved\Logs\TFT.log`): a game's map is loaded
from a server, the lobby's is not. If the log says nothing for a minute, TFT being open counts as a game. It only reads the log, and keeps
nothing from it. If you stop a recording by hand, the rest of that game is not recorded. It records the
screen with ffmpeg's Desktop Duplication grabber and the first hardware encoder that works (NVENC, AMF, Quick Sync,
else x264), and saves `recordings/<time>.mp4` with a `.json` sidecar. After the game it polls Riot's match API for
the TFT match that overlaps the recording (Riot publishes it once the whole lobby finishes) and stores its id,
placement, level and final board. Recordings are about 2.9 GB per 35-minute game at 1440p.

The **Capture** tab shows how much room is left and lets you choose what happens to older videos: keep every one (the default), or only
those of your newest 30, 20 or 10 games. A star keeps a video for good, and **Free up space** does it for one game. Either way you choose what stays:

- **Keep pictures:** the video goes, and the coach can still look at your rounds.
- **Keep only the stats:** the video and all pictures go. Health, gold, shops, units, results, chats, notes and reviews stay, but the coach can't review more of its rounds.
- **Delete the whole game:** it also leaves your report, trends and results by comp. Lessons and corrections stay.

To keep pictures,
Hexline saves about 700 pictures of the game (about 250 MB, in `recordings/<time>.stills/`: one every 3 seconds of planning, every shop it read, and the fights) and checks that they are all there. The report, guided review and AI
chat then work from those pictures and everything that was read. Such a game can't be played back or read again. This stops when a game starts.

Each game is saved with its patch, by the day it was played, as Riot's match API does not name the TFT patch. Add a new patch in the Capture tab when it goes live.
Everything else a new patch changes is listed in [docs/new-patch.md](docs/new-patch.md).

Once a recording is linked, Hexline reads it into Film room's timeline: round starts, gold, level and your health, plus the
health and level of the other seven players, the hexes your units stood on going into each fight, the units themselves and what you bought, one look per second. This runs by itself between games (about 1–2 minutes for a 28-minute 1440p game) and stops when
a game starts. Games read by an older version of the reader are read again once. **Read video** in the Capture tab does the same by hand, also for unlinked recordings. The result is
saved in the database, with small pictures of your units.

The reader (`capture/reader/`) compares HUD digits with templates taken from a real Set 19 recording at 2560×1440. It
needs a 16:9 screen. 1080p was checked with a downscaled copy of that recording; at 900p some values go missing. A value
that is off screen, such as gold during carousel, is left blank rather than guessed. If a TFT patch moves or restyles the
HUD, update `hud.ts` and `templates.ts`.

Your units are found by the green health bars over their heads (`board.ts`). A round
has no board when the count does not add up: with fewer units than your level, or fewer extra ones than the rounds around it,
something like the name over your Little Legend covers one of them.

A bar does not say which champion is under it, but after each fight the game lists who fought, with a portrait and stars. `panel.ts` reads
that list by comparing it with the champion pictures from the export, and only while your own name is above it. The list does not say where
anyone stood. `units.ts` follows each unit from round to round by its hex and a 24×24 picture, also when the
fight is in another arena, and `shop.ts` reads the names on the shop cards ten times a second, as you can roll several times in one, to see what you were offered and what you bought. `fought.ts` puts the two
together: a unit that stood on your board from 2-5 to 4-2 has to be in every list of that time with the same stars, and everyone else has to fit in too.
Where the lists don't add up, it says nothing. If a few champions are left, `names.ts` picks the one it looks like, from this game and your last eight, if that is clear.
Film room asks you about the rest, and your answers always count first.

On four games this named 595 of 658 places without an answer. None of the names was different from the 35 answers that could be compared, and none looked wrong in
the pictures of the other three games. A game where the list never shows still depends on your answers. If the units of a game can't be read or saved, the rest of the reading is kept and **Units** says why. A capital P has never been in a
shop so far, so it reads Pyke as `?yke`. New sets need no change here, unless the font does.

To try a change to the reader on recorded games, run `npm run read -- recordings/<time>.mp4`. It writes the result to `data/reads`, not `recordings/`.
The first read keeps its decoded frames in `data/frames` (about 1 GB for a game; delete them whenever you like), and later reads start from those instead of decoding the video again.

`items.ts` reads the icons under each health bar by comparing them with the item pictures `npm run kb -- export` fetched, and the stars from the
emblem beside it. Run the export after a patch with new items, then restart Hexline. A place that is partly covered is marked as unsure instead of guessed.
On the last boards of four games it matched Riot's list for all 37 units, stars and items included.

`itemBench.ts` reads the ten places of your item bench the same way, going into each fight. When the cursor or a Discord face covers part of an
icon, it compares the part that is left. There are no pictures of consumables, so those are only counted, as is an item it can't make out.

Opponents are told apart by their portraits, not their names, because the scoreboard re-sorts by health. Their digits are half
the size of yours, so they are only read from recordings at least 1440 pixels high; smaller ones leave the lobby out.

The header opens the six sections and, in the desktop app, is also the window's title bar. The app is violet. Film room, and a round you pick in Match report, warm it towards ember by the health you had lost by then. The colours are in `src/styles.css` and all follow one value, `--heat`.

In **Film room**, the health landscape along the bottom is the seek bar: drag it, or focus it and use the arrow keys, Page Up and Page Down for the next and previous round, and Space to play. **Frames** adds small pictures above it. Opening a game requests
a preview for every 90 seconds of it from ffmpeg through `GET /api/recordings/<id>/filmstrip`. The timeline works while they load
and if they are unavailable. Preview generation stops when a game starts or a recording starts. Hexline keeps the previews
in `recordings/<time>.filmstrip.json` and removes them with the recording.

For an interactive review, open a finished recording in **Film room** or **Match report** and press **Guided review**. If a game is missing, check **Read video** in **Capture**. Choose a signed-in Claude Code or Codex account. Starting a review sends the selected game's readings, selected frames (including any visible names), and your answers to that provider. A typical review uses 12–18 requests plus follow-ups. Account limits and charges may apply.

- **Call** compares the opening shop with a later pause, allowing up to five seconds for loot and board transitions before detected spending. Zoom the bench, confirm a guess or add an orb unit. Untouched guesses remain unconfirmed. Pick a play, explain your reason and optionally set an item plan, upgrade targets and a gold floor. The question and the comparison of its plays each use a fresh session restricted to evidence available at the pause. A ranked export can supply build counts for identified item holders. Its patch can differ from the recording.
- **Lens** lays out every play with what it gains, what it costs and when it is right. The coach's pick is open first, beside your call and what you did in the game, with what went wrong there. The coach makes the comparison without seeing the outcome or your answer, so with advance preparation enabled it is ready before you lock in. Your own play or reasoning is only sent when you ask about it. Jump to purchases, compare lineups, adjust a hypothetical gold floor or ask a suggested follow-up. Stop returns an unanswered question to the editor. Advance preparation covers the open decision, the one after it, the Trace and the item verdicts. It can use provider requests even if you leave early. What it made stays in the capture service until you get there. Failed preparation retries when you continue. **Try this decision again** replaces one call and its discussion after the new question arrives. The other calls stay saved. Generate Trace again after your new answer.
- **Trace** opens with up to three changes for your next game: what went wrong, what to do instead, and a rule you can save to your lessons. Then come open questions to think over, and each decision as you played it, as you would play it now and as the coach would. It connects decisions with recorded purchases, equipment and the final board when available. When the fight bank is known, changing it preserves the recorded gold change through round end. The next level uses the visible XP bar. Further levels assume the same difference from the 19.2 XP table and carry spare XP forward. Confirm one pair per side and a floor to estimate roll odds after planned XP purchases under standard 19.2 shops. These scenarios cannot predict fights or placement. Edit the practice rule and save it to your lessons.
- **Slam or greed?** in Trace goes through every finished item you made and every one you could have made but didn't, in the order of the game, with the video beside it. It shows the fights you started with an unbuilt item, the health lost in them, items you made rounds after you first could, and gold left when you were knocked out. All of that is read from the recording without AI. With advance preparation on, the coach then judges each one. In older reviews, or with it off, press **Judge them with AI** (1 request). The coach can only suggest items your components could make.

Progress is stored per game in the database. Open the recording again to resume. If a new video reading changes the timeline, you can inspect the earlier answers before starting again. The old review is archived when the new one starts. **Start over** clears the current review. Saved lessons are separate. Guided requests disable local session history in the chosen AI app. The provider's own data retention settings still apply.

For an open conversation about a round, open **Events** under the video and press **Review … with AI**. It uses your own Claude Code or Codex on this computer, with the sign-in you have there ([how it works](docs/learning.md#review-a-game-in-film-room), and [what Anthropic and OpenAI allow](docs/learning.md#what-anthropic-and-openai-allow)). Hexline is not made or endorsed by either company. To do it from another app, press **Connect an AI** in the header.

It needs ffmpeg on PATH (or `FFMPEG_PATH`), and `RIOT_API_KEY` in `.env` plus your Riot ID (entered in the Capture
tab) for linking. In the app, the page reaches it through the app's own `hexline://` protocol and IPC, with no network port. `npm run capture` instead listens on 127.0.0.1:5174 only, and the Vite dev server proxies `/api` to it. Only one of the two can use a recordings folder at a time: the second one says so and closes. It records the
screen and reads Riot's public API after the game: it never reads game memory, injects, or advises during play.

## What is implemented

- Learn opens with [Roll budget scenarios](docs/learning.md#rolling-practice) for seven lines: Ahri, Kayle and Vayne at level 8, and Qiyana, Jax, Ashe and Draven rerolls. Compare your practice board with a ranked finish and replay decisions against different opponents. [Scout the lobby](docs/learning.md#practice-scouting) lets you give each rival board and bench copies, simulate sales and compare reroll timing. The first two deals are scripted until you edit rival counts. Later deals use sampled shops. The 19.2 odds lab remains available separately.
- [Positioning](docs/learning.md#positioning) lets you fix ten boards that start in trouble, or place a full board and check it against rules with reasons.
- [Openers](docs/learning.md#openers) takes your first units and components and shows which lines they lead to.
- [Who wins?](docs/learning.md#who-wins) compares two late boards you can edit, using a model trained on your ranked games. It shows how often it was right when that sure. Load a game you recorded to see what would have helped, or try what an augment's items would do.
- [Team planner](docs/learning.md#team-planner) takes a ready comp or one you build on a hex board and shows who holds what, which substitutes finished just as well, what an empty slot costs next to a different item, and which augments fit. It stays open during a game, as it only knows the comp.
- [Emblems](docs/learning.md#emblems) shows which comps make use of the emblems you have, who wears them and the trait level they reach. With three random ones, as from The Trait Tree, it finds the comps with the most room for them. It stays open during a game.
- [Line guides](docs/learning.md#line-guides) explain how to play six strong 19.2 lines, with their items, level timing, unlocks and how they finished in your ranked games. Four of them open straight into practice.
- [Item bench](docs/learning.md#slam-or-greed) lets you slam or wait, replay the same component drop and check who supplies Shred, Sunder and anti-heal across five comps. [Board duel and Find the third](docs/learning.md#what-counts-as-evidence) include close finishes, example lineups and changes in teammate popularity. Quiz scores last for one session. Ratings and notes are stored locally.
- Explorer: pick a champion to see which items finished better, the same or worse at the same level and star, and fill
  its three slots one at a time. Or filter final boards by units (star level, held items), traits and items, with 95% intervals,
  sample-size guidance, item spreads per unit among fully built copies, full builds, and an A/B comparison
  that flags level differences
- Rank the lobby: order eight real final boards, then see each board's features next to how every board
  with that feature finished
- Capture: automatic game recording with hardware encoding, Riot match linking, a test capture that checks
  the frame is not black, and a recordings list with playback and **Read video**

### Game review and archived event prototype

- Film room plays recorded games above the whole lobby's health. **Events** lists the rounds that cost health, or all of them,
  **Lobby** the standings and your final board, and **Gold** the gold and health of every round.
- **Hide what’s next** stops a recorded game at each round, asks what you would do and shows how the round went once you press Reveal
- **Units** in Film room asks who your units are and puts their portraits on the map of your board
- Match report for the same game: your finish and final board from Riot, how boards with the same main champions finish in the ranked
  data, a health chart of the whole lobby, where each of your units stood and when you moved it, the costliest rounds, the fights that cost nothing and your saved lessons. Every round opens
  in Film room. It gives no score or verdict; judging a play is left to you and the AI review
- **Your last games** in Match report compares up to ten games on one line of rounds: health lost next to the rest of the lobby, components
  left on the bench, gold kept from level 8 on, and level. It names a stage only if it went the same way in most of at least three games (`src/report/habits.ts`). **Review with AI** talks about them in a conversation of its own;
  the AI gets the same comparison from the coach tool `compare_games`
- **What keeps happening** in Match report looks at every read game. It tells apart what went with worse finishes and what did not, and says
  what to do instead, with the rounds behind it. It takes three games, and six to compare finishes. Patches are kept apart: the page stays on the
  older patch until the new one has six games, and you can switch to either one or to all of them. What went with the most places over
  all games comes first. For a stage that costs you more than the others, it also counts how your fights went with mostly one-star units. The rules are in `src/report/trends.ts`, and `compare_games` gives the AI the same list.
- **One focus:** make one of those patterns your focus. It stays at the top of Match report, and each later game is checked against it once it has been read. Your own answer counts over the reading.
- **Results by comp** in Match report groups your games by the units that held the items, next to how ranked boards with the same carries finished
- **Five-minute review** in Match report, or **Review the next game** in Capture, goes through the games you have not reviewed yet, newest first. It plays up to three fights you lost:
  one from up to stage 3, one from stage 4 and one later, as a later loss always costs more and would hide the early ones. The knock-out is left out unless there is nothing else. You say what you would change, write down one lesson,
  and choose what to keep of the game. The video stays unless you pick something else. It uses no AI. Pictures of several games are saved one after another in the background. The picks are in `src/report/quick.ts`.
- **Why you lost these fights** in Match report shows the costliest fights with your gold, components and level going in. **Find out why** has your AI app look at five frames:
  who you faced, what decided it, and what you could have changed before it (1 request, up to 3 once you have corrected the coach)
- **That's wrong** under anything the coach says takes it away and asks what is true instead, for any game or only this one. Every later question carries your corrections, and each
  answer that judges you is checked against them by a second request and made again if the mistake is back. That makes a repeat unlikely, not impossible. **What the coach should know** shows
  the augments read from the video, takes your plan, and lists your corrections to remove them.
- **Your augments** are read from the pictures above your board once a game is over, in games recorded before this too. Some share a picture, such as an augment and its +, so type the right one over it. Hexline never shows how well an augment does: Riot leaves augments out of match history.
- Typed GEP payload normalization and round segmentation
- Policy gates that discard live opponent data and all augment data
- Deterministic heuristics for common review patterns such as greedy Stage 4 losses, unused completed items, expensive losses, and clean stabilization
- Mock match data so the complete interaction can be reviewed without TFT running

## Original Overwolf architecture (archived)

```text
TFT process
   │
   ├── Overwolf GEP ──> event normalizer ──> round snapshots (JSON)
   │                       │
   │                       └── live policy gate
   │
   └── Overwolf recorder ──> one match VOD + timestamp index
                                      │
                                      ▼
                            post-game analysis worker
                         ┌────────────┼────────────┐
                         │            │            │
                    heuristics   visual reads   match API
                         └────────────┼────────────┘
                                      ▼
                          findings + counterfactuals
                                      │
                         desktop film room / report
```

### Capture strategy

Use one standard recording for the whole match instead of producing a physical clip for every turn. Start recording on `match_start`, timestamp `round_start`, `battle_start`, `battle_end`, and `round_end`, then stop on `match_end`. The review player seeks into the single file using the JSON index. This avoids repeated encoding, lowers disk churn, and still makes every round addressable.

Persist planning and combat evidence separately:

- Planning: gold, health, level/XP, shop changes, board, bench, and item bench for the local player.
- Combat: local damage breakdown, round outcome, board at combat lock, and the VOD interval.
- Post-game: placement/final board from Riot match history and any permitted all-player comparison data that is delivered after the match.

The collector is in [`src/overwolf/sessionRecorder.ts`](src/overwolf/sessionRecorder.ts). The Electron main process should own it, save its export as a session sidecar, and expose only read-only session data to the renderer through a context-isolated preload bridge.

### Analysis strategy

Do not ask one model to "review this game" from a raw 35-minute video. Use a staged pipeline:

1. **Extract facts.** Derive health change, gold at combat start, item bench age, upgrades, unit/trait changes, positioning deltas, roll count, shop opportunities, and fight survivors.
2. **Generate candidate moments.** Flag high-information rounds: large losses, board-strength drops, long-held components, high-gold losses, expensive roll-downs, carry deaths, and position reversals.
3. **Read the film.** Sample planning and combat keyframes only for candidate rounds. Vision should answer bounded questions such as who was targeted first or whether a carry lost time walking.
4. **Build counterfactuals.** Offer two or three legal alternatives and name their tradeoffs. Prefer robust principles over claims that a line "would have won."
5. **Write the review.** Separate outcome quality from decision quality, cite concrete evidence, attach confidence, and summarize repeated patterns across the game.

The deterministic seed rules are in [`src/analysis/heuristics.ts`](src/analysis/heuristics.ts). They are intentionally explainable; a model should enrich these findings, not invent the underlying facts.

Useful review dimensions:

- Economy and interest discipline
- Level/roll timing and stop conditions
- Board strength relative to health
- Item slam timing and item-holder quality
- Transition coherence and bench cost
- Positioning changes and target access
- Shop opportunities actually seen by the user
- Fight execution versus pre-fight decision quality

Each note should contain: verdict, observation, evidence, a plausible alternative, the tradeoff, and a reusable principle. "Questionable" should mean uncertain or debatable—not automatically wrong.

## Overwolf Electron integration (archived)

Not used since 2026-12-18; kept for reference if Overwolf's live game events are wanted later.


Follow the official Overwolf Electron sample app structure and add these packages to its `package.json`:

```json
{
  "overwolf": {
    "packages": ["gep", "utility", "overlay", "recorder"]
  }
}
```

Runtime responsibilities:

- Register TFT game IDs `21570` (live) and optionally `215701` (PBE).
- On GEP `game-detected`, call the event's `enable()` function and request only `REQUIRED_FEATURES` from the collector.
- Forward `new-info-update` and `new-game-event` payloads into `TftSessionRecorder`.
- Register the overlay package for the TFT game ID and create a transparent, click-through status window.
- Start the recorder on `match_start`, store its completed file path, and write the JSON sidecar atomically.
- On `match_end`, hide/destroy the in-game window and open the desktop review window.
- Report GEP feature health and recording failures in the UI instead of silently producing incomplete reviews.

The current renderer can be moved into the official sample's renderer process. Keep any in-game overlay as a separate, minimal route/window; it should never render the post-game coaching components while `match_state.in_progress` is true.

## Riot and Overwolf guardrails

Riot's TFT policy encourages tools that help players improve over time and calls post-game analysis a good space. It also prohibits dynamic real-time recommendations based on the current game state, live opponent scouting/tracking, and prescriptions that dictate decisions. Overwolf's current TFT page additionally says augment data must not be displayed by third-party apps.

Consequently, Hexline follows these rules (Riot's checked on 24 December 2026):

- Capture/status only during play; coaching unlocks after `match_end`.
- Never read, store or show augments from a live game. Your own are read from the recording once the game is over, and never counted into results by augment. Practice pages may use Riot's public augment list. Overwolf's rule above would apply to those pages if Hexline were ever shipped as an Overwolf app.
- Discard opponent board, opponent identity, all-player item bench, and all-player board snapshots while the match is live.
- Never show "roll now," "buy this," positioning alerts, or opponent predictions in the overlay.
- Close what could be given a live board while a game is played: Learn except the line guides, the team planner and Emblems, the AI chat, and every tool of the coach server. Explorer and Emblems stay open, as they only look up ranked games from before. The planner takes a comp and nothing else. The player picks what to look up in Emblems. Never fill it in from a live game, and never give either the shop, gold, components, health or augment offers of a live game.
- Show Riot's legal notice at the bottom of the pages (`src/Legal.tsx`), in Riot's words.
- Read pixels and Riot's API only. Since October 2026 Riot blocks unknown apps from reading the game's memory.
- Keep the description of the product on Riot's developer portal up to date. Riot wants every product that serves players registered there, and new features added.
- Keep Riot production keys server-side and use RSO for player-specific production match history.

Official references:

- [Riot TFT developer policy](https://developer.riotgames.com/docs/tft)
- [Riot general policies](https://developer.riotgames.com/policies/general)
- [Riot on third-party apps](https://support.riotgames.com/en-us/riot/events/third-party-applications)
- [Overwolf TFT events](https://dev.overwolf.com/ow-native/live-game-data-gep/supported-games/teamfight-tactics/)
- [Overwolf Electron first app](https://dev.overwolf.com/ow-electron/getting-started/onboarding-resources/first-app/)
- [Overwolf Electron recorder](https://dev.overwolf.com/ow-electron/reference/Overwolf-electron-APIs/recorder/Overview/)

## Recommended implementation order

1. Obtain Overwolf Electron developer/dev-mode access and move this renderer into the official sample shell.
2. Wire GEP into `TftSessionRecorder` and save real match sidecars locally.
3. Add full-match recording and verify timestamp drift across five real games.
4. Replace mock data with a local session repository and real video playback.
5. Add the deterministic analysis pass and a developer-facing evidence inspector.
6. Add a backend for RSO/match history and bounded multimodal analysis.
7. Submit a working product flow to Riot and Overwolf before broad distribution.

## Verification

Run `npm test` for the exercise rules, feedback, MCP protocol, Explorer, recorder and analysis tests.
Run `npm run build` and `npm run build:electron` to check the web and desktop bundles.

