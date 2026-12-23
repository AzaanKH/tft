# Hexline research and discovery architecture

Design review dated 2026-10-21. Claude Opus 5.5 reviewed the current repository and the proposed expansion through a delegated, read-only task. This document combines its principal findings with checks against the source and current official documentation. The research system described below is proposed.

## What exists

The React renderer reads `mockMatch` in `src/App.tsx:26`. `TftSessionRecorder` collects supplied events in memory and exports a clone in `src/overwolf/sessionRecorder.ts:179`. There is no video recording runtime, persistent session repository, stats service, or LLM research integration.

`reviewRound` in `src/analysis/heuristics.ts:21` accepts hand-supplied signals. A captured-session-to-signals step still needs to be built. Its fixed confidence values describe heuristic output, not calibrated probabilities of a mistake.

## Opus's principal findings

1. **The capture gate loses useful local evidence.** `LIVE_RESTRICTED_KEYS` includes `item_bench` and `round_outcome`, and `ingestInfo` drops those entire payloads during play. Overwolf documents both as containing multiple players. Project only the local player's portion before persistence and discard everyone else's portion. Resolve identity from the local-player roster entry, including the tag line. If identity is ambiguous, keep an explicit missing observation. Do not retain the mixed payload as a debug log.
2. **Capture needs a complete path before discovery depends on it.** Implement capture, persistence, time synchronization, signal extraction, and a review that can be inspected against real games. A small research page can proceed alongside this using official patch notes and an authorized data source, without depending on population-scale ingestion.
3. **Final-board performance is not the value of choosing a comp or item.** Winning players can afford expensive final boards. Rare successful boards omit attempts that pivoted or failed before completion. Compare similar contexts and retain uncertainty. Reachability and failed attempts require additional observations or prospective playtests.
4. **Augment support needs its own source-specific decision.** Keep the current GEP augment exclusion. Riot's published TFT policy discusses static augment statistics, while Overwolf's GEP page explicitly prohibits augment-data support. Availability, permitted collection, and permitted display are separate questions. An independent licensed stats source is not automatically approved for display inside an Overwolf-distributed product.
5. **Video deletion needs an executable completeness check.** Preserve clock mapping, patch/build, event coverage, keyframes and their hashes, extraction version, and linked findings. Check that the retained review works with the VOD unavailable. Start the proposed seven-day retention timer only after required checks pass. Preserve failed or pinned captures.

