/**
 * The rules of the game, with no drawing, no clock and no browser. The same seed and the same
 * presses at the same moments give the same game, so every rule here is tested without a screen.
 *
 * One working week, Monday to Friday. Work comes down one track towards the owner's desk; the
 * piece at the front is the only one that can be answered, by the bot of its kind. Work that
 * reaches the desk piles up on the owner, and a full pile ends the game.
 */

/** 0 = research (Lupa), 1 = code (Byte), 2 = text and design (Tinta). */
export type Kind = 0 | 1 | 2;
export type Action = Kind | 'maestro';
/** A single job, a spreadsheet (a few jobs glued together) and the deadline that closes each day. */
export type PieceType = 'task' | 'sheet' | 'deadline';
export type Phase = 'ready' | 'intro' | 'play' | 'dayEnd' | 'over' | 'won';

export interface DayRule {
  /** Seconds a piece takes from the inbox to the desk. */
  travel: number;
  /** Jobs per second the inbox sends, on average. */
  rate: number;
  /** Jobs of the day, before the deadline. */
  cells: number;
  /** Chance that the next piece is a spreadsheet. */
  sheet: number;
  /** Largest spreadsheet of the day, in jobs. */
  sheetMax: number;
  /** Jobs inside the deadline. */
  boss: number;
  /** Seconds the deadline takes to reach the desk. */
  bossTravel: number;
}

/**
 * Monday to Friday. Tuned with the simulated players of tests/unit/game-balance.test.mjs for
 * someone who is not a gamer: about 0.7 s to decide and one call in eight wrong wins the week
 * roughly half the time. Friday sends under two jobs a second; the score, not survival, is what
 * separates the fast players.
 */
export const DAYS: readonly DayRule[] = [
  { travel: 7.5, rate: 0.85, cells: 21, sheet: 0, sheetMax: 3, boss: 5, bossTravel: 9 },
  { travel: 6.4, rate: 1.1, cells: 28, sheet: 0.14, sheetMax: 3, boss: 6, bossTravel: 9 },
  { travel: 5.5, rate: 1.35, cells: 34, sheet: 0.18, sheetMax: 4, boss: 7, bossTravel: 9 },
  { travel: 4.8, rate: 1.6, cells: 40, sheet: 0.22, sheetMax: 4, boss: 8, bossTravel: 9 },
  { travel: 4.2, rate: 1.85, cells: 46, sheet: 0.25, sheetMax: 4, boss: 9, bossTravel: 9 },
];

export const RULES = {
  /** The pile that buries the owner. */
  pileMax: 6,
  /** Seconds of the banner that opens a day. */
  intro: 1.8,
  /** Seconds of the banner that closes a day. */
  dayEnd: 2.4,
  /**
   * Seconds the bots stay confused after a wrong call: mashing every button does not pay. Not to
   * be lowered: at 0.35 someone hitting eight buttons a second reaches Thursday one time in three.
   */
  lock: 0.45,
  /**
   * Seconds after a pause in which the work already moves but calls do not count yet. A pause
   * hides the work, and coming back costs this much: pausing before every call is slower than playing.
   */
  resume: 0.6,
  /** Right calls that fill Maestro. */
  chargeHits: 18,
  /** Jobs Maestro hands out in one go. */
  delegateCells: 6,
  /** What the bots tidy from the pile overnight. */
  relief: 1,
  /** Every this many right calls in a row, one piece leaves the pile. */
  comboRelief: 20,
  /** Right calls in a row for each step of the multiplier. */
  comboStep: 8,
  multMax: 5,
  /** Points of one job, before the multiplier. */
  cell: 10,
  sheetBonus: 20,
  deadlineBonus: 100,
  cleanDesk: 40,
  perfectDay: 150,
  win: 500,
  /** Smallest distance between two pieces, as a share of the track. */
  minGap: 0.11,
  /** A longer step is cut: a tab that slept does not jump the game forward. */
  maxDt: 0.1,
  /** Events nobody collected are dropped, oldest first. */
  maxEvents: 64,
  /** Pieces on the track are bounded by the plan; this is the belt over the braces. */
  maxPieces: 64,
} as const;

export interface Piece {
  id: number;
  type: PieceType;
  /** The jobs inside, in the order they must be answered. */
  cells: Kind[];
  /** How many of them are answered. */
  done: number;
  /** 0 at the inbox, 1 at the desk. */
  pos: number;
  /** Track per second. */
  speed: number;
}

