/**
 * What the capture service (npm run capture) sends the app. Shared with
 * capture/, so the service and the page cannot drift apart.
 */

export type Encoder = 'h264_nvenc' | 'h264_amf' | 'h264_qsv' | 'libx264';

export const ENCODER_LABEL: Record<Encoder, string> = {
  h264_nvenc: 'NVIDIA NVENC',
  h264_amf: 'AMD AMF',
  h264_qsv: 'Intel Quick Sync',
  libx264: 'CPU (x264)',
};

/** The player's part of the Riot match a recording captured. */
export interface LinkedMatch {
  matchId: string;
  queueId: number;
  ranked: boolean;
  /** When the game started and ended, in ms. */
  start: number;
  end: number;
  placement: number;
  level: number;
  lastRound: number;
  units: BoardUnit[];
  traits: { id: string; units: number; tier: number }[];
  /** The other players' last boards, best placement first. No names or ids. Missing in games linked before Hexline kept them. */
  lobby?: { placement: number; level: number; units: BoardUnit[] }[];
}

export interface BoardUnit { id: string; star: number; items: string[] }

/** One round as read from the video. Times are seconds into the video; a value that was never on screen is missing. */
export interface RoundReading {
  /** "3-2" */
  stage: string;
  start: number;
  end: number;
  /** First and last value seen while the round was on. Health goes to zero or below when you are knocked out. */
  goldStart?: number;
  goldEnd?: number;
  hpStart?: number;
  hpEnd?: number;
  levelStart?: number;
  levelEnd?: number;
  /** Your board going into the fight. Missing for carousels, in games read before version 6, and when something covered a unit. */
  board?: Board;
  /** What lay on your item bench going into the fight. Missing where `board` is, and in games read before version 7. */
  bench?: Benched;
  /** How many of your units had one star going into the fight, of those whose stars could be read. Not saved with the reading: it is counted from your units when the timeline is asked for. */
  oneStar?: { n: number; of: number };
}

/** The items you had not given to anyone. */
export interface Benched {
  /** Item ids, in the order they lay there. */
  items: string[];
  /** How many more things lay there: consumables, or items that something covered. Item removers are not counted. */
  other?: number;
}

/** The hexes your units stood on, 0 to 27: seven to a row, front row first, left to right as you see them. Which unit is on which is not known. */
export interface Board {
  hexes: number[];
  /** The second of the video it was read in. */
  at: number;
}

/** What was read in a second is on screen this much later: the reader gets the last frame that rounds to it. */
export const READ_LATE = 0.4;

/** What a unit goes into a fight with. */
export interface Held {
  /** Missing when it could not be read. */
  stars?: number;
  /** Item ids. */
  items: string[];
  /** Something covered one of the places for items, so there may be more. */
  unsure?: true;
}

/** A unit of yours, followed over the rounds it was on your board. Which champion it is comes from the names you gave: see `RosterUnit`. */
export interface ReadUnit {
  /** The second it was first seen. */
  from: number;
  /** Where it stood going into each fight: a place in `Timeline.rounds` and a hex. */
  rounds: [round: number, hex: number][];
  /** What it had in each of those rounds, in the same order. */
  held?: Held[];
  /** How different it looked from the round before, 0 to 1. From 0.75 on it can be somebody else. */
  apart?: number[];
  /** What it looked like going into each fight, 24×24 in red, green and blue. `x` and `y` are where its health bar was on a 2560×1440 screen. */
  pictures: { at: number; x: number; y: number; rgb: string; /** It looked the same a second earlier and later. */ steady?: true }[];
}

/** What the names of units start with that the game lists with a picture of no known champion, such as summoned ones. */
export const UNKNOWN = '#';
/** A unit in the game's own list of who fought. */
export type FoughtUnit = [name: string, stars?: number];

export interface ReadUnits {
  units: ReadUnit[];
  /** Every champion you were seen buying, in order. */
  bought: [second: number, name: string][];
  /** Who the game said fought for you, after each fight it was seen in. */
  fought?: { at: number; units: FoughtUnit[] }[];
  /** The units whose name follows from those lists alone, where they first stood and for how many rounds. Other games are named with their pictures. */
  settled?: [name: string, round: string, hex: number, rounds: number][];
  /** The timeline they were read with. Units from an earlier reading would point at other rounds. */
  of?: string;
}

/** A unit you said the name of. It is also what units in other games are compared with. */
export interface NamedUnit {
  name: string;
  /** You said that it is somebody else, without saying who. */
  not?: true;
  recording: string;
  /** Where it stood going into a fight: that finds it again when the recording has been read anew. */
  round: string;
  hex: number;
  pictures: string[];
}

