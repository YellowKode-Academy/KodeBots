export type Mode = 'dontAsk' | 'acceptEdits' | 'plan' | 'auto' | 'bypassPermissions';
export type Shape = 'blob' | 'squircle' | 'hex';
import type { Locale } from '../shared/i18n';
import { t } from './i18n';
import type { CustomHook, Flag, McpPerm, Tri } from '../shared/build';

export type { CustomHook, Flag, McpPerm, Tri };

export interface Helper {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

/** A bot as a file to hand to someone else: who it is and how it works, never what it may do. */
export interface BotFile {
  kodebots: 'bot';
  version: number;
  bot: { name: string; role: string; color: string; shape: string; model: string; helpers: { name: string; description: string; prompt: string }[] };
  soul: string;
  proofs: { ask: string; expect: string }[];
  /** Names of the connections it used where it came from, for the next owner to know. */
  connections: string[];
}

export interface BotRec {
  id: string;
  name: string;
  role: string;
  color: string;
  shape: Shape;
  mode: Mode | 'inherit';
  model: string;
  mcps: string[];
  helpers: Helper[];
  soul?: string;
  /** What the bot learned and the adversary (or the owner) approved. */
  memory?: string;
  dir?: string;
  /** The instructions in the bot's folder are not the text the owner saved; `soulFound` is what is there. */
  soulPending?: boolean;
  soulFound?: string;
}

export interface McpRec {
  id: string;
  name: string;
  label: string;
  icon: string;
  type: 'stdio' | 'http' | 'sse';
  command: string;
  url: string;
  auth: 'none' | 'token' | 'oauth';
  secretKeys: string[];
  tools: McpTool[];
  /** Only in the answer to a save: the stored credentials were erased because the address or command changed. */
  secretsDropped?: boolean;
  /** The stored credentials cannot be opened on this computer and must be typed again. */
  locked?: boolean;
}

export interface McpTool {
  name: string;
  description: string;
  readOnly: boolean;
}

export interface Settings {
  permissionMode: Mode;
  model: string;
  dailyBudget: number;
  orchestrator: string;
  botBudgets?: Record<string, number>;
  tools: Record<string, Tri>;
  mcp: Record<string, McpPerm>;
  recipes: Record<string, boolean>;
  protect: string[];
  customHooks: CustomHook[];
  allow: string[];
  deny: string[];
  flags: Record<string, Flag>;
  effort: string;
  baseSettings: Record<string, unknown>;
  recall: boolean;
  autoJudge: boolean;
  autoApprove: boolean;
  locale: Locale;
  language: string;
  taskCap: number;
  /** Requests of the bots can be answered from a phone on the home network. */
  phone?: boolean;
  /** The phone page can also ask a bot for a task. Changed only through `setPhoneTasks`. */
  phoneTasks?: boolean;
}

export interface NoteInfo {
  path: string;
  title: string;
  folder: string;
  modified: number;
  size: number;
}

export interface Note {
  path: string;
  title: string;
  text: string;
  modified: number;
  backlinks: { path: string; title: string; excerpt: string }[];
}

export interface Notice {
  id: string;
  level: 'info' | 'warn';
  icon: string;
  title: string;
  text: string;
  action?: { label: string; view?: string; arg?: string; copy?: string; url?: string };
}

export interface RecallTest {
  queries: number;
  chunks: number;
  notes: number;
  recall: Record<string, number>;
  mrr: number;
  precision: number;
  misses: string[];
}

export interface Project {
  id: string;
  name: string;
  summary: string;
  created: number;
  proposal?: string;
  files?: BotFile[];
  dir?: string;
}

export type StudioTarget = 'speak' | 'transcribe' | 'vision';
export interface StudioAbility {
  ready: boolean;
  /** What to ask the studio to prepare; null when there is nothing to download for it. */
  setup: StudioTarget | null;
  /** uv, ffmpeg, ollama, ollama_not_running, ollama_remote, packages, model. */
  missing: string[];
  downloadBytes: number;
  items?: { remaining?: number }[];
}
export interface StudioStatus {
  ok: boolean;
  programs: Record<string, { found: boolean; running: boolean }>;
  abilities: Record<string, StudioAbility>;
}
export interface StudioEvent {
  step: string;
  done: number;
  total: number;
  ok?: boolean;
  error?: string;
  failed?: string[];
}

export interface State {
  claude: { found: boolean; path: string; version: string };
  home: string;
  vault: string;
  settings: Settings;
  company: string;
  /** The company note was changed outside the app; the bots still follow the text the owner last saved. */
  companyPending?: boolean;
  hooksDir: string;
  claudeTools: string[];
  skills: SkillInfo[];
  /** Bots with a task running right now. */
  busy: string[];
  /** True in the installed app, where the owner closes KodeBots from the screen. */
  canClose?: boolean;
  bots: BotRec[];
  mcps: McpRec[];
  /** The vault of the connections' credentials: `ok` is false when this computer cannot open it. */
  keyring?: { ok: boolean; kind: string };
  projects: Project[];
  usage: { tokens: number };
}

export type Every = 'day' | 'weekdays' | 'week' | 'month';
/** Work that repeats by itself, as the server keeps it and tells it. */
export interface RoutineRec {
  id: string;
  name: string;
  bot: string;
  task: string;
  project: string;
  every: Every;
  /** "HH:MM" on this computer's clock. */
  time: string;
  /** 0 is Sunday. */
  weekday: number;
  monthDay: number;
  on: boolean;
  catchUp: boolean;
  last: { at: number; ok: boolean; session: string; summary: string; waiting: boolean } | null;
  /** The next moment it works, or 0 while it is off. */
  next: number;
  /** Its moment came and no window took it yet. */
  due: boolean;
  botGone: boolean;
}
export type RoutineInput = Pick<RoutineRec, 'name' | 'bot' | 'task' | 'project' | 'every' | 'time' | 'weekday' | 'monthDay' | 'on' | 'catchUp'>;

/** Something a bot asked the owner, kept by the server until it is answered and carried out. */
export interface OwnerRequest {
  id: string;
  kind: 'access' | 'help';
  bot: string;
  botName: string;
  title: string;
  detail: string;
  yes: string;
  no: string;
  created: number;
  answer: '' | 'yes' | 'no';
  via: '' | 'screen' | 'phone';
  what: string;
  label: string;
  resumes: { session: string; taskId: string }[];
  /** An access that is answered only at the computer. */
  computer?: boolean;
  /** Only on a request raised by a task from the phone: that task as it was asked there. */
  asked?: string;
}

/** A task asked from the phone, as the window that runs it needs it. */
export interface PhoneAsk {
  id: string;
  bot: string;
  task: string;
}

export interface PhoneStatus {
  on: boolean;
  running: boolean;
  /** Address to open on the phone; empty when the computer is on no home network. */
  url: string;
  /** Rows of the QR code of that address, '1' for a dark square. */
  qr: string[];
}

export interface TrashEntry {
  name: string;
  at: number;
  kind: 'bot' | 'project' | 'note' | 'session' | 'task' | 'connection' | 'routine' | 'other';
  label: string;
  origin?: string;
  restorable: boolean;
}

export interface GoldenCase {
  id?: string;
  ask: string;
  expect: string;
}
export interface GoldenRun {
  at: number;
  soul: string;
  passed: number;
  total: number;
  tokens: number;
  results: { id: string; ok: boolean; why: string; answer: string }[];
}
export interface Golden {
  cases: Required<GoldenCase>[];
  runs: GoldenRun[];
  /** Mark of the instructions as they are now. */
  soul: string;
}
export type GoldenEvent =
  | { t: 'case'; id: string; n: number; total: number }
  | { t: 'result'; id: string; ok: boolean; why: string; answer: string }
  | { t: 'note'; text: string }
  | { t: 'done'; passed: number; total: number; tokens: number };

export interface MeaningStatus {
  local: boolean;
  running: boolean;
  installed: boolean;
  ready: boolean;
  pieces: number;
  indexed: number;
  downloadBytes: number;
}
export interface MeaningEvent {
  step: 'model' | 'index' | 'done';
  done: number;
  total: number;
  ok?: boolean;
  error?: string;
}

export interface UsageReport {
  bots: Record<string, { today: number; week: number; month: number; cost: number; runs: number; tools: Record<string, number> }>;
  days: Record<string, { tokens: number; cost: number }>;
  tools: Record<string, number>;
  models?: Record<string, { tokens: number; cost: number; runs: number; ms: number; failed: number }>;
}

export interface SkillInfo {
  name: string;
  description: string;
  kind: 'skill' | 'comando';
  source: string;
}

export type TaskStatus = 'todo' | 'doing' | 'blocked' | 'review' | 'done';
export interface Task {
  id: string;
  title: string;
  detail: string;
  status: TaskStatus;
  bot: string;
  sessionId: string;
  note: string;
  check?: string;
  due?: string;
  /** File the task must leave in the project folder, when it has one. */
  file?: string;
  created: number;
  updated: number;
}

export interface Draft {
  name: string;
  role: string;
  summary: string;
  rules: string[];
  skills: string[];
  helpers: Helper[];
  soul: string;
  tokens: number;
}

export interface ProjectDraft {
  name: string;
  summary: string;
  proposal: string;
}

export interface BotFile {
  path: string;
  size: number;
  modified: number;
}

export interface Step {
  bot: string;
  kind: 'say' | 'tool' | 'handoff' | 'report' | 'note';
  text: string;
}

export interface Turn {
  at: number;
  task: string;
  steps: Step[];
  result: string;
  ok: boolean;
  tokens: number;
}

export interface SessionInfo {
  id: string;
  botId: string;
  botName: string;
  projectId: string;
  title: string;
  created: number;
  updated: number;
  tokens: number;
  team: boolean;
  note: string;
  turns: number;
  last: string;
  /** The conversation began as a task asked from the phone. */
  phone?: boolean;
}

export type Session = Omit<SessionInfo, 'turns' | 'last'> & { turns: Turn[] };

export interface MachineTool {
  id: string;
  label: string;
  why: string;
  url?: string;
  found: boolean;
}

export type RunEvent =
  | { t: 'session'; id: string; team: boolean; project: string; phone?: boolean }
  | { t: 'start'; bot: string; mode: Mode }
  | { t: 'init'; bot: string; model: string }
  | { t: 'say'; bot: string; text: string }
  | { t: 'tool'; bot: string; name: string; detail: string }
  | { t: 'helper'; bot: string; name: string; on: boolean; detail?: string }
  | { t: 'handoff'; from: string; to: string; task: string }
  | { t: 'report'; from: string; to: string; text: string; ok: boolean }
  | { t: 'botdone'; bot: string; ok: boolean; tokens: number; denials: number; denied?: string[] }
  | { t: 'clone'; bot: string; n: number; on: boolean; task?: string; ok?: boolean }
  | { t: 'learned'; bot: string; kept: string[]; dropped: { lesson: string; why: string }[] }
  | { t: 'needhelp'; bot: string; reason: string; todo: string }
  | { t: 'route'; bot: string; model: string; why: string }
  | { t: 'recall'; bot: string; sources: string[] }
  | { t: 'judged'; bot: string; ok: boolean; why: string }
  | { t: 'note'; text: string }
  | { t: 'done'; bot: string; ok: boolean; result: string; tokens: number; denials: number; denied?: string[] }
  | { t: 'error'; message: string };

export async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? t('erro {status}', { status: res.status }));
  return data;
}

