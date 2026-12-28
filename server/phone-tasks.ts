// Tasks asked from the phone: what one is, the limits that keep the door from being abused and
// the moments a task goes through. The phone only asks; an open window takes each task once and
// runs it through the normal line. The rules are pure and the clock is passed in, so a test can
// name any moment.
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export type PhoneTaskState = 'waiting' | 'working' | 'done' | 'failed' | 'needs';
/** Why a task ended without an answer from a bot. The words are chosen when it is shown, in the owner's language. */
export type PhoneTaskWhy = '' | 'expired' | 'closed' | 'off' | 'address' | 'bot';
const STATES: PhoneTaskState[] = ['waiting', 'working', 'done', 'failed', 'needs'];
const WHYS: PhoneTaskWhy[] = ['', 'expired', 'closed', 'off', 'address', 'bot'];

export interface PhoneTask {
  id: string;
  bot: string;
  /** The bot's name when the task was asked: a bot deleted later still has a name on the phone. */
  botName: string;
  task: string;
  created: number;
  state: PhoneTaskState;
  /** When a window took it. 0 while it waits. */
  claimed: number;
  /** When its run began. 0 until then: a task taken and never started goes back to the line. */
  started: number;
  ended: number;
  /** The last run ended well, even when it left a question for the owner. */
  ok: boolean;
  why: PhoneTaskWhy;
  result: string;
  /** The conversation the run left in the history; a continuation of it reports here too. */
  session: string;
}

/** Most characters a task from the phone may have. */
export const TASK_MAX = 2000;
/** Most bytes the door reads of a request that asks for a task. */
export const BODY_MAX = 16_000;
/** Most tasks that may wait for a window at the same time. */
export const MAX_WAITING = 5;
/** Most tasks accepted in any stretch of one hour. */
export const MAX_HOUR = 12;
/** Most tasks remembered, and for how long. */
export const KEEP = 30;
export const KEEP_MS = 7 * 86_400_000;
/** A task nobody took in this long is not started by surprise the next day. */
export const WAIT_MS = 12 * 3_600_000;
/** A window that took a task starts it at once; after this long the task goes back to the line. */
export const CLAIM_MS = 120_000;
/** Most characters of a result kept for the phone. The whole answer stays in the conversation on the computer. */
export const RESULT_MAX = 16_000;
/** A window seen this recently counts as open. A minimized window reads the list about once a minute. */
export const WINDOW_MS = 90_000;

export const PHONE_TASK_ID = /^pt[0-9a-f]{12}$/;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT_ID = /^[a-z0-9-]{1,40}$/;

/**
 * The task as plain text: line breaks and tabs stay, every other invisible character goes (the
 * ones that end a line early, and the ones that make a text read in another order than written).
 * Anything that is not text is ''.
 */
export function cleanAsk(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .trim();
}

const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** A task as it is kept on disk, or null when the record is not one. Nothing in the file is trusted as written. */
export function storedTask(raw: unknown): PhoneTask | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = String(r.id ?? '');
  const bot = String(r.bot ?? '');
  const task = cleanAsk(r.task).slice(0, TASK_MAX);
  const state = STATES.includes(r.state as PhoneTaskState) ? (r.state as PhoneTaskState) : null;
  if (!PHONE_TASK_ID.test(id) || !BOT_ID.test(bot) || !task || !state || !num(r.created)) return null;
  return {
    id,
    bot,
    botName: String(r.botName ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || bot,
    task,
    created: num(r.created),
    state,
    claimed: num(r.claimed),
    started: num(r.started),
    ended: num(r.ended),
    ok: r.ok === true,
    why: WHYS.includes(r.why as PhoneTaskWhy) ? (r.why as PhoneTaskWhy) : '',
    result: typeof r.result === 'string' ? r.result.slice(0, RESULT_MAX) : '',
    session: SESSION_ID.test(String(r.session ?? '')) ? String(r.session) : '',
  };
}

/** Still in the line: asked and not yet begun by a run. */
const inLine = (p: PhoneTask) => p.state === 'waiting' || (p.state === 'working' && !p.started);