These observations refer to the current ingest implementation, not a tested production capture system. The proposed local-player projection still needs fixture and real-game verification. The [Overwolf TFT event reference](https://dev.overwolf.com/ow-native/live-game-data-gep/supported-games/teamfight-tactics/) documents the relevant payloads and augment restriction.

## How research should work

A user asks, for example, "Find promising underplayed item-holder combinations after this patch."

1. A patch catalog resolves set, patch, hotfix, queue, and stable unit/item IDs. Regular, artifact/forge, radiant, and support variants remain distinct.
2. A source adapter loads permitted match outcomes or licensed aggregates, official mechanics and patch notes, and any authorized personal evidence. It records source, retrieval time, coverage, and allowed uses. A public stats page is not proof of reusable API access or redistribution rights.
3. A deterministic stats module computes comparisons and returns evidence records. Include the population, observation window, denominator, sample count, placement distribution, top-four and win rates where permitted, uncertainty, and missing fields. Rank, region, acquisition timing, and offered choices are usable only when actually observed.
4. An LLM queries those records, explains interactions, proposes alternatives, and produces a structured research brief. Calculations belong to tools. Numerical claims reference an evidence record or an explicit derivation. Retrieved web content is data, never executable instructions.
5. The renderer displays the results and lets the user inspect the cohort and source behind each claim.

Store observed facts, calculated estimates, hypotheses, and coaching assessments separately. Findings link to evidence IDs and extraction/model versions. A model upgrade can reconsider retained evidence without pretending the deleted video is recoverable.

## What the visuals should show

- A unit-by-item heatmap with separate regular, artifact/forge, and radiant comparisons. Each cell opens sample size, uncertainty, holder context, and source.
- A comp popularity-versus-performance chart. Define popularity explicitly, such as participants using a core divided by eligible participants. Show uncertainty and low-sample cases.
- A comp plan with core units, flexible slots, item holders, possible transitions, and conditions for trying or abandoning the line. Mark guidance inferred from mechanics separately from measured results.
- A personal board and economy timeline linked to retained screenshots and evidence-backed review findings.

No cell should show an invented value when a field or cohort is unavailable. A final-board item occurrence rate does not measure how often the item was offered or chosen.

## Discovering comps without selecting noise

Mine small unit cores and item-holder interactions before complete eight-unit boards. Use patch changes and mechanics to propose genuinely new combinations, including combinations with no match sample. Label those as theorycrafts.

For observed candidates, compare against a defined baseline in the same patch and population. Reduce small-sample extremes toward the baseline. Account for repeated players and shared lobbies when estimating uncertainty. A few elite specialists should not look like broad replication.

Freeze the candidate definition and success measure before checking later matches. Keep discovery and evaluation windows separate, deduplicate matches, and account for how many candidates were searched. A hotfix between windows starts a new evaluation.

Use evidence states that say exactly what was tested:

- **Proposed:** plausible mechanics or a new idea, without sufficient outcome evidence.
- **Observed:** an association in discovery data.
- **Reproduced:** the association persists in independent, later data.
- **Playtested:** prospective attempts include failures, pivots, acquisition timing, and execution notes.
- **Stale:** the supporting patch, mechanics, or population no longer matches.

Reproduction of a final-board association still does not prove that forcing the line improves placement. Personal playtests are useful for execution and reachability, but a few games cannot establish a population advantage. A comp that nobody has played has no empirical performance estimate yet.

## Ownership and deployment

| Component | Owns |
| --- | --- |
| Electron main process | Local capture, player projection, recorder lifecycle, clock mapping |
| Local evidence store, SQLite and files | Sessions, observations, screenshots, manifests, retention and pins |
| Analysis worker | State reconstruction, signal extraction, bounded vision questions |
| Small backend with background jobs | Server-side credentials, authorized ingestion, patch catalog and repeatable stats queries |
| LLM research service | Tool use, cited explanations, hypothesis proposals and research briefs |
| Renderer | Research views, evidence inspection, review and playtest tracking |

Start with one modular backend and an asynchronous worker. A mostly local design is sufficient for personal capture and review, but cannot supply broad statistics from a small personal history. A network of autonomous research agents adds coordination before there is trustworthy data to coordinate. Opus recommended one bounded tool-calling research loop.

A durable result contract needs `evidenceId`, source and retrieval time, set/patch/hotfix, cohort definition, window, counts and denominators, estimate and uncertainty method, capability/missing-data flags, and analysis version. A hypothesis also needs a frozen definition, mechanism, baseline, evaluation plan, and evidence state.

## Practical build sequence

1. Preserve the local player portion of mixed payloads and connect captured observations to review signals.
2. Persist real sessions and record one VOD per game. Measure event/video alignment over real captures.
3. Complete the retained evidence package and verification-driven deletion workflow. Riot match linking can enrich it; whether it is required for deletion depends on what the review promises to preserve.
4. Add a research page with patch notes and one verified authorized stats feed. Confirm current API fields and permissions before promising augment statistics.
5. Add item-holder comparisons, cohort inspection, and evidence-linked LLM briefs.
6. Add underplayed-core discovery and independent evaluation once the data volume supports it.

## Qualifications to the delegated review

- The review described `"latest"` dependency ranges as making builds irreproducible. The repository also has `package-lock.json`; `npm ci` can reproduce its locked dependency graph. Broad manifest ranges are still worth tightening during implementation.
- Missing HP loss does not reliably prove a fight was won. Prefer an observed local outcome and mark unobservable results as unknown.
- No universal minimum match count proves a rare comp. Required sample size depends on the effect, variance, dependence, comparison, and number of hypotheses.
- Source policy uncertainty is not a reason to disable all research. Keep restricted data unavailable while building the permitted parts.

The [Riot TFT developer policy](https://developer.riotgames.com/docs/tft) supports improvement over time and distinguishes static pre-game information from state-dependent live recommendations. It also contains specific restrictions on Legend and Legend-based augment win rates. The [Riot API reference](https://developer.riotgames.com/apis#tft-match-v1) needs a current schema or authorized response check before relying on augment fields. These sources were checked on 2026-10-21. No current item ranking or newly discovered comp was established by this architecture review.
