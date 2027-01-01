import type { PatchStart } from './api';

/** The patches Hexline knows by itself. The player adds later ones in Capture. */
export const KNOWN: PatchStart[] = [
  { patch: '19.1', start: 1796212800000 },
  { patch: '19.2', start: 1797422400000 },
];
/** Patches come about every two weeks, and never this long after the last one without a break. */
const USUAL_MS = 20 * 24 * 60 * 60_000;

/** Every patch once, oldest first. What the player entered wins. */
export const calendar = (own: PatchStart[] = []): PatchStart[] =>
  [...new Map([...KNOWN, ...own].map((p) => [p.patch, p])).values()].sort((a, b) => a.start - b.start);

export const patchAt = (patches: PatchStart[], at: number): string | undefined => patches.findLast((p) => p.start <= at)?.patch;

/** A new patch is probably out that nobody has entered. */
export const mayBeOld = (patches: PatchStart[], now: number) => now - (patches.at(-1)?.start ?? now) > USUAL_MS;

export const isPatch = (name: string) => /^\d{1,2}\.\d{1,2}[a-z]?$/.test(name);
