// Work that repeats by itself: what a routine is, the moments it is owed and whether one is due.
// Pure rules. The clock is the owner's computer, passed in, so a test can name any moment.

export type Every = 'day' | 'weekdays' | 'week' | 'month';
export const EVERY: Every[] = ['day', 'weekdays', 'week', 'month'];

export interface RoutineLast {
  at: number;
  ok: boolean;
  /** The conversation the run left in the history. */
  session: string;
  summary: string;
  /** The bot stopped to ask the owner for something. */
  waiting: boolean;
}

export interface Routine {
  id: string;
  name: string;
  bot: string;
  task: string;
  project: string;
  every: Every;
  /** "HH:MM" on the owner's clock. */
  time: string;
  /** 0 is Sunday. Used when every is 'week'. */
  weekday: number;
  /** 1 to 31; a shorter month uses its last day. Used when every is 'month'. */
  monthDay: number;
  on: boolean;
  /** A moment missed while KodeBots was closed is done once, when it opens. */
  catchUp: boolean;
  /** Moments before this one are not owed: when the routine was made, rescheduled or turned on. */
  since: number;
  /** The scheduled moment that was already handed to a screen. */
  claimed: number;
  last: RoutineLast | null;
}

/** A screen that was busy or slow still gets a moment that passed this long ago. */
export const GRACE_MS = 15 * 60_000;
export const MAX_ROUTINES = 40;

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const whole = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

/** "8:5" and "08:05" are the same minute; anything that is not an hour of the day is ''. */
export function cleanTime(v: unknown): string {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(text(v, 5));
  if (!m) return '';
  const [h, min] = [Number(m[1]), Number(m[2])];
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : '';
}

/** The part of a routine the owner writes, read from anything. Empty time or task are left for the caller to refuse. */
export function shapeRoutine(raw: Record<string, unknown>): Pick<Routine, 'name' | 'bot' | 'task' | 'project' | 'every' | 'time' | 'weekday' | 'monthDay' | 'on' | 'catchUp'> {
  const task = text(raw.task, 20_000);
  return {
    name: text(raw.name, 60) || task.replace(/\s+/g, ' ').slice(0, 60),
    bot: text(raw.bot, 40),
    task,
    project: text(raw.project, 40),
    every: EVERY.includes(raw.every as Every) ? (raw.every as Every) : 'day',
    time: cleanTime(raw.time),
    weekday: whole(raw.weekday, 0, 6, 1),
    monthDay: whole(raw.monthDay, 1, 31, 1),
    on: raw.on !== false,
    catchUp: raw.catchUp !== false,
  };
}

/** A routine as it is kept on disk, or null when the record is not one. */
export function storedRoutine(raw: unknown): Routine | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  const shape = shapeRoutine(r);
  if (!/^[a-z0-9-]{1,40}$/.test(id) || !shape.task || !shape.time || !shape.bot) return null;
  const l = r.last && typeof r.last === 'object' ? (r.last as Record<string, unknown>) : null;
  return {
    id,
    ...shape,
    since: Number(r.since) || 0,
    claimed: Number(r.claimed) || 0,
    last: l ? { at: Number(l.at) || 0, ok: l.ok === true, session: text(l.session, 40), summary: text(l.summary, 400), waiting: l.waiting === true } : null,
  };
}

/** True when the routine works on this day of the calendar. */
function fits(r: Pick<Routine, 'every' | 'weekday' | 'monthDay'>, day: Date): boolean {
  if (r.every === 'day') return true;
  if (r.every === 'weekdays') return day.getDay() >= 1 && day.getDay() <= 5;
  if (r.every === 'week') return day.getDay() === r.weekday;
  // The 31st in a month of 30 days is the 30th.
  const lastDay = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  return day.getDate() === Math.min(r.monthDay, lastDay);
}

/** The routine's moment on the calendar day that is `shift` days away from `now`. */
function momentOn(r: Pick<Routine, 'time'>, now: number, shift: number): Date {
  const d = new Date(now);
  const [h, min] = r.time.split(':').map(Number);
  // Built from the date parts, so a day with a clock change still lands on the hour the owner chose.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + shift, h, min, 0, 0);
}

type Schedule = Pick<Routine, 'every' | 'time' | 'weekday' | 'monthDay'>;

/** The latest scheduled moment that is not after `now`, or 0. */
export function lastSlot(r: Schedule, now: number): number {
  for (let back = 0; back <= 62; back++) {
    const at = momentOn(r, now, -back);
    if (at.getTime() <= now && fits(r, at)) return at.getTime();
  }
  return 0;
}

/** The first scheduled moment after `now`, or 0. */
export function nextSlot(r: Schedule, now: number): number {
  for (let ahead = 0; ahead <= 62; ahead++) {
    const at = momentOn(r, now, ahead);
    if (at.getTime() > now && fits(r, at)) return at.getTime();
  }
  return 0;
}

/**
 * The scheduled moment this routine owes right now, or 0. Only the latest one counts: a computer
 * that was off for a week does the work once, not seven times.
 */
export function dueSlot(r: Routine, now: number): number {
  if (!r.on) return 0;
  const slot = lastSlot(r, now);
  if (!slot || slot <= r.claimed || slot < r.since) return 0;
  if (!r.catchUp && now - slot > GRACE_MS) return 0;
  return slot;
}

/** True when the two records would work at different moments. */
export const rescheduled = (a: Schedule, b: Schedule) => a.every !== b.every || a.time !== b.time || a.weekday !== b.weekday || a.monthDay !== b.monthDay;