export interface Spawn {
  /** Seconds after the day starts. */
  at: number;
  type: PieceType;
  cells: Kind[];
}

export type GameEvent =
  | { type: 'day'; day: number }
  | { type: 'spawn'; id: number; piece: PieceType }
  | { type: 'hit'; id: number; piece: PieceType; kind: Kind; pos: number; points: number; combo: number; mult: number; by: 'player' | 'maestro'; finished: boolean; order: number }
  | { type: 'wrong'; kind: Kind; pos: number }
  | { type: 'land'; piece: PieceType; weight: number; pile: number }
  | { type: 'maestro'; cells: number }
  | { type: 'notReady' }
  | { type: 'charged' }
  | { type: 'relief'; pile: number }
  | { type: 'dayEnd'; day: number; clean: number; perfect: number; relieved: number; late: boolean }
  | { type: 'over'; day: number }
  | { type: 'won' };

export interface State {
  phase: Phase;
  paused: boolean;
  /** State of the random source: the only randomness of the rules. */
  rng: number;
  /** Seconds played (banners included, pauses not). */
  time: number;
  /** Seconds in the current phase. */
  phaseTime: number;
  /** 0 = Monday. */
  day: number;
  pieces: Piece[];
  plan: Spawn[];
  /** Next entry of the plan to send. */
  next: number;
  score: number;
  combo: number;
  bestCombo: number;
  pile: number;
  /** Maestro's charge, 0 to 1. */
  charge: number;
  /** Seconds left of the confusion after a wrong call. */
  lock: number;
  /** Seconds left of the beat after a pause: the work moves again, calls do not count yet. */
  ready: number;
  /** No wrong call and nothing landed today. */
  dayClean: boolean;
  /** Today's deadline reached the desk: the day ends, but it was not delivered. */
  late: boolean;
  hits: number;
  wrongs: number;
  landed: number;
  delegated: number;
  perfectDays: number;
  nextId: number;
  /** What happened since the screen last looked. The screen empties it. */
  events: GameEvent[];
}

const isKind = (v: unknown): v is Kind => v === 0 || v === 1 || v === 2;