function end(p: PhoneTask, why: PhoneTaskWhy, now: number) {
  p.state = 'failed';
  p.why = why;
  p.ok = false;
  p.ended = now;
}

/**
 * What time alone changes. `live` holds the tasks whose run is going on in this server: a task
 * that says it is being worked on and has no run (the app closed in the middle) ended there.
 */
export function sweep(list: PhoneTask[], now: number, live: ReadonlySet<string>): PhoneTask[] {
  for (const p of list) {
    if (p.state === 'working' && p.started && !live.has(p.id)) end(p, 'closed', now);
    // Taken by a window that never started it (closed, reloaded): nothing ran, so it can be taken again.
    else if (p.state === 'working' && !p.started && now - p.claimed > CLAIM_MS) {
      p.state = 'waiting';
      p.claimed = 0;
    }
    if (p.state === 'waiting' && now - p.created > WAIT_MS) end(p, 'expired', now);
  }
  const kept = list.filter((p) => inLine(p) || p.state === 'working' || now - p.created < KEEP_MS);
  // The newest ones stay. The limit per hour counts what is kept, and it is far below this.
  return kept.sort((a, b) => a.created - b.created).slice(-KEEP);
}

export type AskRefusal = 'full' | 'hour';

/** Whether one more task may be asked right now. */
export function canAsk(list: PhoneTask[], now: number): AskRefusal | '' {
  if (list.filter(inLine).length >= MAX_WAITING) return 'full';
  if (list.filter((p) => now - p.created < 3_600_000).length >= MAX_HOUR) return 'hour';
  return '';
}

export const newTaskId = () => 'pt' + randomBytes(6).toString('hex');

/** What the run of a task tells it when it ends. */
export interface PhoneRunEnd {
  ok: boolean;
  result: string;
  session: string;
  /** The bot stopped to ask the owner for something, or an action was refused by the permissions. */
  needs: boolean;
}

/**
 * The tasks asked from the phone, kept in the config folder, where no bot writes. Every method
 * reads the file, changes it and writes it back: call them one at a time (inside the 'write'
 * turn of the API), or two changes made at the same moment would each write over the other.
 */
export class PhoneTaskStore {
  /** Tasks whose run is going on in this server right now. Empty after a restart, which is the point. */
  private readonly live = new Set<string>();
  /** The last time an open window read the line. */
  private seen = 0;

  constructor(private readonly file: string) {}

  /** A window is open and reading the line. */
  windowOpen(now: number) {
    return now - this.seen < WINDOW_MS;
  }
  sawWindow(now: number) {
    this.seen = now;
  }

  /** The file as it is, and the line it holds after what time alone changed. */
  private async read(now: number) {
    const text = await fs.readFile(this.file, 'utf8').catch(() => '');
    let raw: unknown = [];
    try {
      raw = text ? JSON.parse(text) : [];
    } catch {
      // A file that cannot be read is an empty line: nothing in it is started by guessing.
    }
    return { text, list: sweep((Array.isArray(raw) ? raw : []).map(storedTask).filter((p): p is PhoneTask => !!p), now, this.live) };
  }

  private async change<T>(now: number, job: (list: PhoneTask[]) => T): Promise<T> {
    const { text, list } = await this.read(now);
    const out = job(list);
    const next = JSON.stringify(list, null, 2) + '\n';
    if (next !== text && (text || list.length)) {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      // Written beside the file and moved over it: a reading at the same moment sees the old line or the new one, never half of one.
      const beside = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(beside, next, 'utf8');
      await fs.rename(beside, this.file).catch(async () => {
        await fs.writeFile(this.file, next, 'utf8');
        await fs.rm(beside, { force: true }).catch(() => undefined);
      });
    }
    return out;
  }

  /** The tasks as they are now, oldest first. */
  list(now: number) {
    return this.change(now, (list) => list.map((p) => ({ ...p })));
  }

  /**
   * The same, read without writing, so it needs no turn: the page of the phone asks every few
   * seconds. `stale` says time changed something that is not on disk yet; `list()` keeps it.
   */
  async peek(now: number) {
    const { text, list } = await this.read(now);
    return { list, stale: (text || list.length > 0) && JSON.stringify(list, null, 2) + '\n' !== text };
  }

