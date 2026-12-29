// Tasks asked from the phone: what one is, the limits that keep the door from being abused and
// the moments a task goes through. The phone only asks; an open window takes each task once and
// runs it through the normal line. The rules are pure and the clock is passed in, so a test can
// name any moment.
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export type PhoneTaskState = 'waiting' | 'working' | 'done' | 'failed' | 'needs';
/** Why a task ended without an answer from a bot. The words are chosen when it is shown, in the owner's language. */
export type PhoneTaskWhy = '' | 'expired' | 'closed' | 'off' | 'address' | 'bot' | 'lost';
const STATES: PhoneTaskState[] = ['waiting', 'working', 'done', 'failed', 'needs'];
const WHYS: PhoneTaskWhy[] = ['', 'expired', 'closed', 'off', 'address', 'bot', 'lost'];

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
  /** The conversation the run left in the history; the continuation that carries out the owner's answer reports here too. */
  session: string;
  /** While it needs the owner: a question that can be answered on the phone ('help'), or an access, answered only at the computer. */
  owner: PhoneOwnerAsk;
  /**
   * The owner said yes and a window took that answer to carry it out: until this moment the run
   * that continues the conversation is this task's. 0 when there is none. Kept here, on disk, so
   * the answer is not forgotten when the app starts again between the yes and the run.
   */
  yes: number;
}
/** What a task that stopped waits for from the owner. */
export type PhoneOwnerAsk = '' | 'help' | 'access';

/** Most characters a task from the phone may have. */
export const TASK_MAX = 2000;
/** Most bytes the door reads of a request that asks for a task. */
export const BODY_MAX = 16_000;
/** Most tasks that may wait for a window at the same time. */
export const MAX_WAITING = 5;
/** Most tasks accepted in any stretch of one hour. */
export const MAX_HOUR = 12;
/** Most tasks that may be waiting for the owner's answer before another one is accepted. */
export const MAX_NEEDS = 10;
/** Most finished tasks remembered, and for how long. One that waits, works or needs the owner is never forgotten for being many. */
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
/** How long a yes that a window took may wait for the run that carries it out (the bot may be finishing something else). */
export const YES_MS = 30 * 60_000;
/** A task that waits for the owner this long with nothing at the computer to answer is over: the window had time to raise the request. */
export const LOST_MS = 5 * 60_000;

export const PHONE_TASK_ID = /^pt[0-9a-f]{12}$/;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT_ID = /^[a-z0-9-]{1,40}$/;

/**
 * What is taken out of a task: control characters, the marks that make a text read in another
 * order than written, and the characters that take no room on the screen (zero-width space, soft
 * hyphen, word joiner, combining grapheme joiner, the Mongolian vowel separator, the Hangul
 * filler, invisible operators, the musical marks that draw nothing, the tag block and half
 * characters). The zero-width joiner and
 * non-joiner stay: emoji and some languages are written with them.
 */
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\ufff9-\ufffb\ud800-\udfff\u{1d173}-\u{1d17a}\u{e0000}-\u{e007f}]/gu;

/**
 * The task as plain text: line breaks and tabs stay, and what cannot be seen goes, so the diary
 * and the phone show what the bot receives. Anything that is not text is ''.
 */
export function cleanAsk(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(UNSEEN, '').trim();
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
    owner: r.owner === 'help' || r.owner === 'access' ? r.owner : '',
    yes: num(r.yes),
  };
}

/**
 * What a file holds: the tasks in it, and whether something in it could not be read (the file
 * is not a list, or a record in it is not a task). A file that is missing or empty is not damaged.
 */
export function readLine(text: string): { list: PhoneTask[]; damaged: boolean } {
  if (!text.trim()) return { list: [], damaged: false };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { list: [], damaged: true };
  }
  if (!Array.isArray(raw)) return { list: [], damaged: true };
  const list = raw.map(storedTask).filter((p): p is PhoneTask => !!p);
  return { list, damaged: list.length !== raw.length };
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
  const kept = list.filter((p) => inLine(p) || p.state === 'working' || now - p.created < KEEP_MS).sort((a, b) => a.created - b.created);
  // Only what is over is forgotten for being many, the oldest first: a task that waits, works or
  // needs the owner stays. The limit per hour counts what is kept, and it is far below this.
  const over = kept.filter((p) => p.state === 'done' || p.state === 'failed');
  const forgotten = new Set(over.slice(0, Math.max(0, over.length - KEEP)).map((p) => p.id));
  return forgotten.size ? kept.filter((p) => !forgotten.has(p.id)) : kept;
}

