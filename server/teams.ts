/**
 * Ready teams. A team is one file: the bots, each written exactly as a bot file, and the routines
 * suggested for them. The gallery is the folder of team files that ships with the app.
 *
 * A file says who the bots are and how they work. It never says what they may do: no autonomy, no
 * connection, no credential, no memory, and a routine that arrives from a file is always off.
 * The bots themselves are read and created by the code that handles a single bot file, handed in
 * by the API, so a team cannot bring anything a bot file could not.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { foldName, nameLine, oneLine, shown, type Hidden } from '../shared/clean';
import type { Locale } from '../shared/i18n';
import { findSecrets } from '../shared/leaks.mjs';
import { t } from './i18n';
import { MAX_ROUTINES, shapeRoutine, type Every, type Routine } from './routines';

/** A real team is a handful of bots: a file with more than this is refused, not cut. */
export const TEAM_MAX = { bots: 8, routines: 12 };
/** The office draws this many desks (MAX_BOTS in src/stage.ts): a team never takes the company past it. */
export const COMPANY_MAX_BOTS = 40;

/** What a bot file says, already cleaned by the reader of bot files. */
export interface BotPart {
  name: string;
  role: string;
  color: string;
  shape: string;
  helpers: { name: string; description: string; prompt: string }[];
  soul: string;
  proofs: { ask: string; expect: string }[];
  /** Names only, for the owner to know what to connect. Never an address or a credential. */
  connections: string[];
  /** How many characters that cannot be seen were taken out of the file while it was read. */
  hidden: number;
}

export interface TeamRoutine {
  name: string;
  /** The name of a bot of this same file. */
  bot: string;
  task: string;
  every: Every;
  time: string;
  weekday: number;
  monthDay: number;
}

export interface Team {
  name: string;
  /** The kind of business it was made for, in the words of its owner. */
  kind: string;
  icon: string;
  description: string;
  /** Name of the bot that coordinates the others, or ''. */
  boss: string;
  bots: BotPart[];
  routines: TeamRoutine[];
  /** Characters that cannot be seen taken out of the whole file, the bots included. */
  hidden: number;
}

/** A team as the screen shows it before anything exists: the names are the ones the bots will get. */
export interface TeamView extends Omit<Team, 'bots'> {
  /** `was` is the name written in the file, when a bot of that name already works here. */
  bots: (BotPart & { was: string })[];
}

export type TeamProblem = 'shape' | 'bot' | 'version' | 'empty' | 'many';

const ID = /^[a-z0-9-]{1,40}$/;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

// The cleaning of a text from a file lives in shared/clean.ts, where the screen uses it too.
export { foldName, nameLine, oneLine, shown };

/**
 * The same name, or the name with the next free number: "Vendas", "Vendas 2", "Vendas 3". `taken`
 * holds names as `foldName` writes them, so "VENDAS", "Vendás" and a look-alike count as taken.
 * A name that is the numbered copy of a name in use goes on counting from that name: with
 * "Vendas" and "Vendas 2" taken, "Vendas 2" becomes "Vendas 3", never "Vendas 2 2".
 */
export function freeName(name: string, taken: Set<string>, max = 30): string {
  if (!taken.has(foldName(name))) return name;
  const short = name.replace(/ \d{1,3}$/, '');
  const stem = short && short !== name && taken.has(foldName(short)) ? short : name;
  for (let n = 2; ; n++) {
    const tail = ` ${n}`;
    const next = [...stem].slice(0, max - tail.length).join('').trimEnd() + tail;
    if (!taken.has(foldName(next))) return next;
  }
}

/**
 * Reads a team file. `readBot` is the reader of single bot files: each bot of a team passes
 * through it, so a team carries exactly what a bot file carries. A file that is not a team, that
 * holds a bot the reader refuses, or that is too large to be one, is refused whole.
 */