  /** A new task in the line, or why it was refused. */
  ask(bot: string, botName: string, task: string, now: number) {
    return this.change(now, (list): PhoneTask | AskRefusal => {
      const no = canAsk(list, now);
      if (no) return no;
      const made: PhoneTask = { id: newTaskId(), bot, botName, task, created: now, state: 'waiting', claimed: 0, started: 0, ended: 0, ok: false, why: '', result: '', session: '' };
      list.push(made);
      return { ...made };
    });
  }

  /** Hands a waiting task to the window that asks. Two windows read the same line: only the first gets it. */
  claim(id: string, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      if (!p || p.state !== 'waiting') return null;
      p.state = 'working';
      p.claimed = now;
      return { ...p };
    });
  }

  /** A task that was taken and whose run has not begun: the only kind a run may begin. */
  taken(id: string, bot: string, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id && x.bot === bot && x.state === 'working' && !x.started);
      return p ? { ...p } : null;
    });
  }

  /** The run begins. False when it already began or the task is no longer this window's: it must not run twice. */
  begin(id: string, bot: string, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      if (!p || p.bot !== bot || p.state !== 'working' || p.started) return false;
      p.started = now;
      this.live.add(id);
      return true;
    });
  }

  /** The run could not start for a reason that passes (the bot is busy): the task goes back to the line. */
  release(id: string, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      if (!p || p.state !== 'working' || p.started) return;
      p.state = 'waiting';
      p.claimed = 0;
    });
  }

  /** A taken task that will never run (its bot is gone, the limit of the day was reached): ended with the reason. */
  refuse(id: string, reason: string | PhoneTaskWhy, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      if (!p || !inLine(p)) return;
      const why = WHYS.includes(reason as PhoneTaskWhy) ? (reason as PhoneTaskWhy) : '';
      end(p, why, now);
      p.result = why ? '' : reason.slice(0, RESULT_MAX);
    });
  }

  /**
   * A conversation that a phone task left waiting for the owner goes on (the owner approved):
   * the task is being worked on again. Returns its id, or '' when the conversation is no such task's.
   */
  resume(session: string, now: number) {
    return this.change(now, (list) => {
      const p = session ? list.find((x) => x.session === session && x.state === 'needs') : undefined;
      if (!p) return '';
      p.state = 'working';
      p.started = now;
      p.ended = 0;
      this.live.add(p.id);
      return p.id;
    });
  }

  /** The run ended: how it went, and the answer. Only a task whose run began here is told. */
  finish(id: string, r: PhoneRunEnd, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      this.live.delete(id);
      if (!p || p.state !== 'working' || !p.started) return;
      p.state = r.needs ? 'needs' : r.ok ? 'done' : 'failed';
      p.ok = r.ok;
      p.why = '';
      p.result = r.result.slice(0, RESULT_MAX);
      p.session = SESSION_ID.test(r.session) ? r.session : '';
      p.ended = now;
    });
  }

  /** The owner said no to what the conversation asked for: the task is over, with what the bot had answered. */
  settle(sessions: string[], now: number) {
    return this.change(now, (list) => {
      for (const p of list) {
        if (p.state !== 'needs' || !p.session || !sessions.includes(p.session)) continue;
        p.state = p.ok ? 'done' : 'failed';
        p.ended = now;
      }
    });
  }

  /** Nothing that still waits is started later: the owner turned the tasks off, or changed the address. */
  cancelWaiting(why: PhoneTaskWhy, now: number) {
    return this.change(now, (list) => {
      for (const p of list) if (inLine(p)) end(p, why, now);
    });
  }

  /** A waiting task whose bot is gone will never be taken: it ends saying so. */
  dropFor(gone: (bot: string) => boolean, now: number) {
    return this.change(now, (list) => {
      for (const p of list) if (p.state === 'waiting' && gone(p.bot)) end(p, 'bot', now);
      return list.filter((p) => p.state === 'waiting').map((p) => ({ ...p }));
    });
  }
}
