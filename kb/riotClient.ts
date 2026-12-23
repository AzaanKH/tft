/**
 * Riot API access with the development-key rate limits. Kept apart from the
 * knowledge base (riot.ts) so the capture service and the desktop app can use
 * it without loading SQLite.
 */
export interface RateWindow {
  limit: number;
  perMs: number;
}

/** Development and personal keys: 20 requests per second and 100 per two minutes. */
export const DEV_KEY_LIMITS: RateWindow[] = [
  { limit: 20, perMs: 1_000 },
  { limit: 100, perMs: 120_000 },
];

export class RateLimiter {
  private readonly sent: number[] = [];

  constructor(
    private readonly windows: RateWindow[] = DEV_KEY_LIMITS,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Milliseconds until another request fits inside every window. */
  delay(): number {
    const now = this.now();
    let wait = 0;
    for (const { limit, perMs } of this.windows) {
      const inWindow = this.sent.filter((at) => at > now - perMs);
      if (inWindow.length >= limit) {
        wait = Math.max(wait, inWindow[inWindow.length - limit] + perMs - now);
      }
    }
    return wait;
  }

  async acquire() {
    for (let wait = this.delay(); wait > 0; wait = this.delay()) await this.sleep(wait);
    const now = this.now();
    const longest = Math.max(...this.windows.map((window) => window.perMs));
    while (this.sent.length && this.sent[0] <= now - longest) this.sent.shift();
    this.sent.push(now);
  }
}

export class RiotApiError extends Error {
  constructor(readonly status: number, url: string) {
    super(
      status === 401 || status === 403
        ? `Riot API rejected the key (HTTP ${status}). Development keys expire every 24 hours.`
        : `Riot API HTTP ${status} for ${url}`,
    );
  }
}

export interface RiotClientOptions {
  apiKey: string;
  /** Routing value for match endpoints: americas | europe | asia | sea. */
  region: string;
  /** Platform for league endpoints, e.g. na1. */
  platform: string;
  limiter?: RateLimiter;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class RiotClient {
  private readonly limiter: RateLimiter;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: RiotClientOptions) {
    this.limiter = options.limiter ?? new RateLimiter();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async get<T>(host: string, pathAndQuery: string): Promise<T> {
    const url = `https://${host}.api.riotgames.com${pathAndQuery}`;
    for (let attempt = 0; ; attempt += 1) {
      await this.limiter.acquire();
      const response = await this.fetchImpl(url, { headers: { 'X-Riot-Token': this.options.apiKey } });
      if (response.ok) return (await response.json()) as T;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= 4) throw new RiotApiError(response.status, url);
      const retryAfter = Number(response.headers.get('retry-after'));
      await this.sleep((retryAfter > 0 ? retryAfter : 2 ** attempt) * 1000);
    }
  }

  /**
   * PUUIDs in a ranked tier. Apex tiers (challenger, grandmaster, master) are one league each;
   * lower tiers are paged by division, and this takes the first page of each division.
   */
  async leaguePuuids(tier: string): Promise<string[]> {
    if (APEX_TIERS.includes(tier)) {
      const league = await this.get<{ entries: { puuid: string }[] }>(
        this.options.platform, `/tft/league/v1/${tier}?queue=RANKED_TFT`,
      );
      return league.entries.map((entry) => entry.puuid).filter(Boolean);
    }
    const puuids: string[] = [];
    for (const division of ['I', 'II', 'III', 'IV']) {
      const entries = await this.get<{ puuid: string }[]>(
        this.options.platform, `/tft/league/v1/entries/${tier.toUpperCase()}/${division}?queue=RANKED_TFT&page=1`,
      );
      puuids.push(...entries.map((entry) => entry.puuid).filter(Boolean));
    }
    return puuids;
  }

  /** Resolves a Riot ID (gameName#tagLine) to its account; account-v1 uses the regional host. */
  account(gameName: string, tagLine: string): Promise<{ puuid: string; gameName: string; tagLine: string }> {
    return this.get(
      this.options.region,
      `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    );
  }

  matchIds(puuid: string, count: number, startTimeSec?: number): Promise<string[]> {
    const start = startTimeSec ? `&startTime=${startTimeSec}` : '';
    return this.get(this.options.region, `/tft/match/v1/matches/by-puuid/${puuid}/ids?count=${count}${start}`);
  }

  match(id: string): Promise<RiotMatch> {
    return this.get(this.options.region, `/tft/match/v1/matches/${id}`);
  }
}

/**
 * A client from RIOT_API_KEY, RIOT_REGION and RIOT_PLATFORM (loaded from .env by the caller).
 * The key stays in this process: it must never reach a browser bundle.
 */
export function clientFromEnv(env: NodeJS.ProcessEnv = process.env): RiotClient {
  const apiKey = env.RIOT_API_KEY;
  if (!apiKey) throw new Error('RIOT_API_KEY is empty. Put your key in .env first.');
  const region = env.RIOT_REGION || 'americas';
  const platform = env.RIOT_PLATFORM || 'na1';
  // Both become part of a hostname, so a Riot ID pasted here fails as a bare "fetch failed".
  for (const [name, value] of [['RIOT_REGION', region], ['RIOT_PLATFORM', platform]]) {
    if (!/^[a-z0-9]+$/i.test(value)) {
      throw new Error(`${name}="${value}" is not a Riot routing value. Use e.g. RIOT_REGION=americas, RIOT_PLATFORM=na1.`);
    }
  }
  return new RiotClient({ apiKey, region, platform });
}

export interface RiotMatch {
  metadata: { match_id: string };
  info: {
    game_version: string;
    game_datetime: number;
    /** Epoch ms when the game started, and its length in seconds. */
    gameCreation?: number;
    game_length?: number;
    queue_id: number;
    tft_set_number: number;
    participants: {
      puuid: string;
      placement: number;
      level: number;
      last_round: number;
      gold_left: number;
      units: { character_id: string; tier: number; itemNames?: string[] }[];
      traits: { name: string; num_units: number; tier_current: number }[];
    }[];
  };
}

export const RANKED_QUEUE = 1100;
export const APEX_TIERS = ['challenger', 'grandmaster', 'master'];
