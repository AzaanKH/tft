export interface RoundSignals {
  stage: string;
  healthAtStart: number;
  healthAtEnd: number;
  goldAtStart: number;
  level: number;
  oneStarUnits: number;
  completedItemsBenched: number;
  fightWon: boolean;
  survivorsAgainst: number;
}

export interface ReviewFinding {
  code: 'GREED_WINDOW' | 'BENCHED_POWER' | 'HEAVY_LOSS' | 'GOOD_ECON_LOSS' | 'CLEAN_STABILIZE';
  severity: 'positive' | 'review' | 'critical';
  confidence: number;
  evidence: string[];
  alternative?: string;
}

export function reviewRound(signals: RoundSignals): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const damage = Math.max(0, signals.healthAtStart - signals.healthAtEnd);
  const lateEnoughToSpend = Number(signals.stage.split('-')[0]) >= 4;

  if (
    lateEnoughToSpend &&
    signals.goldAtStart >= 40 &&
    signals.oneStarUnits >= 3 &&
    !signals.fightWon
  ) {
    findings.push({
      code: 'GREED_WINDOW',
      severity: damage >= 10 ? 'critical' : 'review',
      confidence: 0.9,
      evidence: [
        `${signals.goldAtStart} gold at combat start`,
        `${signals.oneStarUnits} one-star units on board`,
        `${damage} HP lost`,
      ],
      alternative: 'Roll to a board-strength stop condition, then reassess instead of choosing a fixed gold amount.',
    });
  }

  if (signals.completedItemsBenched >= 2 && !signals.fightWon) {
    findings.push({
      code: 'BENCHED_POWER',
      severity: damage >= 8 ? 'critical' : 'review',
      confidence: 0.82,
      evidence: [`${signals.completedItemsBenched} completed items unused`, `${damage} HP lost`],
      alternative: 'Use the least committal completed item on a temporary holder before combat.',
    });
  }

  if (damage >= 10 && !findings.some((finding) => finding.code === 'GREED_WINDOW')) {
    findings.push({
      code: 'HEAVY_LOSS',
      severity: 'review',
      confidence: 0.68,
      evidence: [`${damage} HP lost`, `${signals.survivorsAgainst} enemy units survived`],
    });
  }

  if (!signals.fightWon && damage <= 5 && signals.goldAtStart >= 30) {
    findings.push({
      code: 'GOOD_ECON_LOSS',
      severity: 'positive',
      confidence: 0.76,
      evidence: [`Only ${damage} HP lost`, `${signals.goldAtStart} gold preserved`],
    });
  }

  if (signals.fightWon && signals.healthAtStart <= 50 && signals.oneStarUnits <= 1) {
    findings.push({
      code: 'CLEAN_STABILIZE',
      severity: 'positive',
      confidence: 0.8,
      evidence: ['Fight won after a low-health transition', 'Board left with at most one one-star unit'],
    });
  }

  return findings;
}
