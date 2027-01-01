// Apart from the schemas in guide.ts, which the page does not need: they would bring zod along.
import type { Step } from './guide';

/** Both halves of the coaching are there. */
export const reviewed = (s: Step) => Boolean(s.lens && s.assessment);
/** Its outcome may be shown: the player answered, or skipped the question. */
export const opened = (s: Step) => Boolean(s.answer) || reviewed(s);