/** Next number of the seeded source (mulberry32), in [0, 1). */
export function random(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createGame(seed = 1): State {
  return {
    phase: 'ready',
    paused: false,
    rng: Number.isFinite(seed) ? Math.trunc(seed) | 0 : 1,
    time: 0,
    phaseTime: 0,
    day: 0,
    pieces: [],
    plan: [],
    next: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    pile: 0,
    charge: 0,
    lock: 0,
    ready: 0,
    dayClean: true,
    late: false,
    hits: 0,
    wrongs: 0,
    landed: 0,
    delegated: 0,
    perfectDays: 0,
    nextId: 1,
    events: [],
  };
}

function emit(s: State, e: GameEvent) {
  s.events.push(e);
  if (s.events.length > RULES.maxEvents) s.events.splice(0, s.events.length - RULES.maxEvents);
}

export function multiplier(combo: number): number {
  return Math.min(RULES.multMax, 1 + Math.floor(Math.max(0, combo) / RULES.comboStep));
}

/** What the inbox sends on one day, in order, ending with the deadline. */
export function planDay(day: number, rand: () => number): Spawn[] {
  const rule = DAYS[Math.max(0, Math.min(DAYS.length - 1, Math.trunc(day) || 0))];
  const pick = () => Math.min(2, Math.floor(rand() * 3)) as Kind;
  const out: Spawn[] = [];
  let at = 0.3;
  let left = rule.cells;
  let prev: Kind | null = null;
  let wide = false;
  let gap = 0;
  while (left > 0) {
    let type: PieceType = 'task';
    let cells: Kind[];
    if (day === 0 && out.length < 3) {
      // The first three pieces of the week show the three bots, one each.
      cells = [out.length as Kind];
    } else if (left >= 3 && rand() < rule.sheet) {
      type = 'sheet';
      const size = Math.min(left, rule.sheetMax > 3 && rand() < 0.4 ? 4 : 3);
      cells = Array.from({ length: size }, pick);
    } else {
      // A little streak of the same kind now and then: three quick calls to one bot feel good.
      const k: Kind = prev !== null && rand() < 0.22 ? prev : pick();
      cells = [k];
    }
    prev = cells[cells.length - 1];
    // A spreadsheet is wider than a job: its neighbours keep more distance.
    const room = RULES.minGap * rule.travel * (wide || type === 'sheet' ? 1.5 : 1);
    at += out.length ? Math.max(gap, room) : 0;
    out.push({ at, type, cells });
    left -= cells.length;
    wide = type === 'sheet';
    gap = (cells.length / rule.rate) * (0.75 + rand() * 0.5);
  }
  out.push({ at: at + Math.max(gap, RULES.minGap * rule.travel * 1.5) + 0.4, type: 'deadline', cells: Array.from({ length: rule.boss }, pick) });
  return out;
}

function beginDay(s: State) {
  s.phase = 'intro';
  s.phaseTime = 0;
  s.plan = planDay(s.day, () => random(s));
  s.next = 0;
  s.pieces = [];
  s.lock = 0;
  s.ready = 0;
  s.dayClean = true;
  s.late = false;
  emit(s, { type: 'day', day: s.day });
}

/** Starts the week. Only a game that has not started can start. */
export function start(s: State): boolean {
  if (s.phase !== 'ready') return false;
  s.day = 0;
  beginDay(s);
  return true;
}

/**
 * The game only stops while it is running: an ended game has nothing to freeze. Coming back from
 * a pause starts a short beat (`ready`) before calls count again.
 */
export function setPaused(s: State, on: boolean) {
  const was = s.paused;
  s.paused = !!on && (s.phase === 'intro' || s.phase === 'play' || s.phase === 'dayEnd');
  if (was && !s.paused) s.ready = RULES.resume;
}

/** The work is out of sight during a pause: stopped time is not time to read the line. */
export function hidden(s: State): boolean {
  return s.paused;
}

/** The piece that can be answered now and the job of it that comes first. */
export function front(s: State): { piece: Piece; kind: Kind } | null {
  const piece = s.pieces[0];
  return piece ? { piece, kind: piece.cells[piece.done] } : null;
}

/** Pieces the inbox still has to send today. */
export function toCome(s: State): number {
  return Math.max(0, s.plan.length - s.next);
}

function clearCell(s: State, by: 'player' | 'maestro', order: number) {
  const p = s.pieces[0];
  const kind = p.cells[p.done];
  p.done++;
  s.combo++;
  if (s.combo > s.bestCombo) s.bestCombo = s.combo;
  const mult = multiplier(s.combo);
  let points = RULES.cell * mult;
  const finished = p.done >= p.cells.length;
  if (finished) {
    s.pieces.shift();
    if (p.type === 'sheet') points += RULES.sheetBonus * mult;
    if (p.type === 'deadline') points += RULES.deadlineBonus * (s.day + 1);
  }
  s.score += points;
  if (by === 'player') {
    s.hits++;
    const before = s.charge;
    s.charge = Math.min(1, s.charge + 1 / RULES.chargeHits);
    // The tiny slack absorbs the rounding of the fractions.
    if (s.charge > 0.999) s.charge = 1;
    if (before < 1 && s.charge >= 1) emit(s, { type: 'charged' });
  } else {
    s.delegated++;
  }
  emit(s, { type: 'hit', id: p.id, piece: p.type, kind, pos: p.pos, points, combo: s.combo, mult, by, finished, order });
  if (s.combo % RULES.comboRelief === 0 && s.pile > 0) {
    s.pile--;
    emit(s, { type: 'relief', pile: s.pile });
  }
}

/**
 * One call of the player: a bot (0, 1, 2) for the job at the front, or Maestro.
 * Returns true when the call did something good.
 */
export function press(s: State, action: Action): boolean {
  if (s.paused || s.ready > 0 || s.phase !== 'play') return false;
  if (action !== 'maestro' && !isKind(action)) return false;
  if (action === 'maestro') {
    if (s.charge < 1) {
      emit(s, { type: 'notReady' });
      return false;
    }
    if (!s.pieces.length) return false;
    s.charge = 0;
    s.lock = 0;
    const cells = Math.min(RULES.delegateCells, s.pieces.reduce((n, p) => n + p.cells.length - p.done, 0));
    emit(s, { type: 'maestro', cells });
    for (let i = 0; i < cells; i++) clearCell(s, 'maestro', i);
    return true;
  }
  if (s.lock > 0) return false;
  const f = front(s);
  if (!f) return false;
  if (f.kind === action) {
    clearCell(s, 'player', 0);
    return true;
  }
  s.combo = 0;
  s.wrongs++;
  s.dayClean = false;
  s.lock = RULES.lock;
  emit(s, { type: 'wrong', kind: action, pos: f.piece.pos });
  return false;
}

function land(s: State, p: Piece) {
  const left = p.cells.length - p.done;
  const weight = p.type === 'deadline' ? 3 : p.type === 'sheet' && left > 1 ? 2 : 1;
  s.pile = Math.min(RULES.pileMax, s.pile + weight);
  s.combo = 0;
  s.landed++;
  s.dayClean = false;
  if (p.type === 'deadline') s.late = true;
  emit(s, { type: 'land', piece: p.type, weight, pile: s.pile });
}

function endDay(s: State) {
  s.phase = 'dayEnd';
  s.phaseTime = 0;
  s.lock = 0;
  // A deadline that reached the desk was missed: the week goes on, with no bonus for the day.
  const clean = s.late ? 0 : RULES.cleanDesk * (RULES.pileMax - s.pile);
  const perfect = s.dayClean ? RULES.perfectDay : 0;
  if (perfect) s.perfectDays++;
  s.score += clean + perfect;
  const relieved = Math.min(s.pile, RULES.relief);
  s.pile -= relieved;
  emit(s, { type: 'dayEnd', day: s.day, clean, perfect, relieved, late: s.late });
}

/** Moves the game `dt` seconds forward. Paused, not started or ended, nothing changes. */
export function step(s: State, dt: number) {
  if (s.paused || !(dt > 0) || !Number.isFinite(dt)) return;
  if (s.phase === 'ready' || s.phase === 'over' || s.phase === 'won') return;
  dt = Math.min(dt, RULES.maxDt);
  s.ready = Math.max(0, s.ready - dt);
  s.time += dt;
  s.phaseTime += dt;

  if (s.phase === 'intro') {
    if (s.phaseTime >= RULES.intro) {
      s.phase = 'play';
      s.phaseTime = 0;
    }
    return;
  }

  if (s.phase === 'dayEnd') {
    if (s.phaseTime < RULES.dayEnd) return;
    if (s.day >= DAYS.length - 1) {
      s.phase = 'won';
      s.score += RULES.win;
      emit(s, { type: 'won' });
      return;
    }
    s.day++;
    beginDay(s);
    return;
  }

  s.lock = Math.max(0, s.lock - dt);
  const rule = DAYS[s.day];
  while (s.next < s.plan.length && s.plan[s.next].at <= s.phaseTime && s.pieces.length < RULES.maxPieces) {
    const sp = s.plan[s.next++];
    const piece: Piece = { id: s.nextId++, type: sp.type, cells: sp.cells.slice(), done: 0, pos: 0, speed: 1 / (sp.type === 'deadline' ? rule.bossTravel : rule.travel) };
    s.pieces.push(piece);
    emit(s, { type: 'spawn', id: piece.id, piece: piece.type });
  }
  for (const p of s.pieces) p.pos += p.speed * dt;
  // The front of the list is the front of the track: pieces never overtake.
  while (s.pieces.length && s.pieces[0].pos >= 1) land(s, s.pieces.shift()!);

  if (s.pile >= RULES.pileMax) {
    s.phase = 'over';
    s.phaseTime = 0;
    emit(s, { type: 'over', day: s.day });
    return;
  }
  if (s.next >= s.plan.length && s.pieces.length === 0) endDay(s);
}

export interface Summary {
  score: number;
  won: boolean;
  /** Day the game ended on, 0 = Monday. */
  day: number;
  bestCombo: number;
  /** Share of the player's calls that were right, 0 to 100. */
  accuracy: number;
  seconds: number;
}

export function summary(s: State): Summary {
  const calls = s.hits + s.wrongs;
  return { score: s.score, won: s.phase === 'won', day: s.day, bestCombo: s.bestCombo, accuracy: calls ? Math.round((s.hits / calls) * 100) : 0, seconds: Math.round(s.time) };
}

/** The best score as kept on the device: anything that is not a sane whole number counts as none. */
export function parseBest(raw: unknown): number {
  if (typeof raw !== 'string' || !/^\d{1,9}$/.test(raw)) return 0;
  return Number(raw);
}
