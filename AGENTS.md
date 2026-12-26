# Working on Hexline

Use the quick form of each check. The README explains the rest of the project.

- **Types:** `node scripts/check.mjs` checks the app and node projects together in about a second. Do not use `npx tsc`, which is about five times slower.
- **Tests:** `npx vitest run <path>` while working, e.g. `npx vitest run src/learn`. Run everything once before you finish: `npx vitest run --maxWorkers=4`. `data/` is already excluded.
- **Video reader:** try changes with `npm run read -- recordings/<time>.mp4`. The first read of a game takes a minute or two, later ones about half that. Results go to `data/reads`. Never write to `recordings/`.
- **Load:** run at most two heavy jobs (tests, builds, video reads) at a time. This PC has crashed programs under full load. Do not start any while TFT is running.
- **Waiting:** run long jobs in the background and wait for the notice that they finished, instead of checking in a `sleep` loop.