export function readTeam(raw: unknown, readBot: (file: Record<string, unknown>) => BotPart | null): { team: Team } | { problem: TeamProblem } {
  const file = record(raw);
  const info = record(file.team);
  /** What was taken out of the texts of the team itself and of its routines. */
  const hidden: Hidden = { n: 0 };
  const name = oneLine(info.name, 60, hidden);
  // The file of a single bot gets its own answer: the owner picked the right kind of thing in the wrong place.
  if (file.kodebots === 'bot') return { problem: 'bot' };
  if (file.kodebots !== 'team' || !name || !Array.isArray(file.bots)) return { problem: 'shape' };
  // Only the number 1 is version 1. Anything else was written by a newer KodeBots or is damaged: it is not guessed.
  if (file.version !== 1) return { problem: 'version' };
  if (!file.bots.length) return { problem: 'empty' };
  const routinesRaw = Array.isArray(file.routines) ? file.routines : [];
  if (file.bots.length > TEAM_MAX.bots || routinesRaw.length > TEAM_MAX.routines) return { problem: 'many' };

  const bots: BotPart[] = [];
  /** Name as `foldName` writes it -> the name as the first bot of that name wrote it. */
  const written = new Map<string, string>();
  for (const entry of file.bots) {
    const one = record(entry);
    if (one.kodebots === 'bot' && one.version !== 1) return { problem: 'version' };
    const part = readBot(one);
    if (!part) return { problem: 'shape' };
    // Two bots of the same name in one file: a routine written for that name goes to the first.
    // The names stay as written here; `settle` gives each bot the name it will really have.
    if (!written.has(foldName(part.name))) written.set(foldName(part.name), part.name);
    bots.push(part);
  }

  const routines: TeamRoutine[] = [];
  for (const entry of routinesRaw) {
    const one = record(entry);
    const bot = written.get(foldName(nameLine(one.bot, 30)));
    const mine: Hidden = { n: 0 };
    // The schedule is read by the rules of the Routines screen. Whether it is on is not read at all.
    const shape = shapeRoutine({ name: oneLine(one.name, 60, mine), task: shown(one.task, 4000, mine), every: one.every, time: one.time, weekday: one.weekday, monthDay: one.monthDay });
    if (!bot || !shape.task || !shape.time) continue;
    hidden.n += mine.n;
    routines.push({ name: oneLine(shape.name, 60), bot, task: shape.task, every: shape.every, time: shape.time, weekday: shape.weekday, monthDay: shape.monthDay });
  }

  return {
    team: {
      name,
      kind: oneLine(info.kind, 80, hidden),
      icon: oneLine(info.icon, 8, hidden) || '👥',
      description: oneLine(info.description, 600, hidden),
      boss: written.get(foldName(nameLine(info.orchestrator, 30))) ?? '',
      bots,
      routines,
      hidden: hidden.n + bots.reduce((sum, b) => sum + b.hidden, 0),
    },
  };
}

/**
 * The instructions of a bot that got another name, with their title following it. Only a title that
 * is the old name changes; the rest of the text is the author's and is not searched. Cut and joined by position.
 */
function retitle(soul: string, was: string, name: string): string {
  const end = soul.indexOf('\n') < 0 ? soul.length : soul.indexOf('\n');
  const title = /^#\s+(.*?)\s*$/.exec(soul.slice(0, end));
  return title && foldName(title[1]) === foldName(was) ? `# ${name}${soul.slice(end)}` : soul;
}

/**
 * The team with the names its bots get in a company that already has bots of `names`. Every name
 * is decided here, in one pass, so a bot is numbered once ("Vendas 2", never "Vendas 2 2"): a name
 * already used by the company or by an earlier bot of the file gets the next number that nobody
 * has, counting the names written further down the file as taken.
 */