/** One of your units in a recorded game. */
export interface RosterUnit {
  /** Missing when it cannot be told. */
  name?: string;
  /** You named it, it follows from the game's lists of who fought, or it looks like one you named. */
  by?: 'you' | 'list' | 'looks';
  /** Without a name: who it could be, likeliest first. */
  offered?: string[];
  /** It has to be one of those offered: the game's lists leave nobody else. */
  only?: true;
  /** The game lists it with a picture of no known champion. Most often it was summoned. */
  unlisted?: true;
  rounds: [round: string, hex: number][];
  /** What it had in each of those rounds, in the same order. */
  held?: Held[];
  /** The second it was first seen. */
  from: number;
}

/** From this second on, the value is this; null means it was off screen (carousel, a card over the shop bar). */
export type Change = [second: number, value: number | null];

/** What the reader got out of a recording. */
export interface Timeline {
  rounds: RoundReading[];
  gold: Change[];
  hp: Change[];
  /** Missing in games read before version 5. */
  level?: Change[];
  /** Every shop that was read, in order. Missing in games read before version 8 and in videos too small to read names in. */
  shops?: ShopOffer[];
  /** The other players, in no particular order but always the same one. Missing when they could not be told apart. */
  lobby?: LobbyPlayer[];
  /** Portraits cut from the video as one JPEG data URL: yours, then `lobby` in order, left to right in equal squares. */
  portraits?: string;
}

/** A shop you were offered. */
export interface ShopOffer {
  /** The second it was first seen, to a tenth. */
  at: number;
  /** The names on its five cards. Empty where one was bought before it could be read, and with a "?" for a letter Hexline does not know. */
  cards: string[];
  /** Which cards you bought, and when. */
  bought: [card: number, second: number][];
}

/** Whether two readings can be of one name: a sparkle can change a letter or close a space for a moment. No two champions are this close. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [a.replaceAll(' ', ''), b.replaceAll(' ', '')];
  return x === y || (x.length > 3 && x.length === y.length && [...x].filter((letter, i) => letter !== y[i]).length === 1);
}

/** Another player's scoreboard row, followed through the game. Players have no names here: the reader only sees portraits. */
export interface LobbyPlayer {
  /** One entry per entry in `Timeline.rounds`. */
  rounds: LobbyRound[];
  /** Shares a portrait with another player. The two are listed by health, so which is which can change between rounds. */
  twin?: true;
}

export interface LobbyRound {
  /** Health once the round's fights are over. Zero or below: knocked out. */
  hp?: number;
  /** The last level seen by the end of the round. */
  level?: number;
  /** The game marked this player as someone you could fight this round. Missing in rounds without marks, such as carousels. */
  mayFace?: true;
}

/** Goes up when the reader learns to read more, so that games read before are read again. */
export const READER_VERSION = 9;

export type RecordingStatus =
  | 'recording'
  /** ffmpeg stopped; the file is being remuxed and thumbnailed. */
  | 'saving'
  /** Waiting for Riot to publish the match, which happens when the whole lobby finishes. */
  | 'linking'
  | 'linked'
  /** Riot has no TFT match that overlaps the recording: League, a lobby, or a test clip. */
  | 'unmatched'
  | 'failed';

export interface RecordingMeta {
  id: string;
  /** Video file name inside the recordings folder: .mkv while recording, .mp4 after. */
  file: string;
  thumbnail?: string;
  startedAt: number;
  endedAt?: number;
  encoder: Encoder;
  monitor: number;
  /** Started because a game started (and stops when it ends), or by hand. */
  trigger: 'auto' | 'manual';
  status: RecordingStatus;
  bytes?: number;
  match?: LinkedMatch;
  linkAttempts?: number;
  /** Where linking stands, or why it failed or is unmatched, in words for the user. */
  note?: string;
  /** Whether the video has been read into a timeline. Missing: not tried yet. */
  read?: { status: 'done'; version?: number; /** Why your units are missing although the rest was read. */ noUnits?: string } | { status: 'failed'; note: string };
  /** Your augments. Missing until the video was looked at for them. */
  augments?: ReadAugments;
  /** A problem with the recording itself, e.g. it stopped early. Kept after linking. */
  warning?: string;
  /** The patch it was played on, by when it started: Riot does not say. */
  patch?: string;
  /** Only pictures are left of the video. Everything read from it stays. */
  videoGone?: true;
  /** Nor were pictures kept: only what was read, said and written. */
  noPictures?: true;
  /** Never make room by deleting this video. */
  keepVideo?: true;
  /** When the player finished the five-minute review of it, in ms. */
  reviewed?: number;
  /** The player wants only pictures of it. The video goes once they are saved. */
  wish?: 'pictures';
}

