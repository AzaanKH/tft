import type { FoughtUnit } from '../capture/api';
import { z } from 'zod';
import { itemLedgerSchema, type ItemLedger } from './items';

const line = z.string().trim().min(1).max(750);
const field = z.string().trim().max(150).optional();
const cost = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional();
const app = z.enum(['claude-code', 'codex']);
const index = z.int().nonnegative();

const moment = z.number().nonnegative();
const picks = z.array(z.string().trim().min(1).max(65)).max(12);
export const callSchema = z.object({
  question: line,
  unidentifiedDrops: z.int().min(0).max(9).optional(), drops: picks.optional(), frontline: picks.optional(), backline: picks.optional(), builds: picks.optional(),
  xp: z.object({ have: z.int().min(0).max(200), need: z.int().min(1).max(200) }).nullable().optional(),
  options: z.array(z.object({
    label: line,
    xpSpend: z.int().min(0).max(999).optional(), targetLevel: z.int().min(2).max(10).optional(),
    kind: z.enum(['level', 'save', 'roll', 'items', 'position', 'other']),
    reasons: z.array(line).min(1).max(4),
  })).min(2).max(4),
});
const source = z.enum(['Augment', 'Orb', 'Other']);
const answer = z.object({
  choice: index.optional(), play: field, reason: line, loot: field, lootSource: source.optional(), plannedLevel: z.int().min(2).max(10).optional(), frontline: field, backline: field,
  frontCost: cost, backCost: cost,
  stop: z.enum(['either', 'both']).optional(), floor: z.int().min(0).max(999).optional(), items: field,
}).refine(a => a.choice !== undefined || a.play);
const merits = { gain: line, risk: line, when: line };
/** Every play at the pause side by side, made before anyone knows which one the player picks. */
export const comparison = z.object({
  judgment: line, tradeoff: line, best: index,
  plays: z.array(z.object({ choice: index, ...merits })).min(2).max(4),
  other: z.object({ play: line, ...merits }).nullable().optional(),
});
/** Reviews from before the comparison have only the two sentences. */
export const assessment = comparison.partial({ best: true, plays: true });
export const lens = z.object({ observed: line, alternative: line, focus: line, second: moment, followUps: z.array(line).max(3).optional(),
  items: z.object({ built: line, alternative: line, tradeoff: line }).nullable().optional(),
  /** What the recording shows, the option it was, and what was wrong with it. */
  played: line.optional(), matched: index.nullable().optional(), wrong: line.nullable().optional(),
});
export const footage = lens.required({ played: true, matched: true, wrong: true });
export const response = z.object({ reply: line, followUps: z.array(line).max(3).optional() });
export const overview = z.object({
  story: line, pivot: index, strength: line, lesson: z.string().trim().min(1).max(300),
  links: z.array(z.object({ index, impact: line, alternative: line })).min(1).max(5),
  /** What to change, the costliest first. */
  improve: z.array(z.object({ index, wrong: line, instead: line, next: z.string().trim().min(1).max(300) })).max(3).optional(),
  /** Open questions about the game's decisions. */
  think: z.array(z.object({ index, question: line })).max(2).optional(),
});
export const fullOverview = overview.required({ improve: true, think: true });

/** The coach's word on each item decision, by its place in the ledger. */
export const itemVerdicts = z.object({
  summary: line,
  verdicts: z.array(z.object({
    decision: index, verdict: z.enum(['good', 'bad', 'unclear']), why: line,
    /** What to make instead, for whom, and the round to make it in. */
    instead: z.object({ item: z.string().trim().min(1).max(65), holder: z.string().trim().min(1).max(65).nullable(), stage: z.string().trim().max(5) }).nullable(),
  })).max(24),
  next: z.string().trim().min(1).max(300),
});
export type ItemVerdict = z.infer<typeof itemVerdicts>['verdicts'][number];

const step = z.object({
  reward: z.object({ source: source.optional(), detail: line }).optional(),
  index, second: moment, refreshed: z.boolean().optional(), call: callSchema.optional(), answer: answer.optional(),
  assessment: assessment.optional(), lens: lens.optional(),
  discussion: z.array(z.object({ question: line, reply: line.optional(), followUps: z.array(line).max(3).optional() })),
  /** Made in advance. It would give the round away, so it stays in the capture service until the player gets there. */
  ahead: z.object({ call: callSchema.optional(), assessment: assessment.optional(), lens: lens.optional() }).optional(),
});
export const savedGuide = z.object({
  version: z.string(), app, preload: z.boolean().optional(), /** On the way to the trace, without the questions that are left. */ skip: z.boolean().optional(), steps: z.array(step).max(5), trace: overview.optional(), traceAhead: overview.optional(),
  /** The verdicts with the ledger they were made from. */
  items: itemVerdicts.extend({ ledger: itemLedgerSchema }).optional(), stale: z.boolean().optional(),
});
export const guideAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), app, preload: z.boolean().optional(), skip: z.boolean().optional() }),
  z.object({ type: z.literal('answer'), index, answer }),
  z.object({ type: z.literal('redo'), index }),
  z.object({ type: z.literal('recoach'), index }),
  z.object({ type: z.literal('ask'), index, question: line }),
  z.object({ type: z.literal('continue') }),
  z.object({ type: z.literal('trace') }),
  z.object({ type: z.literal('rebuild') }),
  z.object({ type: z.literal('items') }),
  z.object({ type: z.literal('stop') }),
  z.object({ type: z.literal('discard') }),
]);
export type Step = z.infer<typeof step>;
/** Both halves of the coaching are there. */
export const reviewed = (s: Step) => Boolean(s.lens && s.assessment);
/** Its outcome may be shown: the player answered, or skipped the question. */
export const opened = (s: Step) => Boolean(s.answer) || reviewed(s);
export type Answer = z.infer<typeof answer>;
export type Guide = z.infer<typeof savedGuide>;
export type GuideAction = z.infer<typeof guideAction>;
export interface ReplayEvidence {
  newWithoutPurchase: string[];
  nextBuy?: { stage: string; name: string; at: number };
}
export interface GuideState {
  /** What was read about the items, once the game may be shown, and whether the coach is judging it. */
  items?: ItemLedger; judging?: boolean;
  preparing?: number; replay?: Record<number, ReplayEvidence>; lineups?: Record<number, FoughtUnit[]>; guide?: Guide; doing?: string; problem?: string; unsaved?: boolean; archived?: Guide }