/**
 * A task that says it needs the owner and has nothing left at the computer to be answered: it is
 * some minutes old, its conversation is in none of the requests the computer still shows (`held`),
 * and no yes is on its way to be carried out. Nobody can answer it, so it must not wait for a week.
 */
export const lostNeed = (p: PhoneTask, held: ReadonlySet<string>, now: number) => p.state === 'needs' && now - p.ended > LOST_MS && p.yes <= now && !(p.session && held.has(p.session));

/** Ends a task that waited for the owner: with the answer the bot had given, or saying that it stopped. */
function close(p: PhoneTask, now: number) {
  const answered = p.ok && !!p.result;
  p.state = answered ? 'done' : 'failed';
  // A run that failed in words of its own keeps them; one that left nothing says what happened.
  p.why = answered || p.result ? '' : 'lost';
  p.owner = '';
  p.yes = 0;
  p.ended = now;
}

export type AskRefusal = 'full' | 'hour' | 'needs';

/** Whether one more task may be asked right now. */
export function canAsk(list: PhoneTask[], now: number): AskRefusal | '' {
  if (list.filter(inLine).length >= MAX_WAITING) return 'full';
  // Tasks that wait for an answer are never forgotten, so they cannot pile up without end.
  if (list.filter((p) => p.state === 'needs').length >= MAX_NEEDS) return 'needs';
  if (list.filter((p) => now - p.created < 3_600_000).length >= MAX_HOUR) return 'hour';
  return '';
}

export const newTaskId = () => 'pt' + randomBytes(6).toString('hex');

/** What the run of a task tells it when it ends. */
export interface PhoneRunEnd {
  ok: boolean;
  result: string;
  session: string;
  /** The bot stopped to ask the owner for something ('help'), or an action was refused by the permissions ('access'). */
  needs: PhoneOwnerAsk;
}