export function settle(team: Team, names: string[]): TeamView {
  const taken = new Set(names.map(foldName));
  const ahead = team.bots.map((b) => foldName(b.name));
  /** Name as written (folded) -> the final name of the first bot that wrote it. */
  const renamed = new Map<string, string>();
  const bots = team.bots.map((part, i) => {
    const key = foldName(part.name);
    const final = taken.has(key) ? freeName(part.name, new Set([...taken, ...ahead.slice(i + 1)])) : part.name;
    taken.add(foldName(final));
    if (!renamed.has(key)) renamed.set(key, final);
    return final === part.name ? { ...part, was: '' } : { ...part, name: final, soul: retitle(part.soul, part.name, final), was: part.name };
  });
  const now = (name: string) => renamed.get(foldName(name)) ?? '';
  return { ...team, boss: now(team.boss), bots, routines: team.routines.map((r) => ({ ...r, bot: now(r.bot) })).filter((r) => r.bot) };
}

/** One bot written the way a bot file is. The model is not in it: each owner keeps their own choice. */
const botEntry = (part: BotPart) => ({
  kodebots: 'bot',
  version: 1,
  bot: { name: part.name, role: part.role, color: part.color, shape: part.shape, helpers: part.helpers.map((hp) => ({ name: hp.name, description: hp.description, prompt: hp.prompt })) },
  soul: part.soul,
  proofs: part.proofs.map((c) => ({ ask: c.ask, expect: c.expect })),
  connections: [...part.connections],
});

/** A label inside a sentence about a credential: a name that itself looks like one is not repeated. */
const label = (name: string, short: (text: string) => boolean) => (findSecrets(name, { prose: true }).length || short(name) ? '•••' : name);

/**
 * Where in a bot file a credential seems to be, in the owner's words: the bot and the part of it,
 * never the value. The rules are the ones that keep credentials out of what git publishes, plus
 * what a person types ("senha: flor2024"), plus `short`, the stored credentials too short to mask.
 */
export function botPlaces(file: ReturnType<typeof botEntry>, short: (text: string) => boolean): string[] {
  const bot = label(file.bot.name, short);
  const hit = (text: string) => findSecrets(text, { prose: true }).length > 0 || short(text);
  const out: string[] = [];
  if (hit(`${file.bot.name}\n${file.bot.role}`)) out.push(t('{bot}: no nome ou na função', { bot }));
  const lines = [...new Set([...findSecrets(file.soul, { prose: true }).map((f) => f.line), ...file.soul.split('\n').flatMap((line, i) => (short(line) ? [i + 1] : []))])].sort((a, b) => a - b);
  if (lines.length) out.push(t('{bot}: nas instruções, linha {lines}', { bot, lines: lines.slice(0, 8).join(', ') }));
  for (const hp of file.bot.helpers) if (hit(`${hp.name}\n${hp.description}\n${hp.prompt}`)) out.push(t('{bot}: no ajudante {helper}', { bot, helper: label(hp.name, short) }));
  if (file.proofs.some((p) => hit(`${p.ask}\n${p.expect}`))) out.push(t('{bot}: nas provas', { bot }));
  return out;
}

/** The same for a whole team file: its own texts, each bot and each routine. */
function teamPlaces(file: ReturnType<typeof teamFile>, short: (text: string) => boolean): string[] {
  const hit = (text: string) => findSecrets(text, { prose: true }).length > 0 || short(text);
  const out: string[] = [];
  if (hit(`${file.team.name}\n${file.team.kind}\n${file.team.description}`)) out.push(t('no nome ou na descrição do time'));
  for (const bot of file.bots) out.push(...botPlaces(bot, short));
  for (const r of file.routines) if (hit(`${r.name}\n${r.task}`)) out.push(t('na rotina "{name}", de {bot}', { name: label(r.name, short), bot: label(r.bot, short) }));
  return out.slice(0, 30);
}

/** The team as a file. What it writes is all a team file may hold. */
export function teamFile(team: Team) {
  return {
    kodebots: 'team',
    version: 1,
    team: { name: team.name, kind: team.kind, icon: team.icon, description: team.description, orchestrator: team.boss },
    bots: team.bots.map(botEntry),
    routines: team.routines.map((r) => ({ name: r.name, bot: r.bot, task: r.task, every: r.every, time: r.time, weekday: r.weekday, monthDay: r.monthDay })),
  };
}