/** Like call, but the listed status codes come back as data instead of throwing. */
async function callLoose<T>(method: string, path: string, body: unknown, accept: number[]): Promise<T> {
  const res = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !accept.includes(res.status)) throw new Error(data.error ?? t('erro {status}', { status: res.status }));
  return data;
}

export interface McpInput {
  id?: string;
  name: string;
  label?: string;
  icon?: string;
  type: McpRec['type'];
  command?: string;
  url?: string;
  auth?: McpRec['auth'];
  secrets?: Record<string, string>;
  secretsText?: string;
  bots?: string[];
}

export const api = {
  state: () => call<State>('GET', 'state'),
  tools: () => call<MachineTool[]>('GET', 'tools'),
  usage: () => call<UsageReport>('GET', 'usage'),
  diary: () => call<{ text: string }>('GET', 'diary'),
  notices: () => call<Notice[]>('GET', 'notices'),
  notes: () => call<NoteInfo[]>('GET', 'notes'),
  note: (path: string) => call<Note>('GET', `note?path=${encodeURIComponent(path)}`),
  saveNote: (body: { path: string; text: string; base?: number; force?: boolean }) => callLoose<{ ok?: boolean; conflict?: boolean; modified?: number }>('PUT', 'note', body, [409]),
  createNote: (body: { title: string; folder?: string; text?: string }) => call<{ path: string }>('POST', 'notes', body),
  deleteNote: (path: string) => call<{ ok: boolean }>('DELETE', `note?path=${encodeURIComponent(path)}`),
  searchNotes: (q: string) => call<{ source: string; title: string; text: string; score: number; by?: 'words' | 'meaning' | 'both' }[]>('GET', `recall?q=${encodeURIComponent(q)}`),
  /** Changes the name of a note; the links to it in the other notes follow. */
  renameNote: (path: string, title: string) => call<{ path: string; links: number }>('POST', 'note-rename', { path, title }),
  trash: () => call<TrashEntry[]>('GET', 'trash'),
  restoreTrash: (name: string) => call<{ ok: boolean; label: string; view?: string; arg?: string }>('POST', 'trash', { name }),
  routines: () => call<RoutineRec[]>('GET', 'routines'),
  createRoutine: (body: RoutineInput) => call<RoutineRec>('POST', 'routines', body),
  updateRoutine: (id: string, body: Partial<RoutineInput>) => call<RoutineRec>('PUT', `routines/${id}`, body),
  deleteRoutine: (id: string) => call<{ ok: boolean }>('DELETE', `routines/${id}`),
  /** Takes the moment of a routine that is due. Only one window gets `taken`. */
  claimRoutine: (id: string) => call<{ taken: boolean; routine?: RoutineRec }>('POST', `routines/${id}/claim`, {}),
  requests: () => call<OwnerRequest[]>('GET', 'requests'),
  askOwner: (body: { kind: 'access' | 'help'; bot: string; title: string; detail: string; yes?: string; no?: string; what?: string; label?: string; session?: string; taskId?: string }) => call<OwnerRequest>('POST', 'requests', body),
  answerRequest: (id: string, yes: boolean) => call<{ ok: boolean }>('POST', `requests/${id}`, { yes }),
  /** Takes an answered request away to carry it out. Only one page gets `taken`. */
  takeRequest: (id: string) => call<{ taken: boolean; request: OwnerRequest | null }>('DELETE', `requests/${id}`),
  /** Closes the installed app. Refused with the list of busy bots unless `force` is given. */
  quit: (force = false) => call<{ ok: boolean }>('POST', 'quit', { force }),
  phone: () => call<PhoneStatus>('GET', 'phone'),
  /** A new secret address for the phone page; the old one stops working. */
  rotatePhone: () => call<PhoneStatus>('POST', 'phone', {}),
  /** Lets the phone page ask the bots for tasks, or stops it. Its own call: saving the settings never turns it on. */
  setPhoneTasks: (on: boolean) => call<{ on: boolean }>('PUT', 'phone-tasks', { on }),
  /** The tasks asked from the phone that wait for a window. Reading them is also how the phone knows a window is open. */
  phoneTasks: () => call<{ on: boolean; waiting: PhoneAsk[] }>('GET', 'phone-tasks'),
  /** Takes a task asked from the phone. Only one window gets `taken`. */
  claimPhoneTask: (id: string) => call<{ taken: boolean; task?: PhoneAsk }>('POST', `phone-tasks/${id}/claim`, {}),
  /** Starts the credential vault again when this computer cannot open the old one. */
  resetKeyring: () => call<{ ok: boolean }>('POST', 'keyring', {}),
  /** The owner's decision about a bot's instructions that changed outside the app. */
  decideSoul: (id: string, action: 'approve' | 'restore') => call<{ ok: boolean; soul: string }>('POST', `bots/${id}/soul`, { action }),
  golden: (id: string) => call<Golden>('GET', `bots/${id}/golden`),
  saveGolden: (id: string, cases: GoldenCase[]) => call<Golden>('PUT', `bots/${id}/golden`, { cases }),
  draftGolden: (id: string, signal?: AbortSignal) => call<{ cases: GoldenCase[] }>('POST', 'draft', { kind: 'golden', description: id }, signal),
  runGolden: (id: string, onEvent: (ev: GoldenEvent) => void, signal?: AbortSignal) => stream<GoldenEvent>(`bots/${id}/golden`, {}, onEvent, signal),
  meaning: () => call<MeaningStatus>('GET', 'meaning'),
  prepareMeaning: (onEvent: (ev: MeaningEvent) => void, signal?: AbortSignal) => stream<MeaningEvent>('meaning', {}, onEvent, signal),
  recallTest: () => call<RecallTest>('GET', 'recall-test'),
  bot: (id: string) => call<BotRec>('GET', `bots/${id}`),
  createBot: (bot: Partial<BotRec>) => call<BotRec>('POST', 'bots', bot),
  updateBot: (bot: BotRec) => call<BotRec>('PUT', `bots/${bot.id}`, bot),
  deleteBot: (id: string) => call<{ ok: boolean }>('DELETE', `bots/${id}`),
  exportBot: (id: string) => call<BotFile>('GET', `bots/${id}/export`),
  /** Where a credential seems to be in the file this bot would be saved as. */
  exportBotPlaces: (id: string) => call<{ places: string[] }>('GET', `bots/${id}/export?places=1`),
  importBot: (file: unknown) => call<BotRec & { hidden?: number }>('POST', 'bot-import', { file }),
  files: (id: string) => call<BotFile[]>('GET', `bots/${id}/files`),
  fileUrl: (kind: 'bots' | 'projects', id: string, path: string) => `/api/${kind}/${id}/file?path=${encodeURIComponent(path)}`,
  draft: (description: string, signal?: AbortSignal) => call<Draft>('POST', 'draft', { description }, signal),
  draftProject: (description: string, signal?: AbortSignal) => call<ProjectDraft>('POST', 'draft', { kind: 'project', description }, signal),
  saveSettings: (s: Partial<Settings> & { company?: string }) => call<Settings>('PUT', 'settings', s),
  saveMcp: (m: McpInput) => call<McpRec>('POST', 'mcps', m),
  deleteMcp: (id: string) => call<{ ok: boolean }>('DELETE', `mcps/${id}`),
  loginMcp: (id: string) => call<{ ok: boolean }>('POST', `mcps/${id}/login`, {}),
  discoverTools: (id: string) => call<McpRec>('POST', `mcps/${id}/tools`, {}),
  project: (id: string) => call<Project>('GET', `projects/${id}`),
  createProject: (p: { name: string; summary?: string; proposal?: string }) => call<Project>('POST', 'projects', p),
  updateProject: (id: string, p: { name?: string; summary?: string; proposal?: string }) => call<Project>('PUT', `projects/${id}`, p),
  deleteProject: (id: string) => call<{ ok: boolean }>('DELETE', `projects/${id}`),
  tasks: (id: string) => call<Task[]>('GET', `projects/${id}/tasks`),
  saveTasks: (id: string, body: Partial<Task> | { tasks: Partial<Task>[] } | { remove: string }) => call<Task[]>('POST', `projects/${id}/tasks`, body),
  draftTasks: (description: string) => call<{ tasks: { title: string; detail: string; bot: string; file?: string }[] }>('POST', 'draft', { kind: 'tasks', description }),
  sessions: () => call<SessionInfo[]>('GET', 'sessions'),
  session: (id: string) => call<Session>('GET', `sessions/${id}`),
  deleteSession: (id: string) => call<{ ok: boolean }>('DELETE', `sessions/${id}`),
  /** The owner's decision about a company note that changed outside the app. */
  company: (action: 'approve' | 'restore') => call<{ ok: boolean; company: string; companyPending: boolean }>('POST', 'company', { action }),
  open: (kind: 'bot' | 'project' | 'vault' | 'home' | 'trash', id = '') => call<{ ok: boolean }>('POST', 'open', { kind, id }),

  /** Runs a task, calling onEvent for each streamed event. */
  run: (input: { bot: string; task: string; project?: string; session?: string; taskId?: string; routine?: string; phoneTask?: string; answered?: boolean }, onEvent: (ev: RunEvent) => void, signal: AbortSignal) => stream<RunEvent>('run', input, onEvent, signal),

  /** What the local studio can do now and what each ability still needs. */
  studio: () => call<StudioStatus>('GET', 'studio'),
  /** Downloads what one ability of the local studio needs, calling onEvent as it advances. */
  prepareStudio: (target: StudioTarget, onEvent: (ev: StudioEvent) => void, signal?: AbortSignal) => stream<StudioEvent>('studio', { target }, onEvent, signal),
};

/** Sends a request whose answer arrives little by little, one JSON value per line. */
async function stream<E>(path: string, body: unknown, onEvent: (ev: E) => void, signal?: AbortSignal) {
  const res = await fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? t('erro {status}', { status: res.status }));
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as E);
    }
  }
}
