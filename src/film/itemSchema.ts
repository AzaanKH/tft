import { z } from 'zod';

/** One moment where an item was made, or could have been. Everything in it was read from the recording. */
const decision = z.object({
  /** `slam`: finished items worn for the first time. `hold`: components that made an item, left loose. `idle`: finished items nobody held. */
  kind: z.enum(['slam', 'hold', 'idle']),
  /** The rounds it covers, the same one twice for a slam. */
  index: z.int().nonnegative(), until: z.int().nonnegative(),
  /** The second of the video that shows it. */
  at: z.number().nonnegative(),
  /** What was made, or what lay there. */
  items: z.array(z.string()),
  /** Items the components at hand could have made instead. */
  could: z.array(z.string()),
  /** For a hold, what the components of each round could make then. Those of a later round were not there yet. */
  rounds: z.array(z.object({ index: z.int().nonnegative(), could: z.array(z.string()) })).optional(),
  /** Items made during or right after a hold that its components could have made in an earlier fight: the round they first could, and the one they were. */
  made: z.array(z.object({ item: z.string(), since: z.int().nonnegative(), index: z.int().nonnegative() })).optional(),
  /** Who held the new items, where a name is known. */
  holders: z.array(z.string()).optional(),
  /** Fights it was seen in, and the health lost in them. */
  fights: z.number(), lost: z.number(),
});
export const itemLedgerSchema = z.object({
  decisions: z.array(decision),
  /** Fights from 2-1 on whose items could be read, and how many of them began with an item left unmade. */
  fights: z.number(), waited: z.number(),
  /** Gold still there when the player was knocked out, and when it was read. */
  unspent: z.object({ index: z.int().nonnegative(), gold: z.number(), at: z.number() }).optional(),
});
export type ItemDecision = z.infer<typeof decision>;
export type ItemLedger = z.infer<typeof itemLedgerSchema>;
