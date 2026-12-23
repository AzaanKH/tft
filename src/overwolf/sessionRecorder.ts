/**
 * Renderer-agnostic TFT event collector.
 *
 * The Electron main process should forward Overwolf GEP `new-info-update` and
 * `new-game-event` payloads into this class. It deliberately refuses data that
 * could become live opponent scouting, and it never subscribes to augments.
 */

export const TFT_GAME_ID = 21570;
export const TFT_PBE_GAME_ID = 215701;

export const REQUIRED_FEATURES = [
  'game_info',
  'me',
  'match_info',
  'roster',
  'store',
  'board',
  'bench',
  'carousel',
  'match_stats',
] as const;

const LIVE_RESTRICTED_KEYS = new Set([
  'opponent_board_pieces',
  'board_players',
  'item_bench',
  'round_outcome',
  'opponent',
  'board_spectate',
]);

const NEVER_STORE_FEATURES = new Set(['augments', 'live_client_data']);

export interface GepGameEvent {
  name: string;
  data?: unknown;
}

export interface GepInfoUpdate {
  feature?: string;
  category?: string;
  key?: string;
  data?: unknown;
  value?: unknown;
  info?: Record<string, Record<string, unknown>>;
}

export interface CapturedDatum {
  at: number;
  feature: string;
  key: string;
  value: unknown;
}

export interface CapturedRound {
  stage: string;
  kind: string;
  startedAt: number;
  battleStartedAt?: number;
  battleEndedAt?: number;
  endedAt?: number;
  planning: CapturedDatum[];
  combat: CapturedDatum[];
}

export interface CapturedSession {
  schemaVersion: 1;
  matchId?: string;
  startedAt: number;
  endedAt?: number;
  postGameUnlocked: boolean;
  rounds: CapturedRound[];
  tail: CapturedDatum[];
}

function maybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

export function flattenInfoUpdate(update: GepInfoUpdate, at = Date.now()): CapturedDatum[] {
  if (!update.feature || NEVER_STORE_FEATURES.has(update.feature.trim())) return [];

  if (update.category && update.key) {
    return [{
      at,
      feature: update.feature.trim(),
      key: update.key.trim(),
      value: maybeJson(update.data ?? update.value),
    }];
  }

  const featureData = update.info?.[update.feature];
  if (!featureData) return [];
  return Object.entries(featureData).map(([key, value]) => ({
    at,
    feature: update.feature!.trim(),
    key: key.trim(),
    value: maybeJson(value),
  }));
}

export class TftSessionRecorder {
  private activeRound?: CapturedRound;
  private inBattle = false;

  readonly session: CapturedSession;

  constructor(startedAt = Date.now()) {
    this.session = {
      schemaVersion: 1,
      startedAt,
      postGameUnlocked: false,
      rounds: [],
      tail: [],
    };
  }

  ingestInfo(update: GepInfoUpdate, at = Date.now()) {
    for (const datum of flattenInfoUpdate(update, at)) {
      if (!this.session.postGameUnlocked && LIVE_RESTRICTED_KEYS.has(datum.key)) continue;

      if (datum.feature === 'match_info' && datum.key === 'pseudo_match_id') {
        this.session.matchId = String(datum.value);
      }

      if (datum.feature === 'match_info' && datum.key === 'round_type') {
        const roundType = datum.value as { stage?: string; name?: string };
        if (roundType?.stage) this.openRound(roundType.stage, roundType.name ?? 'unknown', at);
      }

      const target = this.activeRound
        ? (this.inBattle ? this.activeRound.combat : this.activeRound.planning)
        : this.session.tail;
      target.push(datum);
    }
  }

  ingestEvents(payload: { events?: GepGameEvent[]; event?: GepGameEvent } | GepGameEvent, at = Date.now()) {
    const events = 'name' in payload
      ? [payload]
      : [...(payload.events ?? []), ...(payload.event ? [payload.event] : [])];

    for (const event of events) {
      switch (event.name) {
        case 'match_start':
          this.session.startedAt = at;
          break;
        case 'round_start':
          if (!this.activeRound) this.openRound('unknown', String(event.data ?? 'unknown'), at);
          break;
        case 'battle_start':
          this.inBattle = true;
          if (this.activeRound) this.activeRound.battleStartedAt = at;
          break;
        case 'battle_end':
          this.inBattle = false;
          if (this.activeRound) this.activeRound.battleEndedAt = at;
          break;
        case 'round_end':
          this.closeRound(at);
          break;
        case 'match_end':
          this.closeRound(at);
          this.session.endedAt = at;
          this.session.postGameUnlocked = true;
          break;
      }
    }
  }

  export(): CapturedSession {
    return structuredClone(this.session);
  }

  private openRound(stage: string, kind: string, at: number) {
    if (this.activeRound?.stage === stage) return;
    this.closeRound(at);
    this.activeRound = { stage, kind, startedAt: at, planning: [], combat: [] };
    this.session.rounds.push(this.activeRound);
  }

  private closeRound(at: number) {
    if (!this.activeRound) return;
    this.activeRound.endedAt ??= at;
    this.activeRound = undefined;
    this.inBattle = false;
  }
}