/** When a patch went live, in ms. */
export interface PatchStart { patch: string; start: number }

/** What the videos take, and what is left on their drive. */
/** What stays of a game once its video goes: pictures of every round, only what was read and written, or nothing. */
export const KEEP = ['pictures', 'stats', 'nothing'] as const;
export type Keep = (typeof KEEP)[number];

export interface Storage {
  videos: number;
  bytes: number;
  free?: number;
  /** How many more games fit, going by the size of the ones there are. */
  fits?: number;
}

/** Something the player said the coach got wrong. */
export interface Correction {
  id: string;
  /** What is true, in the player's words. */
  text: string;
  /** What the coach had said. */
  claim?: string;
  recording: string;
  /** The round it was about. */
  stage?: string;
  /** Whether it holds for every game or only for that one. */
  always: boolean;
  /** One of Hexline's own patterns ("broke"). It is not shown again. */
  pattern?: string;
}

/** What the player told about a game that the video reading cannot know. */
export interface GameFacts {
  /** The names of the augments, in the order of `AUGMENT_ROUNDS`. Empty where the player named none. */
  augments?: string[];
  plan?: string;
}
export const AUGMENT_ROUNDS = ['2-1', '3-2', '4-2'];

/** An augment of yours, as its picture shows it. */
export interface SeenAugment {
  /** The choice it came from, or the round it was first seen in. */
  round: string;
  /** Several if they share a picture. None if the picture was covered or is not known. */
  names: string[];
}
export interface ReadAugments { /** The patch whose pictures it was compared with. */ art: string; seen: SeenAugment[] }

const START = /^(.*?)\+*$/;
/** "Champ Delivery, + or ++" for three that share a picture. */
export function augmentName(names: string[]): string {
  const base = START.exec(names[0] ?? '')?.[1] ?? '';
  const ends = names.slice(1).map((n) => (n.startsWith(base) ? n.slice(base.length).trim() : n));
  return ends.length ? `${[names[0], ...ends.slice(0, -1)].join(', ')} or ${ends.at(-1)}` : names[0] ?? '';
}

/** Your augments with their rounds: what the player wrote goes before what was read. */
export function augmentsOf(facts: GameFacts | undefined, read: ReadAugments | undefined): { round: string; name: string }[] {
  const seen = read?.seen ?? [];
  const chosen = AUGMENT_ROUNDS.map((round) => seen.find((s) => s.round === round));
  const own = AUGMENT_ROUNDS.flatMap((round, i) => { const name = facts?.augments?.[i] || augmentName(chosen[i]?.names ?? []); return name ? [{ round, name }] : []; });
  const more = seen.filter((s) => !chosen.includes(s) && s.names.length).map((s) => ({ round: s.round, name: augmentName(s.names) }));
  return [...own, ...more].sort((a, b) => a.round.localeCompare(b.round));
}

/** The one thing to work on. */
export interface Focus {
  rule: string;
  /** The recording that was the latest when it was chosen: games after it count. */
  since: string;
  /** The pattern Hexline can look for by itself, and the stage it is about. Missing: only the player can tell. */
  pattern?: string;
  stage?: string;
  /** What the player said about games, by recording: whether they kept to it. */
  said?: Record<string, boolean>;
}

/** What the coach saw in a lost fight. */
export interface FightReview {
  enemy: { name: string; stars: number | null; items: string[] }[];
  /** How many of their units were still standing. */
  survivors: number | null;
  reason: FightReason;
  why: string;
  /** What the player could have done before the fight. Null if there was nothing better. */
  change: string | null;
  sure: 'clear' | 'likely' | 'unsure';
  /** The second of the video that shows it best. */
  second: number;
}
export const FIGHT_REASONS = ['stars', 'items', 'units', 'frontline', 'damage', 'position', 'traits', 'close'] as const;
export type FightReason = typeof FIGHT_REASONS[number];
export interface FightReviews { reviews: Record<string, FightReview>; /** The round being looked at now. */ looking?: string; problem?: string }

export type Phase = 'starting' | 'watching' | 'paused' | 'recording' | 'saving';

export interface TestResult {
  at: number;
  ok: boolean;
  encoder?: Encoder;
  /** Average brightness of a captured frame; near 0 means the capture is black. */
  brightness?: number;
  message: string;
}