/**
 * Where the gallery is: beside the built server in the app, at the root of the repository while
 * developing. `serverDir` is the folder the automation scripts and the starter skills ship in.
 */
export function galleryDir(serverDir: string): string {
  const places = [path.join(serverDir, 'teams'), path.join(serverDir, '..', 'teams')];
  return places.find((dir) => existsSync(dir)) ?? places[0];
}

/** The languages a gallery team may be written in, the owner's first. */
const order = (locale: Locale) => [...new Set<string>([locale, 'en', 'pt', 'es'])];

/** True for a real file or folder of the gallery itself: a link to somewhere else is never followed. */
const own = async (target: string, kind: 'file' | 'folder') => fs.lstat(target).then((s) => !s.isSymbolicLink() && (kind === 'file' ? s.isFile() : s.isDirectory()), () => false);

/**
 * One team of the gallery, in the owner's language when the team has it and the app can read it.
 * A file of one language that is damaged does not hide the team: the next language is shown, English
 * first, and `log` is told which file was passed over. The id is checked before any path is built.
 */
async function galleryTeam(dir: string, id: string, locale: Locale, readBot: (file: Record<string, unknown>) => BotPart | null, log: (line: string) => void): Promise<Team | null> {
  if (!ID.test(id) || !(await own(path.join(dir, id), 'folder'))) return null;
  for (const lang of order(locale)) {
    const file = path.join(dir, id, `${lang}.json`);
    // Not written in this language: nothing to say.
    if (!(await own(file, 'file'))) continue;
    let why = 'too large';
    try {
      const text = await fs.readFile(file, 'utf8');
      if (text.length <= 1_000_000) {
        const read = readTeam(JSON.parse(text.replace(/^\uFEFF/, '')), readBot);
        if ('team' in read) return read.team;
        why = `not a team file (${read.problem})`;
      }
    } catch {
      why = 'not valid JSON, or could not be read';
    }
    log(`ready teams: teams/${id}/${lang}.json was passed over: ${why}`);
  }
  return null;
}

/** The ids of the gallery: the folders of the gallery folder itself, never a link to somewhere else. */
async function galleryIds(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory() && !e.isSymbolicLink() && ID.test(e.name)).map((e) => e.name).sort();
}

/** What the API lends to the teams: the bot-file code and the records a team touches. */
export interface TeamHost {
  /** The folder of the gallery. */
  gallery: string;
  locale(): Promise<Locale>;
  /** The reader of single bot files. */
  readBot(file: Record<string, unknown>): BotPart | null;
  /** The file `GET bots/:id/export` gives for this bot, before stored credentials are masked, or null when the bot does not exist. */
  botFile(id: string): Promise<Record<string, unknown> | null>;
  /** Creates one bot from what a bot file said, under an id nobody has. `taken` are the ids in use. */
  join(part: BotPart, taken: string[]): Promise<{ id: string; name: string; role: string }>;
  /** Takes back a bot that was just created: it goes to the trash like any excluded bot. `line` writes the diary entry from its name there. */
  remove(id: string, line: (kept: string) => string): Promise<void>;
  bots(): Promise<{ id: string; name: string }[]>;
  /** Id of the bot that coordinates the company today, or ''. */
  boss(): Promise<string>;
  /** True while who coordinates is the coordinator every company starts with, with its instructions as they came. */
  bossStarter(): Promise<boolean>;
  setBoss(id: string): Promise<void>;
  routines(): Promise<Routine[]>;
  saveRoutines(list: Routine[]): Promise<void>;
  diary(line: string): Promise<void>;
  /** A line for whoever looks after the installation (the app log), never for the owner's diary. */
  log(line: string): void;
  /** Hides a stored credential that someone typed into a text. */
  scrub<T>(value: T): T;
  /** True when the text holds a stored credential that is too short to be hidden without spoiling ordinary words. */
  shortSecret(text: string): boolean;
}

export interface TeamAnswer {
  status: number;
  body: unknown;
}