/** Tries again, for about half a second, what the system refused because the file was in use. */
async function patiently<T>(job: () => Promise<T>): Promise<T> {
  for (let wait = 10; ; wait *= 2) {
    try {
      return await job();
    } catch (e) {
      if (wait > 320 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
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

  /**
   * `setAside` takes a file that could not be read whole out of the way (to the trash) and says
   * so in the diary: nothing is lost without a trace. Without it, or when it fails, the file is
   * kept beside the line under another name.
   */
  constructor(
    private readonly file: string,
    private readonly setAside?: (file: string) => Promise<unknown>,
  ) {}

  /** A window is open and reading the line. */
  windowOpen(now: number) {
    return now - this.seen < WINDOW_MS;
  }
  sawWindow(now: number) {
    this.seen = now;
  }

  /** The file as it is, and the line it holds after what time alone changed. */
  private async read(now: number) {
    // Only a file that is not there is an empty line. One that is there and cannot be opened right now (Windows
    // refuses it for a moment while it is being replaced, or while an antivirus looks at it) must not pass for
    // one: the page would lose its tasks for a while, and the next change would write over all of them.
    const text = await patiently(() => fs.readFile(this.file, 'utf8')).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return '';
      throw e;
    });
    // What cannot be read is not in the line: nothing is started by guessing.
    const { list, damaged } = readLine(text);
    return { text, damaged, list: sweep(list, now, this.live) };
  }

  private async change<T>(now: number, job: (list: PhoneTask[]) => T): Promise<T> {
    const read = await this.read(now);
    const list = read.list;
    let text = read.text;
    if (read.damaged) {
      // The file as it was found is kept, whole, before the line is written again without what could not be read.
      await this.setAside?.(this.file).catch(() => undefined);
      // Still there: nobody took it, or taking it failed. It stays beside the line under another name.
      const beside = `${this.file.replace(/\.json$/, '')}.damaged-${now}.json`;
      if (await fs.stat(this.file).then(() => true, () => false)) await fs.rename(this.file, beside).catch(() => fs.copyFile(this.file, beside).catch(() => undefined));
      text = '';
    }
    const out = job(list);
    const next = JSON.stringify(list, null, 2) + '\n';
    if (next !== text && (text || list.length)) {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      // Written beside the file and moved over it: a reading at the same moment sees the old line or the new one, never half of one.
      const beside = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(beside, next, 'utf8');
      await patiently(() => fs.rename(beside, this.file)).catch(async () => {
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
    const { text, list, damaged } = await this.read(now);
    return { list, stale: damaged || ((text || list.length > 0) && JSON.stringify(list, null, 2) + '\n' !== text) };
  }

  /** A new task in the line, or why it was refused. */
  ask(bot: string, botName: string, task: string, now: number) {
    return this.change(now, (list): PhoneTask | AskRefusal => {
      const no = canAsk(list, now);
      if (no) return no;
      const made: PhoneTask = { id: newTaskId(), bot, botName, task, created: now, state: 'waiting', claimed: 0, started: 0, ended: 0, ok: false, why: '', result: '', session: '', owner: '', yes: 0 };
      list.push(made);
      return { ...made };
    });
  }

  /** Hands a waiting task to the window that asks. Two windows read the same line: only the first gets it. */
  claim(id: string, now: number) {
    return this.change(now, (list) => {
      const p = list.find((x) => x.id === id);
      if (!p || p.state !== 'waiting') return null;
      // A bot does one thing at a time: while another task of the same bot is with a window, this one waits in the line.
      if (list.some((x) => x.bot === p.bot && x.state === 'working')) return null;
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
   * A conversation that a phone task left waiting for the owner goes on because the owner said
   * yes: the task is being worked on again. Returns its id, or '' when the conversation is no
   * such task's, or holds no yes that a window took (`grant`). Only the run that carries out an
   * answered request calls this, never a turn typed at the computer in the same conversation.
   */
  resume(session: string, now: number) {
    return this.change(now, (list) => {
      const p = session ? list.find((x) => x.session === session && x.state === 'needs') : undefined;
      if (!p || p.yes <= now) return '';
      p.state = 'working';
      p.started = now;
      p.ended = 0;
      p.owner = '';
      p.yes = 0;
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
      p.owner = r.needs;
      p.ok = r.ok;
      p.why = '';
      p.result = r.result.slice(0, RESULT_MAX);
      p.session = SESSION_ID.test(r.session) ? r.session : '';
      p.yes = 0;
      p.ended = now;
    });
  }

  /**
   * The owner said yes to what these conversations asked for, and a window took the answer to
   * carry it out. The task keeps that, for a while: the run that continues it may start after
   * the app was closed and opened again.
   */
  grant(sessions: string[], now: number) {
    return this.change(now, (list) => {
      for (const p of list) if (p.state === 'needs' && p.session && sessions.includes(p.session)) p.yes = now + YES_MS;
    });
  }

  /** The run that would carry the yes out was refused (the limit of the day, no Claude Code): nothing else will continue this task. */
  giveUp(session: string, now: number) {
    return this.change(now, (list) => {
      for (const p of list) if (p.state === 'needs' && p.yes && p.session === session) close(p, now);
    });
  }

  /**
   * Ends the tasks that wait for the owner with nothing at the computer to answer. `held` are
   * the conversations named in the requests the computer still shows. Returns the line as it is after.
   */
  settleLost(held: ReadonlySet<string>, now: number) {
    return this.change(now, (list) => {
      for (const p of list) if (lostNeed(p, held, now)) close(p, now);
      return list.map((p) => ({ ...p }));
    });
  }

  /** The owner said no to what the conversation asked for: the task is over, with what the bot had answered. */
  settle(sessions: string[], now: number) {
    return this.change(now, (list) => {
      for (const p of list) {
        if (p.state !== 'needs' || !p.session || !sessions.includes(p.session)) continue;
        p.state = p.ok ? 'done' : 'failed';
        p.owner = '';
        p.yes = 0;
        p.ended = now;
      }
    });
  }

  /** True when the conversation is one a phone task began (and that task is still remembered). */
  async began(session: string, now: number) {
    return !!session && (await this.read(now)).list.some((p) => p.session === session);
  }

  /** What was asked on the phone in the task that began this conversation, or '' when it is no such task's. */
  async taskOf(session: string, now: number) {
    return (session && (await this.read(now)).list.find((p) => p.session === session)?.task) || '';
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