export interface CaptureState {
  phase: Phase;
  /** A game is being played. TFT being open is not enough. */
  gameRunning: boolean;
  /** Recording was stopped by hand during this game: the rest of it is not recorded. */
  skipping?: boolean;
  current?: RecordingMeta;
  /** The recording being read now, and how far along it is (0 to 1). */
  reading?: { id: string; progress: number };
  settings: { riotId?: string; autoRecord: boolean; monitor: number; encoder?: Encoder; linked: boolean; /** Older games than this many make room. Missing: every video stays. */ keepVideos?: number; /** What happens to those. Missing: pictures. */ older?: Keep; patches: PatchStart[] };
  storage?: Storage;
  /** The game whose video is being turned into pictures, and how far along it is (0 to 1). */
  keeping?: { id: string; progress: number };
  checks: { ffmpeg?: string; encoder?: Encoder; riotKey: boolean; riotKeyProblem?: string };
  test?: TestResult;
}

export interface CaptureSnapshot {
  state: CaptureState;
  recordings: RecordingMeta[];
}

export type AiAppId = 'claude-desktop' | 'claude-code' | 'codex';

/** An AI app that can review games through the coach (coach/). */
export interface AiApp {
  id: AiAppId;
  name: string;
  installed: boolean;
  connected: boolean;
  /** Why its settings could not be read. */
  problem?: string;
}

export interface AiApps {
  apps: AiApp[];
  /** What to add to the settings of an app that is not listed, as JSON. */
  config: string;
}

/** The AI apps Hexline can hold a review chat through: those with a command that answers and exits. */
export type ChatAppId = Exclude<AiAppId, 'claude-desktop'>;

export const CHAT_APP_NAME: Record<ChatAppId, string> = { 'claude-code': 'Claude Code', codex: 'Codex' };

export interface ChatApp {
  id: ChatAppId;
  /** What to do before it can answer. Missing: it is ready. */
  problem?: string;
  /** It does not seem to run on a plan, so answers can cost money. */
  billed?: true;
}

export interface ChatMessage {
  from: 'player' | ChatAppId;
  text: string;
  /** Where the video was when the player wrote this, in seconds. */
  second?: number;
  /** The player had hidden the game from this second on, and the answer was asked to keep it that way. */
  hiddenFrom?: number;
  /** Earlier talk that could give away what was hidden was open when the player wrote this, so this can give it away too. */
  uncovered?: true;
  /** Moments of the video the AI opened for this answer, in seconds. */
  looked?: number[];
  /** The answer was cut short. */
  stopped?: true;
}

/** Stands where a recording's id would for the conversation about all your games, and for lessons from it. */
export const ALL_GAMES = 'games';

/** The review conversation about one recording, or about all of them. */
export interface Chat {
  messages: ChatMessage[];
  /** The answer being written now. */
  answering?: { app: ChatAppId; text: string; doing: string; looked: number[] };
  /** Why the last message has no full answer, or why that is not saved. */
  problem?: string;
  /** The last answer could not be written to disk yet. Hexline keeps trying. */
  unsaved?: true;
}

/** What the player wrote about rounds before revealing how they went, by round ("4-3"). */
export type RoundNotes = Record<string, string>;
/** What the player would change before a fight. */
export const FIGHT_CHANGES = ['roll', 'less', 'level', 'items', 'units', 'place', 'none'] as const;
export type FightChange = (typeof FIGHT_CHANGES)[number];
/** What the player said about the fights of a five-minute review, by round. */
export type QuickAnswers = Record<string, { changes: FightChange[]; text?: string }>;
export const areAnswers = (x: unknown): x is QuickAnswers => typeof x === 'object' && x !== null && !Array.isArray(x)
  && Object.entries(x).every(([round, a]) => isRound(round) && Array.isArray(a?.changes) && a.changes.every((c: unknown) => FIGHT_CHANGES.includes(c as FightChange)) && (a.text === undefined || typeof a.text === 'string'));

/** Stages and rounds as the game counts them, from 1. */
export const isRound = (name: string) => /^[1-9]-[1-9]$/.test(name);
export const areNotes = (x: unknown): x is RoundNotes =>
  typeof x === 'object' && x !== null && !Array.isArray(x) && Object.entries(x).every(([round, text]) => isRound(round) && typeof text === 'string');

/** Small pictures of a video as data URLs, each from the middle of its `every` seconds. */
export interface Filmstrip { every: number; frames: string[] }

/** Something the player chose to take into their next games. */
export interface Lesson {
  id: string;
  text: string;
  /** The recording it came from, which may have been deleted since. */
  recording: string;
}