const refuse = (status: number, error: string): TeamAnswer => ({ status, body: { error } });

/** A name inside a line of the diary: what could close the quotes, or draw bold or code there, is left out. */
export const plain = (name: string) => name.replace(/["“”„«»*`[\]<>|\\]/g, '').replace(/\s+/g, ' ').trim() || '?';

function problemText(problem: TeamProblem): string {
  if (problem === 'version') return t('Este time foi salvo por uma versão mais nova do KodeBots, ou o arquivo está danificado. Atualize o KodeBots e tente de novo, ou peça o arquivo outra vez a quem mandou.');
  if (problem === 'bot') return t('Este arquivo é de um bot só, não de um time. Para trazê-lo, use "Importar um bot", na tela de Bots.');
  if (problem === 'empty') return t('Este arquivo de time não tem nenhum bot.');
  if (problem === 'many') return t('Este arquivo tem bots ou rotinas demais para ser um time. O máximo é de {bots} bots e {routines} rotinas.', { bots: TEAM_MAX.bots, routines: TEAM_MAX.routines });
  return t('Este arquivo não é um time do KodeBots. Escolha um arquivo exportado em Bots → Times prontos.');
}

/** The routes of the teams. Each answer is a status and a body, sent by the API like any other. */
export function teamDesk(host: TeamHost) {
  /** What the screen needs to show a team before it exists, and what today looks like. */
  async function view(team: Team) {
    const [bots, boss, bossStarter, routines] = await Promise.all([host.bots(), host.boss(), host.bossStarter(), host.routines()]);
    return {
      team: settle(team, bots.map((b) => b.name)),
      now: {
        /** Who coordinates the company today. */
        boss: bots.find((b) => b.id === boss)?.name ?? '',
        /** That coordinator is still the one the company started with, untouched: the owner never chose or wrote it. */
        bossStarter,
        /** How many more routines fit. */
        routineRoom: Math.max(0, MAX_ROUTINES - routines.length),
        /** False when the company would have more bots than the office holds. */
        fits: bots.length + team.bots.length <= COMPANY_MAX_BOTS,
      },
    };
  }

  /** Files already reported to the log: the gallery is read every time the screen opens. */
  const reported = new Set<string>();
  const logOnce = (line: string) => {
    if (reported.has(line)) return;
    reported.add(line);
    host.log(line);
  };

  async function fromGallery(id: string): Promise<Team | null> {
    return galleryTeam(host.gallery, id, await host.locale(), host.readBot, logOnce);
  }

  async function list(): Promise<TeamAnswer> {
    const out: { id: string; name: string; kind: string; icon: string; description: string; bots: { name: string; role: string; color: string; shape: string }[]; routines: number }[] = [];
    for (const id of await galleryIds(host.gallery)) {
      const team = await fromGallery(id);
      // A file of the gallery passes through the same reader as a file from anyone: one that fails is left out.
      if (team) out.push({ id, name: team.name, kind: team.kind, icon: team.icon, description: team.description, bots: team.bots.map((b) => ({ name: b.name, role: b.role, color: b.color, shape: b.shape })), routines: team.routines.length });
    }
    const tag = { pt: 'pt-BR', en: 'en', es: 'es' }[await host.locale()];
    return { status: 200, body: out.sort((a, b) => a.name.localeCompare(b.name, tag)) };
  }

  async function install(body: Record<string, unknown>): Promise<TeamAnswer> {
    const fromApp = typeof body.gallery === 'string';
    let team: Team;
    if (fromApp) {
      const found = await fromGallery(String(body.gallery));
      if (!found) return refuse(404, t('Esse time não está mais na galeria.'));
      team = found;
    } else {
      const read = readTeam(body.file, host.readBot);
      if ('problem' in read) return refuse(400, problemText(read.problem));
      team = read.team;
    }
    const existing = await host.bots();
    if (existing.length + team.bots.length > COMPANY_MAX_BOTS) return refuse(400, t('Com este time a empresa passaria de {n} bots, que é o máximo. Exclua os bots que você não usa e tente de novo.', { n: COMPANY_MAX_BOTS }));
    const plan = settle(team, existing.map((b) => b.name));

    // A team comes whole or does not come: when anything fails in the middle, what was created is taken back.
    const ids = existing.map((b) => b.id);
    const made: { id: string; name: string; role: string }[] = [];
    const idOf = (name: string) => made[plan.bots.findIndex((b) => b.name === name)]?.id ?? '';
    const fresh: Routine[] = [];
    const bossBefore = await host.boss();
    let boss = '';
    let routinesSaved = false;
    try {
      // Every bot enters by the door of a single bot file: no connection, the default autonomy, an id of its own.
      for (const { was: _was, ...part } of plan.bots) {
        const bot = await host.join(part, ids);
        ids.push(bot.id);
        made.push(bot);
      }

      // The routines arrive turned off, whatever the file says: nothing runs or spends until the owner turns one on.
      const list = await host.routines();
      const room = Math.max(0, MAX_ROUTINES - list.length);
      const now = Date.now();
      for (const r of plan.routines.slice(0, room)) {
        const bot = idOf(r.bot);
        if (bot) fresh.push({ id: 'ro' + randomUUID().slice(0, 10), name: r.name, bot, task: r.task, project: '', every: r.every, time: r.time, weekday: r.weekday, monthDay: r.monthDay, on: false, catchUp: true, since: now, claimed: 0, last: null });
      }

      // The diary is told before the routines are written: bots never exist without the line that says where they came from.
      const names = made.map((b) => plain(b.name)).join(', ');
      await host.diary(
        fromApp
          ? t('**dono** instalou o time pronto "{name}". Bots criados, sem conexões e com a autonomia padrão: {bots}. Rotinas criadas, todas desligadas: {n}', { name: plain(team.name), bots: names, n: fresh.length })
          : t('**dono** importou o time "{name}" de um arquivo. Bots criados, sem conexões e com a autonomia padrão: {bots}. Rotinas criadas, todas desligadas: {n}', { name: plain(team.name), bots: names, n: fresh.length }),
      );
      if (fresh.length) {
        routinesSaved = true;
        await host.saveRoutines([...list, ...fresh]);
      }
      // Who coordinates the company is the owner's choice on the screen, never something the file decides.
      if (body.boss === true && idOf(plan.boss)) {
        boss = idOf(plan.boss);
        await host.setBoss(boss);
        await host.diary(t('**dono** escolheu {bot}, do time "{name}", para coordenar a empresa', { bot: plain(plan.boss), name: plain(team.name) }));
      }
    } catch {
      // Each step of the way back is tried on its own: one that fails does not stop the others.
      const quiet = (step: () => Promise<unknown>) => step().catch(() => undefined);
      if (boss) await quiet(() => host.setBoss(bossBefore));
      if (routinesSaved) await quiet(async () => host.saveRoutines((await host.routines()).filter((r) => !fresh.some((f) => f.id === r.id))));
      for (const bot of [...made].reverse()) {
        await quiet(() => host.remove(bot.id, (kept) => t('a instalação do time "{name}" não terminou e foi desfeita: o bot {bot} foi para a lixeira (trash/{file})', { name: plain(team.name), bot: plain(bot.name), file: kept })));
      }
      if (!made.length) await quiet(() => host.diary(t('a instalação do time "{name}" não terminou e nada dele ficou na empresa', { name: plain(team.name) })));
      return refuse(500, t('O time não pôde ser instalado agora, e o que chegou a ser criado foi desfeito: os bots dele foram para a lixeira e nenhuma rotina ficou. Feche os programas que estejam usando a pasta de dados e tente de novo.'));
    }
    return { status: 200, body: { name: team.name, bots: made, routines: fresh.length, routinesLeft: plan.routines.length - fresh.length, boss, connections: [...new Set(plan.bots.flatMap((b) => b.connections))] } };
  }

  async function save(body: Record<string, unknown>): Promise<TeamAnswer> {
    const name = oneLine(body.name, 60);
    if (!name) return refuse(400, t('Dê um nome ao time antes de exportar.'));
    const chosen = [...new Set((Array.isArray(body.bots) ? body.bots : []).filter((b): b is string => typeof b === 'string'))];
    if (!chosen.length) return refuse(400, t('Escolha pelo menos um bot para o time.'));
    if (chosen.length > TEAM_MAX.bots) return refuse(400, t('Um time tem no máximo {n} bots. Desmarque alguns e tente de novo.', { n: TEAM_MAX.bots }));
    const parts: BotPart[] = [];
    /** The instructions of each bot before any cut, to say when one was cut. */
    const souls: unknown[] = [];
    const taken = new Set<string>();
    /** Bot id -> the name it has in the file. */
    const nameOf = new Map<string, string>();
    for (const id of chosen) {
      const file = await host.botFile(id);
      const part = file ? host.readBot(file) : null;
      if (!part) return refuse(404, t('bot não encontrado'));
      souls.push(file?.soul);
      const final = freeName(part.name, taken);
      taken.add(foldName(final));
      nameOf.set(id, final);
      parts.push({ ...part, name: final });
    }
    // Only when and what: whether a routine is on, its project and how its last run went stay here.
    const mine = body.routines === false ? [] : (await host.routines()).filter((r) => nameOf.has(r.bot));
    const routines = mine.slice(0, TEAM_MAX.routines).map((r) => ({ name: r.name, bot: nameOf.get(r.bot)!, task: r.task, every: r.every, time: r.time, weekday: r.weekday, monthDay: r.monthDay }));
    const draft = teamFile({ name, kind: oneLine(body.kind, 80), icon: oneLine(body.icon, 8) || '👥', description: oneLine(body.description, 600), boss: nameOf.get(await host.boss()) ?? '', bots: parts, routines, hidden: 0 });
    // What leaves is what the reader of team files accepts, so a file made here always comes back in.
    const read = readTeam(draft, host.readBot);
    if ('problem' in read) return refuse(400, problemText(read.problem));
    // A credential someone typed into instructions or into a routine does not leave in the file.
    const before = teamFile(read.team);
    const file = host.scrub(before);
    // What the masking above cannot know is shown to the owner before the file exists: they fix it, or say it is not a credential.
    const places = teamPlaces(file, host.shortSecret);
    if (places.length && body.sure !== true) return { status: 200, body: { places } };
    // Nothing is left out or cut without a word.
    const size = (text: unknown) => [...shown(text, 10_000_000)].length;
    const left = {
      /** Routines of these bots that are not in the file. */
      routines: mine.length - file.routines.length,
      /** Routines whose task lost its end. */
      tasksCut: routines.filter((r) => size(r.task) > 4000).map((r) => r.name),
      /** Bots whose instructions lost their end. */
      soulsCut: parts.filter((_, i) => size(souls[i]) > 60_000).map((p) => p.name),
      /** A stored credential was found in a text and replaced by •••. */
      masked: JSON.stringify(file) !== JSON.stringify(before),
    };
    return { status: 200, body: { file, left: host.scrub(left) } };
  }

  return {
    async answer(route: string, id: string, body: Record<string, unknown>): Promise<TeamAnswer> {
      if (route === 'GET teams') return list();
      if (route === 'GET teams/:id') {
        const team = await fromGallery(id);
        return team ? { status: 200, body: { id, ...(await view(team)) } } : refuse(404, t('Esse time não está mais na galeria.'));
      }
      if (route === 'POST team-check') {
        // Reads a file and says what it would create. Nothing is written.
        const read = readTeam(body.file, host.readBot);
        return 'problem' in read ? refuse(400, problemText(read.problem)) : { status: 200, body: await view(read.team) };
      }
      if (route === 'POST team-import') return install(body);
      if (route === 'POST team-export') return save(body);
      return refuse(404, t('rota não encontrada'));
    },
  };
}
