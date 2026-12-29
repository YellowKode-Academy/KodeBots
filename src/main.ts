// First import: the language must be known before any other file builds its texts.
import { applyStatic, getLocale, sourceOf, storeLocale, t } from './i18n';
import { pickForWindow } from '../shared/phone-pick';
import { played } from './hidden';
import { cardWords } from './phone-words';
import { openModes } from './modes';
import { openTeams, stillStarting } from './pages-teams';
import { maybeStartTour, startTour } from './tour';
import '@fontsource-variable/nunito';
import './style.css';
import { api, type McpRec, type OwnerRequest, type RunEvent, type State } from './api';
import type { Mood } from './bot';
import { CATALOG, EXTRA_TOOLS, MODE_INFO, TOOL_GROUPS } from './catalog';
import { attachComposer, type PickItem } from './compose';
import { h, leave, sleep, toast } from './dom';
import type { Notice } from './api';
import { Life } from './life';
import { botsPage, editBot, newBotPage, type Ctx } from './pages';
import { mcpsPage } from './pages-mcps';
import { autoOutcome, settingsPage } from './pages-settings';
import { usagePage } from './pages-usage';
import { notesPage } from './pages-notes';
import { historyPage, newProjectPage, projectPage, projectsPage, sessionPage } from './pages-work';
import { routinesPage } from './pages-routines';
import { runDemo, type Director } from './sim';
import { Stage } from './stage';
import { OfficeUI } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

applyStatic();

const stage = new Stage($<HTMLCanvasElement>('canvas'), $('stage'));
const ui = new OfficeUI(stage);
const office = $('office');
const page = $('page');
const askBot = $<HTMLSelectElement>('ask-bot');
const askProject = $<HTMLSelectElement>('ask-project');
const askInput = $<HTMLTextAreaElement>('ask-input');
const askBtn = $<HTMLButtonElement>('ask-btn');
const askContext = $('ask-context');
const demoBtn = $<HTMLButtonElement>('demo-btn');
// The game is a page of its own, opened by a plain link: this only tells it the language of the app.
$<HTMLAnchorElement>('game-door').href = '/game/index.html?lang=' + getLocale();
const botCard = $('bot-card');
const onboard = $<HTMLDialogElement>('onboard');
const life = new Life(stage, () => !office.hidden && !document.hidden);

let state: State;
/** Tasks running now, by the bot that received them. Different bots work at the same time. */
const jobs = new Map<string, AbortController>();
/** Tasks waiting for a bot that is still busy. */
const waiting: { bot: string; task: string; opts: JobOpts; done: (ok: boolean) => void }[] = [];
let demoOn = false;
interface JobOpts {
  project?: string;
  taskId?: string;
  session?: string;
  /** The routine this task is a run of: it starts a conversation of its own and reports back to the routine. */
  routine?: string;
  /** The task asked from the phone this is the run of: it starts a conversation of its own and the phone is told how it went. */
  phoneTask?: string;
  /** This run carries out the owner's yes to a request. A task from the phone that waited for that answer follows it. */
  answered?: boolean;
}
/** Conversation the next task continues, if any. */
let current: { id: string; bot: string; title: string } | null = null;
let firstLoad = true;

const EXAMPLES = [t('Pesquise 3 concorrentes e compare os preços'), t('Escreva um post de promoção para o Instagram')];

// ---------- state and navigation ----------

const ctx: Ctx = {
  get state() {
    return state;
  },
  reload,
  go,
  work(opts) {
    go('office');
    if (opts.bot && state.bots.some((b) => b.id === opts.bot)) askBot.value = opts.bot;
    if (opts.project) askProject.value = opts.project;
    current = opts.session ? { ...opts.session, bot: askBot.value } : null;
    drawContext();
    if (opts.text) {
      askInput.value = opts.text;
      composer.resize();
    }
    askInput.focus();
    askInput.setSelectionRange(askInput.value.length, askInput.value.length);
  },
  delegate: (o) => delegate(o.bot, o.task, { project: o.project, taskId: o.taskId, routine: o.routine }),
  queued: (taskId) => waiting.some((q) => q.opts.taskId === taskId),
};

let lastBoss = '';

async function reload() {
  state = await api.state();
  // A catalog connection keeps the name of the language it was connected in: show it in today's language.
  for (const m of state.mcps) {
    const item = CATALOG.find((c) => c.id === m.name);
    const source = sourceOf(m.label);
    if (item && source && source === sourceOf(item.label)) m.label = item.label;
  }
  stage.setBots(state.bots);
  for (const [id, bot] of stage.bots) bot.crown = id === state.settings.orchestrator;
  ui.syncBots();
  ui.setBudget(state.usage.tokens, state.settings.dailyBudget);

  const keepBot = askBot.value;
  const boss = state.settings.orchestrator;
  askBot.replaceChildren(...state.bots.map((b) => h('option', { value: b.id }, b.id === boss ? t('👑 {name} (equipe)', { name: b.name }) : b.name)));
  if (boss && boss !== lastBoss) askBot.value = boss;
  else if (state.bots.some((b) => b.id === keepBot) && !firstLoad) askBot.value = keepBot;
  else if (boss) askBot.value = boss;
  lastBoss = boss;
  firstLoad = false;

  const keepProject = askProject.value;
  askProject.replaceChildren(h('option', { value: '' }, t('Sem projeto')), ...state.projects.map((p) => h('option', { value: p.id }, `📁 ${p.name}`)));
  if (state.projects.some((p) => p.id === keepProject)) askProject.value = keepProject;
  askProject.hidden = !state.projects.length;

  const pill = $('cc-status');
  pill.classList.toggle('missing', !state.claude.found);
  $('cc-text').textContent = state.claude.found ? `Claude Code ${state.claude.version.split(' ')[0]}` : t('Claude Code não encontrado');
  // Opened by its icon, KodeBots has no window of its own to close: the way out stays in sight.
  $('quit').hidden = !state.canClose;
  drawContext();
}

const TABS: Record<string, string> = { bot: 'bots', new: 'bots', project: 'projects', 'new-project': 'projects', session: 'history' };

function go(view: string, arg?: string, record = true) {
  if (leave.dirty?.() && !confirm(t('Você mudou coisas nesta tela e ainda não salvou. Sair mesmo assim e perder as mudanças?'))) return;
  leave.dirty = null;
  const isOffice = view === 'office';
  // The address follows the screen, so reloading stays here and the browser's back button works.
  const address = isOffice ? location.pathname : `${location.pathname}?view=${encodeURIComponent(view)}${arg ? `&arg=${encodeURIComponent(arg)}` : ''}`;
  if (record && address !== location.pathname + location.search) history.pushState(null, '', address);
  office.hidden = !isOffice;
  page.hidden = isOffice;
  botCard.hidden = true;
  const tab = TABS[view] ?? view;
  document.querySelectorAll<HTMLElement>('.rail [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === tab));
  if (view === 'bots') page.replaceChildren(botsPage(ctx));
  else if (view === 'new') page.replaceChildren(newBotPage(ctx));
  else if (view === 'bot') void editBot(ctx, arg ?? null, null);
  else if (view === 'mcps') page.replaceChildren(mcpsPage(ctx));
  else if (view === 'settings') page.replaceChildren(settingsPage(ctx, arg));
  else if (view === 'usage') page.replaceChildren(usagePage(ctx));
  else if (view === 'notes') page.replaceChildren(notesPage(ctx, arg));
  else if (view === 'projects') page.replaceChildren(projectsPage(ctx));
  else if (view === 'routines') page.replaceChildren(routinesPage(ctx));
  else if (view === 'new-project') page.replaceChildren(newProjectPage(ctx));
  else if (view === 'project' && arg) void projectPage(ctx, arg);
  else if (view === 'history') page.replaceChildren(historyPage(ctx));
  else if (view === 'session' && arg) void sessionPage(ctx, arg);
  page.scrollTop = 0;
}

document.querySelectorAll<HTMLElement>('.rail [data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view!)));
window.addEventListener('popstate', () => {
  const params = new URLSearchParams(location.search);
  go(params.get('view') ?? 'office', params.get('arg') ?? undefined, false);
});

/** The line above the task bar: the conversation being continued, or ideas to start. */
function drawContext() {
  if (!state) return;
  const replyTo = current ? stage.bots.get(current.bot)?.def.name : undefined;
  askInput.placeholder = current ? (replyTo ? t('Responder para {name}…', { name: replyTo }) : t('Responder para o bot…')) : t('O que você precisa?   @ conexões   / skills');
  askProject.disabled = !!current;
  const running = [...jobs.keys()].map((id) =>
    h(
      'span.ctx-chip.running',
      t('{name} trabalhando', { name: stage.bots.get(id)?.def.name ?? id }),
      h('button', { type: 'button', title: t('Parar esta tarefa'), onclick: () => jobs.get(id)?.abort() }, t('⏹ parar')),
    ),
  );
  const queued = waiting.length ? [h('span.ctx-chip', t('{n} na fila', { n: waiting.length }))] : [];
  if (running.length) {
    askContext.replaceChildren(...running, ...queued, ...(current ? [h('span.ctx-chip', t('Continuando: {title}', { title: current.title }))] : []));
    return;
  }
  if (current) {
    askContext.replaceChildren(
      h('span.ctx-chip', t('Continuando: {title}', { title: current.title })),
      h(
        'button.ctx-link',
        {
          type: 'button',
          onclick: () => {
            current = null;
            drawContext();
          },
        },
        t('Nova conversa'),
      ),
    );
    return;
  }
  const hint =
    !state.settings.orchestrator && state.bots.length > 1
      ? h('button.ctx-link', { type: 'button', title: t('O orquestrador recebe o pedido e distribui o trabalho entre os bots'), onclick: () => go('bots') }, t('👑 Escolher um orquestrador'))
      : null;
  askContext.replaceChildren(
    h('button.ctx-chip.modes-chip', { type: 'button', title: t('Escolha um objetivo e os bots seguem um plano em etapas'), onclick: () => openModes(ctx) }, t('✨ Começar por um objetivo')),
    // While the company has only the bots it started with, the office offers a whole team for the owner's kind of business.
    ...(stillStarting(ctx) ? [h('button.ctx-chip.teams-chip', { type: 'button', title: t('Uma equipe montada para o seu tipo de negócio. Aqui você também importa e exporta um time em arquivo.'), onclick: () => openTeams(ctx) }, t('👥 Times prontos'))] : []),
    ...EXAMPLES.map((ex) =>
      h(
        'button.ctx-chip',
        {
          type: 'button',
          onclick: () => {
            askInput.value = ex;
            composer.resize();
            askInput.focus();
          },
        },
        ex,
      ),
    ),
    ...(hint ? [hint] : []),
  );
}

askBot.addEventListener('change', () => {
  if (current && current.bot !== askBot.value) current = null;
  drawContext();
});

// ---------- the office director ----------

const baseMood = new Map<string, Mood>();
const talkSeq = new Map<string, number>();

const director: Director = {
  async say(id, text, opts = {}) {
    const bot = stage.bots.get(id);
    if (!bot) return;
    const other = opts.to ? stage.bots.get(opts.to) : null;
    if (other) {
      bot.look = stage.facePos(other.def.id);
      other.look = stage.facePos(id);
    }
    const seq = (talkSeq.get(id) ?? 0) + 1;
    talkSeq.set(id, seq);
    bot.mood = opts.mood ?? baseMood.get(id) ?? 'idle';
    bot.talking = true;
    ui.log(bot.def, other ? t('para {name}: {text}', { name: other.def.name, text }) : text, { kind: 'say', long: true });
    await ui.say(bot.def, text);
    if (talkSeq.get(id) !== seq) return;
    bot.talking = false;
    bot.mood = baseMood.get(id) ?? 'idle';
    bot.look = null;
    if (other) other.look = null;
  },

  walk(id, where) {
    const bot = stage.bot(id);
    if (where === 'home') return bot.moveTo(...bot.def.home);
    if ('spot' in where) return bot.moveTo(...stage.meeting.spots[where.spot]);
    const target = stage.bot(where.near);
    const side = bot.x < target.x ? -1 : 1;
    const gap = (stage.R * 2.3) / stage.w;
    return bot.moveTo(target.def.home[0] + side * gap, target.def.home[1] + 0.02);
  },

  work(id, status, mood) {
    const m = status ? (mood ?? 'work') : 'idle';
    baseMood.set(id, m);
    const bot = stage.bots.get(id);
    if (bot && !bot.talking) bot.mood = m;
    ui.setStatus(id, status);
  },

  tool(id, text, tokens) {
    ui.log(stage.bot(id).def, text, { tokens, kind: 'tool', simulated: true });
  },

  note(text, kind) {
    ui.log(null, text, { kind });
  },

  approve(id, title, detail) {
    return ui.approve(stage.bot(id).def, title, detail);
  },

  wait: sleep,
  name: (id) => stage.bot(id).def.name,
};

// ---------- real runs ----------

const TOOL_LABEL: Record<string, string> = {
  Read: t('lendo um arquivo'),
  Write: t('escrevendo um arquivo'),
  Edit: t('editando um arquivo'),
  NotebookEdit: t('editando um notebook'),
  Bash: t('rodando um comando'),
  PowerShell: t('rodando um comando'),
  Grep: t('procurando nos arquivos'),
  Glob: t('procurando arquivos'),
  WebSearch: t('pesquisando na web'),
  WebFetch: t('abrindo uma página'),
  TodoWrite: t('organizando as tarefas'),
  ToolSearch: t('escolhendo a ferramenta'),
  Skill: t('seguindo um passo a passo'),
};

// Tools whose detail is only internal names: the line says what the bot is doing and stops there.
const QUIET_DETAIL = new Set(['ToolSearch']);

function toolLabel(name: string) {
  if (name.startsWith('mcp__')) {
    const key = name.split('__')[1] ?? '';
    return t('usando {name}', { name: state.mcps.find((m) => m.name === key)?.label ?? key ?? t('uma conexão') });
  }
  return TOOL_LABEL[name] ?? t('usando {name}', { name });
}

function refreshBar() {
  askInput.disabled = askBot.disabled = demoBtn.disabled = demoOn;
  demoBtn.disabled = demoOn || jobs.size > 0;
  drawContext();
}

// ---------- @ and / in the task box ----------

const toolLabelOf = (id: string) => [...TOOL_GROUPS.flatMap((g) => g.tools), ...EXTRA_TOOLS].find((tool) => tool.id === id)?.label ?? id;
const modeOf = (botId: string) => {
  const rec = state.bots.find((b) => b.id === botId);
  return !rec || rec.mode === 'inherit' ? state.settings.permissionMode : rec.mode;
};

function pickItems(trigger: '@' | '/'): PickItem[] {
  if (trigger === '/') return state.skills.map((k) => ({ token: k.name, icon: k.kind === 'skill' ? '✨' : '⌨️', label: k.name, hint: k.description || (k.kind === 'skill' ? t('skill de {source}', { source: k.source }) : t('comando de {source}', { source: k.source })) }));
  return [
    ...state.mcps.map((m) => ({ token: m.name, icon: m.icon, label: m.label, hint: t('conexão') })),
    ...TOOL_GROUPS.flatMap((g) => g.tools.map((tool) => ({ token: tool.id, icon: g.icon, label: tool.label, hint: tool.text }))),
  ];
}

function toolWorks(botId: string, tool: string) {
  const tri = state.settings.tools[tool] ?? 'auto';
  if (tri !== 'auto') return tri === 'allow';
  return autoOutcome(tool, modeOf(botId)).tone !== 'bad';
}

function connWorks(botId: string, m: McpRec) {
  const rec = state.bots.find((b) => b.id === botId);
  const perm = state.settings.mcp[m.name];
  if (!rec?.mcps.includes(m.id) || perm?.all === 'deny') return false;
  if (perm?.all === 'allow' || Object.values(perm?.tools ?? {}).includes('allow')) return true;
  return ['bypassPermissions', 'auto'].includes(modeOf(botId));
}

/** Gives a bot what it asked for: a whole connection, one of its tools, or a Claude Code tool. */
async function grant(botId: string, what: string) {
  const s = structuredClone(state.settings);
  const [, connName, connTool] = /^mcp__(.+?)(?:__(.+))?$/.exec(what) ?? [];
  const conn = state.mcps.find((m) => m.name === (connName ?? what));
  if (conn) {
    const full = await api.bot(botId);
    if (!full.mcps.includes(conn.id)) await api.updateBot({ ...full, mcps: [...full.mcps, conn.id] });
    const perm = (s.mcp[conn.name] ??= { all: 'auto', tools: {} });
    if (connTool && connTool !== '*') {
      if (perm.all === 'deny') perm.all = 'auto';
      perm.tools[connTool] = 'allow';
    } else s.mcp[conn.name] = { all: 'allow', tools: Object.fromEntries(Object.entries(perm.tools).filter(([, v]) => v === 'deny')) };
  } else s.tools[what === 'Task' ? 'Agent' : what] = 'allow';
  await api.saveSettings({ ...s, company: state.company });
  await reload();
}

/** A question in the middle of the screen, asked by a bot. */
function askOwner(botId: string, title: string, detail: string, yes: string): Promise<boolean> {
  const bot = stage.bots.get(botId);
  if (bot) bot.mood = 'wait';
  return new Promise((resolve) => {
    const dialog = h('dialog.ask-dialog');
    const done = (v: boolean) => {
      dialog.close();
      dialog.remove();
      if (bot && bot.mood === 'wait') bot.mood = baseMood.get(botId) ?? 'idle';
      resolve(v);
    };
    dialog.append(
      h('span.approval-kicker', bot ? t('{name} precisa de você', { name: bot.def.name }) : t('O bot precisa de você')),
      h('h3', title),
      h('p', detail),
      h('div.row', h('button.primary', { onclick: () => done(true) }, yes), h('button', { onclick: () => done(false) }, t('Agora não'))),
    );
    dialog.addEventListener('cancel', () => done(false));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * Reads the @mentions and /skills of a task. When the bot cannot use something that was cited,
 * it asks for access first. Returns the text to send, or null when the owner gave up.
 */
async function prepareTask(botId: string, text: string): Promise<string | null> {
  const name = stage.bots.get(botId)?.def.name ?? t('O bot');
  const must: string[] = [];
  for (const [, word] of text.matchAll(/(?:^|\s)@([\w:.-]+)/g)) {
    const conn = state.mcps.find((m) => m.name.toLowerCase() === word.toLowerCase());
    const tool = TOOL_GROUPS.flatMap((g) => g.tools).find((x) => x.id.toLowerCase() === word.toLowerCase());
    if (conn) {
      if (!connWorks(botId, conn)) {
        const ok = await askOwner(
          botId,
          t('Hmm, parece que eu ainda não tenho acesso a {conn}', { conn: conn.label }),
          t('Você citou @{mention}. Posso usar? Ao liberar, {name} passa a enxergar esta conexão e pode usar todas as ferramentas dela. Dá para ajustar depois em Ajustes → Conexões.', { mention: conn.name, name }),
          t('Liberar {conn} para {name}', { conn: conn.label, name }),
        );
        if (!ok) return null;
        await grant(botId, conn.name);
      }
      must.push(t('a conexão {conn} (ferramentas mcp__{id}__*)', { conn: conn.label, id: conn.name }));
    } else if (tool) {
      if (!toolWorks(botId, tool.id)) {
        const ok = await askOwner(
          botId,
          t('Hmm, parece que eu ainda não posso usar "{label}"', { label: tool.label }),
          t('Você citou @{mention}. {about} Ao liberar, essa ferramenta passa a funcionar sempre, para todos os bots. Dá para desfazer em Ajustes → Permissões.', { mention: tool.id, about: tool.text }),
          t('Liberar "{label}"', { label: tool.label }),
        );
        if (!ok) return null;
        await grant(botId, tool.id);
      }
      must.push(t('a ferramenta {tool}', { tool: tool.id }));
    }
  }
  const skills = [...text.matchAll(/(?:^|\s)\/([\w:.-]+)/g)].map((m) => m[1]).filter((n) => state.skills.some((k) => k.name === n));
  if (skills.length && !toolWorks(botId, 'Skill')) {
    const ok = await askOwner(
      botId,
      t('Hmm, ainda não posso usar skills'),
      t('Você pediu /{skill}. Skills são receitas prontas do Claude Code. Ao liberar, todos os bots podem usar as skills instaladas.', { skill: skills[0] }),
      t('Liberar skills'),
    );
    if (!ok) return null;
    await grant(botId, 'Skill');
  }
  // A task that starts with /skill is handled by Claude Code itself; elsewhere in the text it becomes a request.
  for (const k of skills) if (!text.trimStart().startsWith(`/${k}`)) must.push(t('a skill {skill} (pela ferramenta Skill)', { skill: k }));
  return must.length ? `${text}\n\n${t('[Pedido do dono: use obrigatoriamente {items}.]', { items: must.join('; ') })}` : text;
}

// ---------- requests to the owner ----------
// The server keeps them, so a card is still there after a page reload and can be answered on the phone.

/** What else a task was refused, by request: offered next when the owner says no. Lost on reload; the next task asks again. */
const restOf = new Map<string, { rest: string[]; session: string | null; taskId?: string }>();
let requestsBusy = false;
let requestsTimer = 0;
/** Bots drawn as waiting for the owner because of an open request. */
let asking = new Set<string>();

/** After a task, asks the owner to release what the permissions refused; a yes picks the work up again. */
async function offerAccess(botId: string, denied: string[], sessionId: string | null, taskId?: string) {
  if (!stage.bots.has(botId) || !denied.length) return;
  const [what, ...rest] = denied.slice(0, 3);
  const [, connName, connTool] = /^mcp__(.+?)__(.+)$/.exec(what) ?? [];
  const conn = state.mcps.find((m) => m.name === connName);
  const label = conn ? `${conn.label}: ${connTool}` : toolLabelOf(what === 'Task' ? 'Agent' : what);
  try {
    // Two tasks refused the same thing: the server keeps one question, and both pick up again.
    const made = await api.askOwner({
      kind: 'access',
      bot: botId,
      what,
      label,
      title: t('Liberar "{label}"?', { label }),
      detail: t('Tentei usar e as permissões não deixaram. Se você aprovar, eu libero e continuo de onde parei.'),
      session: sessionId ?? '',
      // A board task keeps its card: the continuation moves the same card again.
      taskId: sessionId ? (taskId ?? '') : '',
    });
    restOf.set(made.id, { rest, session: sessionId, taskId });
  } catch (e) {
    toast(e instanceof Error ? e.message : t('não consegui liberar'), 'error');
  }
  void syncRequests();
}

/** Does what an answered request asked for. Only the page that took the request away gets here. */
async function carryOut(r: OwnerRequest) {
  const left = restOf.get(r.id);
  restOf.delete(r.id);
  if (r.answer !== 'yes') {
    if (r.kind === 'access' && left?.rest.length) void offerAccess(r.bot, left.rest, left.session, left.taskId);
    return;
  }
  if (!stage.bots.has(r.bot)) return;
  try {
    if (r.kind === 'access') await grant(r.bot, r.what);
    const text = r.kind === 'access' ? t('Acesso liberado a "{label}". Continue a tarefa de onde parou.', { label: r.label }) : t('O dono resolveu o que você pediu. Continue de onde parou.');
    for (const at of r.kind === 'access' ? r.resumes : r.resumes.slice(0, 1)) void delegate(r.bot, text, { session: at.session || undefined, taskId: at.session ? at.taskId || undefined : undefined, answered: true });
  } catch (e) {
    toast(e instanceof Error ? e.message : t('não consegui liberar'), 'error');
  }
}

/** Reads the requests kept by the server: shows the open ones and carries out the answered ones. */
async function syncRequests() {
  if (requestsBusy) return;
  requestsBusy = true;
  let open = 0;
  try {
    const list = await api.requests();
    for (const r of list.filter((x) => x.answer)) {
      const { taken } = await api.takeRequest(r.id).catch(() => ({ taken: false }));
      if (taken) void carryOut(r);
    }
    const waitingNow = list.filter((r) => !r.answer && stage.bots.has(r.bot));
    open = waitingNow.length;
    ui.showRequests(
      waitingNow.map((r) => {
        const def = stage.bot(r.bot).def;
        return {
          id: r.id,
          who: def.name,
          color: def.color,
          ...cardWords(r, def.name),
          title: r.title,
          detail: r.detail,
          yes: r.yes,
          no: r.no,
        };
      }),
      (id, yes) =>
        void api
          .answerRequest(id, yes)
          // Already answered on the phone: the next reading carries that answer out.
          .catch(() => undefined)
          .then(() => syncRequests()),
    );
    const now = new Set(waitingNow.map((r) => r.bot));
    for (const id of asking) {
      const bot = stage.bots.get(id);
      if (bot && !now.has(id) && bot.mood === 'wait') bot.mood = baseMood.get(id) ?? 'idle';
    }
    for (const id of now) {
      const bot = stage.bot(id);
      if (!jobs.has(id)) bot.mood = 'wait';
    }
    asking = now;
  } catch {
    // The server is restarting: the next reading tries again.
  }
  requestsBusy = false;
  // An open request can be answered on the phone at any moment; with none, another window may still create one.
  clearTimeout(requestsTimer);
  requestsTimer = window.setTimeout(() => void syncRequests(), open ? 3000 : 20_000);
}

async function delegate(id: string, task: string, opts: JobOpts = {}): Promise<boolean> {
  if (!state.claude.found) {
    onboard.showModal();
    return false;
  }
  const lead = stage.bots.get(id);
  if (!lead) {
    toast(t('Esse bot não está no escritório'), 'error');
    return false;
  }
  if (jobs.has(id)) {
    ui.log(null, t('Na fila de {name}: {task}', { name: lead.def.name, task: task.slice(0, 120) }), { kind: 'task' });
    return new Promise((done) => {
      waiting.push({ bot: id, task, opts, done });
      drawContext();
    });
  }
  const controller = new AbortController();
  const session = opts.session ?? (!opts.taskId && !opts.routine && !opts.phoneTask && current?.bot === id ? current.id : undefined);
  const project = opts.project ?? (opts.taskId || opts.routine || opts.phoneTask ? '' : askProject.value);
  jobs.set(id, controller);
  refreshBar();
  const engaged = new Set([id]);
  const denied = new Set<string>();
  let sessionId: string | null = session ?? null;
  let success = false;
  let help: { reason: string; todo: string } | null = null;
  const projectName = state.projects.find((p) => p.id === project)?.name;
  ui.log(
    null,
    projectName && !session ? t('Para {name} (projeto {project}): {task}', { name: lead.def.name, project: projectName, task }) : t('Para {name}: {task}', { name: lead.def.name, task }),
    { kind: 'task', long: true },
  );
  life.setBusy(id, true);
  director.work(id, t('começando'), 'think');

  // Walks happen one after the other, even when several hand-offs arrive together.
  let lastSay: { text: string; node: Element | null } | null = null;
  let walks: Promise<unknown> = Promise.resolve();
  const queue = (step: () => Promise<unknown>) => (walks = walks.then(step).catch(() => undefined));
  const short = (text: string) => text.replace(/\s+/g, ' ').trim();

  const onEvent = (ev: RunEvent) => {
    if (ev.t === 'session') {
      sessionId = ev.id;
      // A conversation that began on the phone never becomes the one the next typed task continues by itself: the
      // owner's next words here are not an answer for the phone. It is continued only when the owner picks it in the history.
      if (askBot.value === id && !opts.taskId && !opts.phoneTask && !ev.phone) current = { id: ev.id, bot: id, title: current?.id === ev.id ? current.title : task.slice(0, 60) };
      drawContext();
      return;
    }
    if (ev.t === 'note') return ui.log(null, ev.text, { kind: 'denied', long: true });
    if (ev.t === 'needhelp') return void (help = { reason: ev.reason, todo: ev.todo });
    if (ev.t === 'route') return ui.log(stage.bots.get(ev.bot)?.def ?? null, t('vai usar o modelo {model} ({why})', { model: ev.model, why: ev.why }), { kind: 'tool' });
    if (ev.t === 'recall') return ui.log(stage.bots.get(ev.bot)?.def ?? null, t('consultou a memória da empresa: {sources}', { sources: [...new Set(ev.sources)].join(', ') }), { kind: 'tool', long: true });
    if (ev.t === 'judged') return ui.log(null, ev.ok ? t('Conferente: a entrega cumpre o pedido. {why}', { why: ev.why }) : t('Conferente: a entrega precisa de ajuste. {why}', { why: ev.why }), { kind: ev.ok ? 'handoff' : 'denied', long: true });
    if (ev.t === 'clone') {
      const owner = stage.bots.get(ev.bot);
      if (!owner) return;
      const tag = `clone ${ev.n}`;
      if (ev.on) {
        owner.helpers = [...owner.helpers, tag];
        owner.emote = '🌀';
        setTimeout(() => owner.emote === '🌀' && (owner.emote = null), 2500);
        director.work(ev.bot, t('com {n} clone(s)', { n: owner.helpers.filter((x) => x.startsWith('clone')).length }), 'work');
        ui.log(owner.def, t('criou o clone {n}: {task}', { n: ev.n, task: short(ev.task ?? '').slice(0, 220) }), { kind: 'handoff', long: true });
      } else {
        owner.helpers = owner.helpers.filter((x) => x !== tag);
        ui.log(owner.def, ev.ok ? t('o clone {n} terminou e sumiu', { n: ev.n }) : t('o clone {n} falhou e sumiu', { n: ev.n }), { kind: ev.ok ? 'tool' : 'denied' });
      }
      return;
    }
    if (ev.t === 'learned') {
      const owner = stage.bots.get(ev.bot);
      if (!owner) return;
      if (ev.kept.length) ui.log(owner.def, t('Aprendi com os clones (aprovado pelo adversário): {lessons}', { lessons: ev.kept.join(' · ') }), { kind: 'result', long: true });
      if (ev.dropped.length) ui.log(null, t('O adversário rejeitou {n} lição(ões): {list}', { n: ev.dropped.length, list: ev.dropped.map((d) => `"${d.lesson}" (${d.why})`).join(' · ') }), { kind: 'denied', long: true });
      return;
    }
    if (ev.t === 'error') return ui.log(null, t('Falhou: {message}', { message: ev.message }), { kind: 'denied', long: true });
    if (ev.t === 'done') {
      // The last thing the bot said is usually the answer itself: keep only the final card.
      const same = (a: string, b: string) => short(a) === short(b) || (short(b).length > 40 && short(a).endsWith(short(b)));
      if (lastSay && ev.result && same(ev.result, lastSay.text)) lastSay.node?.remove();
      // What a clone was refused is told only here: its own end is not sent to the screen.
      for (const d of ev.denied ?? []) denied.add(d);
      ui.log(lead.def, ev.result || t('(sem texto de resposta)'), { kind: ev.ok ? 'result' : 'denied', tokens: ev.tokens, long: true, answer: ev.ok });
      success = ev.ok;
      if (ev.denials) ui.log(null, ev.denials === 1 ? t('Uma ação foi recusada pelas permissões. Veja o pedido de acesso acima, ou ajuste em Ajustes → Permissões.') : t('{n} ações foram recusadas pelas permissões. Veja o pedido de acesso acima, ou ajuste em Ajustes → Permissões.', { n: ev.denials }), { kind: 'denied' });
      return;
    }
    if (ev.t === 'handoff') {
      const to = stage.bots.get(ev.to);
      ui.log(lead.def, t('passou para {name}: {task}', { name: to?.def.name ?? ev.to, task: short(ev.task) }), { kind: 'handoff', long: true });
      if (to) {
        queue(async () => {
          await director.walk(ev.from, { near: ev.to });
          await ui.say(lead.def, short(ev.task));
          await director.walk(ev.from, 'home');
        });
      }
      return;
    }
    if (ev.t === 'report') {
      const from = stage.bots.get(ev.from);
      if (from) {
        ui.log(from.def, t('devolveu para {name}: {text}', { name: lead.def.name, text: short(ev.text).slice(0, 400) }), { kind: ev.ok ? 'handoff' : 'denied', long: true });
        queue(async () => {
          await director.walk(ev.from, { near: ev.to });
          await ui.say(from.def, ev.ok ? t('Pronto, aqui está.') : t('Não consegui terminar.'));
          await director.walk(ev.from, 'home');
          life.setBusy(ev.from, false);
        });
      }
      return;
    }

    const bot = stage.bots.get(ev.bot);
    if (!bot) return;
    engaged.add(ev.bot);
    if (ev.t === 'botdone') for (const d of ev.denied ?? []) denied.add(d);
    if (ev.t === 'start') {
      life.setBusy(ev.bot, true);
      director.work(ev.bot, t('começando'), 'think');
    } else if (ev.t === 'init') director.work(ev.bot, t('pensando'), 'think');
    else if (ev.t === 'say') {
      void director.say(ev.bot, ev.text);
      if (ev.bot === id) lastSay = { text: ev.text, node: document.getElementById('feed')!.firstElementChild };
    }
    else if (ev.t === 'tool') {
      director.work(ev.bot, toolLabel(ev.name), 'work');
      ui.log(bot.def, ev.detail && !QUIET_DETAIL.has(ev.name) ? `${toolLabel(ev.name)}: ${ev.detail}` : toolLabel(ev.name), { kind: 'tool' });
    } else if (ev.t === 'helper') {
      if (ev.on) {
        bot.helpers = [...bot.helpers, ev.name];
        director.work(ev.bot, t('com o ajudante {name}', { name: ev.name }), 'work');
        ui.log(bot.def, ev.detail ? t('chamou o ajudante {name}: {detail}', { name: ev.name, detail: ev.detail }) : t('chamou o ajudante {name}', { name: ev.name }), { kind: 'tool' });
      } else {
        const i = bot.helpers.indexOf(ev.name);
        if (i >= 0) bot.helpers = bot.helpers.filter((_, n) => n !== i);
        if (!bot.helpers.length) director.work(ev.bot, t('conferindo'), 'think');
      }
    } else if (ev.t === 'botdone') {
      director.work(ev.bot, null);
      bot.helpers = [];
      bot.mood = ev.ok ? 'happy' : 'wait';
      setTimeout(() => !bot.talking && bot.mood !== 'sleep' && (bot.mood = baseMood.get(ev.bot) ?? 'idle'), 4000);
    }
  };

  try {
    await api.run({ bot: id, task, project: session ? undefined : project || undefined, session, taskId: opts.taskId, routine: opts.routine, phoneTask: opts.phoneTask, answered: opts.answered }, onEvent, controller.signal);
  } catch (e) {
    if (controller.signal.aborted) ui.log(null, t('Você parou {name}', { name: lead.def.name }), { kind: 'denied' });
    else ui.log(null, t('Falhou: {message}', { message: e instanceof Error ? e.message : t('erro') }), { kind: 'denied' });
  } finally {
    // With the window minimised the walks stand still: the job ends without them, and its requests reach the owner.
    await played(walks);
    for (const bid of engaged) {
      const bot = stage.bots.get(bid);
      if (!bot || (bid !== id && jobs.has(bid))) continue;
      director.work(bid, null);
      bot.helpers = [];
      void bot.moveTo(...bot.def.home);
      life.setBusy(bid, false);
    }
    jobs.delete(id);
    state = await api.state().catch(() => state);
    ui.setBudget(state.usage.tokens, state.settings.dailyBudget);
    refreshBar();
    if (denied.size && !controller.signal.aborted) void offerAccess(id, [...denied], sessionId, opts.taskId);
    const asked = help as { reason: string; todo: string } | null;
    if (asked && !controller.signal.aborted) {
      // A card kept by the server, not a window: it is still there after a reload and can be answered on the phone.
      void api
        .askOwner({
          kind: 'help',
          bot: id,
          title: asked.reason,
          detail: asked.todo || t('Resolva o que foi pedido e me avise para eu continuar.'),
          yes: t('Pronto, pode continuar'),
          no: t('Agora não'),
          session: sessionId ?? '',
          taskId: sessionId ? (opts.taskId ?? '') : '',
        })
        .then(() => syncRequests(), (e) => toast(e instanceof Error ? e.message : t('erro'), 'error'));
    }
    const next = waiting.findIndex((q) => q.bot === id);
    if (next >= 0) {
      const [q] = waiting.splice(next, 1);
      void delegate(q.bot, q.task, q.opts).then(q.done);
    }
  }
  return success;
}

const composer = attachComposer(askInput, $<HTMLFormElement>('ask'), $('ask-wrap'), pickItems);

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const task = askInput.value.trim();
  const bot = askBot.value;
  if (!task) {
    toast(t('Escreva o que você precisa antes de enviar'), 'error');
    return askInput.focus();
  }
  if (!bot || demoOn) return;
  askInput.value = '';
  composer.resize();
  const ready = await prepareTask(bot, task).catch(() => task);
  if (ready === null) {
    askInput.value = task;
    return composer.resize();
  }
  void delegate(bot, ready);
});

demoBtn.addEventListener('click', async () => {
  const ids = [...stage.bots.keys()];
  if (ids.length < 2) return toast(t('A demo precisa de pelo menos dois bots'), 'error');
  demoOn = true;
  askBtn.disabled = true;
  refreshBar();
  ids.forEach((id) => life.setBusy(id, true));
  try {
    await runDemo(ids, director);
  } finally {
    askBtn.disabled = false;
    demoOn = false;
    life.releaseAll();
    refreshBar();
  }
});

// ---------- clicking a bot ----------

function showBotCard(id: string) {
  const bot = stage.bots.get(id);
  const rec = state.bots.find((b) => b.id === id);
  if (!bot || !rec) return;
  const mode = rec.mode === 'inherit' ? state.settings.permissionMode : rec.mode;
  const conns = state.mcps.filter((m) => rec.mcps.includes(m.id));
  const close = () => (botCard.hidden = true);
  botCard.style.setProperty('--c', bot.def.dark);
  botCard.replaceChildren(
    h('strong', `${state.settings.orchestrator === id ? '👑 ' : ''}${rec.name}`),
    h('span.muted', rec.role),
    h(
      'div.chips',
      h('span.chip', MODE_INFO[mode].label),
      ...conns.map((m) => h('span.chip', `${m.icon} ${m.label}`)),
      rec.helpers.length ? h('span.chip', t('{n} ajudante(s)', { n: rec.helpers.length })) : null,
    ),
    h(
      'div.row',
      h(
        'button.primary',
        {
          onclick: () => {
            askBot.value = id;
            askBot.dispatchEvent(new Event('change'));
            close();
            askInput.focus();
          },
        },
        t('Dar tarefa'),
      ),
      h('button', { onclick: () => go('bot', id) }, t('Ajustar')),
      h('button', { onclick: () => api.open('bot', id).catch(() => toast(t('Não consegui abrir a pasta'), 'error')) }, t('📂 Pasta')),
    ),
  );
  const x = Math.max(150, Math.min(stage.w - 150, bot.x * stage.w));
  botCard.style.left = `${x}px`;
  botCard.style.top = `${Math.max(200, bot.y * stage.h - stage.R * 2.3)}px`;
  botCard.hidden = false;
}

$('stage').addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  if (target.closest('#ask-wrap') || target.closest('#bot-card')) return;
  const r = $('stage').getBoundingClientRect();
  const bot = stage.hit(e.clientX - r.left, e.clientY - r.top);
  if (!bot) return void (botCard.hidden = true);
  life.poke(bot.def.id);
  showBotCard(bot.def.id);
});

// The button only leads to the panel that explains and asks; nothing is closed from the menu itself.
$('quit').addEventListener('click', () => {
  go('settings', 'computer');
  // The panels above are filled a moment after the screen is drawn, which pushes this one down: shown again once they are.
  const show = () => document.getElementById('close-app')?.scrollIntoView({ block: 'center' });
  show();
  setTimeout(show, 700);
});
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
});

$('cc-status').addEventListener('click', () => (state.claude.found ? go('settings') : onboard.showModal()));
onboard.addEventListener('close', () => {
  if (onboard.returnValue === 'retry') void reload().then(() => !state.claude.found && toast(t('Ainda não encontrei o Claude Code'), 'error'));
});

ui.onBudgetClick = () => go('usage');
// The approval cards live in the office. On any other screen the owner would never know a bot is waiting.
ui.onApprovals = (waiting, from) => {
  const pill = $('approval-pill');
  pill.hidden = !waiting;
  pill.textContent = waiting === 1 ? t('✋ 1 pedido esperando você') : t('✋ {n} pedidos esperando você', { n: waiting });
  if (from && office.hidden) toast(t('{name} precisa da sua aprovação. Clique no aviso no alto da tela para responder.', { name: from }));
};
$('approval-pill').addEventListener('click', () => go('office'));

// ---------- notices ----------

const SEEN_KEY = 'kodebots.notices.seen';
const seenNotices = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
let noticeList: Notice[] = [];
// Remembered for the browser session, so a notice floats once and not on every page load.
const floatedIds = new Set<string>(JSON.parse(sessionStorage.getItem('kodebots.notices.floated') ?? '[]') as string[]);

function noticeCard(n: Notice, onclose: () => void) {
  const act = n.action;
  const button = act
    ? h(
        'button.small.primary',
        {
          type: 'button',
          onclick: () => {
            if (act.copy) void navigator.clipboard.writeText(act.copy).then(() => toast(t('Comando copiado. Cole em um terminal.')), () => toast(act.copy ?? '', 'error'));
            else if (act.url) window.open(act.url, '_blank', 'noreferrer');
            else if (act.view) {
              $('notice-panel').hidden = true;
              go(act.view, act.arg);
            }
          },
        },
        act.label,
      )
    : null;
  return h('div', { className: `notice ${n.level}` }, h('span.notice-icon', n.icon), h('div.notice-text', h('strong', n.title), h('p', n.text), h('div.row', button)), h('button.x', { type: 'button', title: t('Dispensar'), onclick: onclose }, '×'));
}

function drawNotices() {
  const fresh = noticeList.filter((n) => !seenNotices.has(n.id));
  const count = $('bell-count');
  count.hidden = !noticeList.length;
  count.textContent = String(noticeList.length);
  $('bell').classList.toggle('has-new', fresh.length > 0);
  const dismiss = (id: string) => {
    seenNotices.add(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seenNotices].slice(-60)));
    drawNotices();
  };
  // New notices float over the office; every current notice stays in the bell.
  // One card floats at a time, for a few seconds; the rest wait in the bell.
  // Only over the office: on the other screens a floating card covers buttons.
  const next = office.hidden ? undefined : fresh.find((n) => !floatedIds.has(n.id));
  const more = fresh.length > 1 ? h('button.more', { type: 'button', onclick: () => (($('notice-panel').hidden = false), $('notice-float').replaceChildren()) }, t('+ {n} aviso(s) no sino', { n: fresh.length - 1 })) : null;
  $('notice-float').replaceChildren(...(next ? [noticeCard(next, () => dismiss(next.id)), ...(more ? [more] : [])] : []));
  if (next) {
    for (const n of fresh) floatedIds.add(n.id);
    sessionStorage.setItem('kodebots.notices.floated', JSON.stringify([...floatedIds].slice(-60)));
    setTimeout(() => $('notice-float').replaceChildren(), 14_000);
  }
  $('notice-panel').replaceChildren(
    h('h3', t('Avisos')),
    ...(noticeList.length ? noticeList.map((n) => noticeCard(n, () => dismiss(n.id))) : [h('p.muted', t('Tudo em ordem. Nada pedindo a sua atenção.'))]),
  );
}

async function loadNotices() {
  noticeList = await api.notices().catch(() => noticeList);
  drawNotices();
}
$('bell').addEventListener('click', () => {
  const panel = $('notice-panel');
  panel.hidden = !panel.hidden;
  $('notice-float').replaceChildren();
});
setInterval(() => void loadNotices(), 120_000);

/**
 * Routines whose moment came. The server keeps the hours and hands each moment to one window
 * only; that window runs it through the same line as any other task.
 */
let routinesBusy = false;
async function tickRoutines() {
  if (routinesBusy || demoOn || !state?.claude.found) return;
  routinesBusy = true;
  try {
    for (const r of (await api.routines()).filter((x) => x.due && stage.bots.has(x.bot))) {
      const got = await api.claimRoutine(r.id).catch(() => ({ taken: false }));
      if (!got.taken) continue;
      const name = stage.bot(r.bot).def.name;
      toast(t('Chegou a hora da rotina "{routine}". {name} vai fazer agora.', { routine: r.name, name }));
      ui.log(null, t('⏰ Rotina "{routine}": chegou a hora.', { routine: r.name }), { kind: 'task' });
      void delegate(r.bot, r.task, { project: r.project, routine: r.id });
    }
  } catch {
    // The server is restarting: the next reading tries again.
  }
  routinesBusy = false;
}
setInterval(() => void tickRoutines(), 30_000);

/**
 * Tasks asked from the phone. The server keeps the line and hands each task to one window only;
 * that window runs it through the same line as any other task, with the bot's own permissions.
 */
let phoneBusy = false;
let phoneTimer = 0;
async function tickPhone() {
  if (phoneBusy) return;
  phoneBusy = true;
  let on = false;
  try {
    if (!demoOn && state?.claude.found) {
      const line = await api.phoneTasks();
      on = line.on;
      // A bot that is busy here keeps its task in the line, where the phone sees it waiting; so does the second task for one bot.
      for (const p of pickForWindow(line.waiting, (bot) => stage.bots.has(bot) && !jobs.has(bot))) {
        const got = await api.claimPhoneTask(p.id).catch(() => ({ taken: false, task: undefined }));
        if (!got.taken || !got.task) continue;
        const name = stage.bot(p.bot).def.name;
        toast(t('Chegou uma tarefa pelo celular. {name} vai fazer agora.', { name }));
        ui.log(null, t('📱 Tarefa pedida pelo celular para {name}.', { name }), { kind: 'task' });
        void delegate(got.task.bot, got.task.task, { phoneTask: got.task.id });
      }
    }
  } catch {
    // The server is restarting: the next reading tries again.
  }
  phoneBusy = false;
  // Often while the owner has it turned on; now and then otherwise, to notice when it is turned on.
  clearTimeout(phoneTimer);
  phoneTimer = window.setTimeout(() => void tickPhone(), on ? 5000 : 30_000);
}
// The switch was just turned on in Ajustes: the line is read now, not at the next slow reading.
window.addEventListener('kodebots:phone-tasks', () => void tickPhone());
void loadNotices();

reload()
  .then(async () => {
    // Detection can be slow right after the computer starts: look twice before saying it is missing.
    if (!state.claude.found) {
      $('cc-text').textContent = t('procurando o Claude Code…');
      await sleep(2500);
      await reload();
    }
    // The language chosen lives in the settings file; this browser may still hold another one.
    if (state.settings.locale && state.settings.locale !== getLocale() && !sessionStorage.getItem('kodebots.locale.synced')) {
      sessionStorage.setItem('kodebots.locale.synced', '1');
      storeLocale(state.settings.locale);
      return location.reload();
    }
    sessionStorage.removeItem('kodebots.locale.synced');
    if (!state.claude.found) onboard.showModal();
    void syncRequests();
    // A moment missed while KodeBots was closed is picked up as soon as it opens.
    void tickRoutines();
    void tickPhone();
    const params = new URLSearchParams(location.search);
    const view = params.get('view');
    if (view) go(view, params.get('arg') ?? undefined, false);
    const tourHost = { go: (v: string) => go(v), openModes: () => openModes(ctx) };
    $('guide').addEventListener('click', () => startTour(tourHost));
    // A direct link to a screen is someone who knows the way: the guide waits for the plain start.
    if (state.claude.found && !view) maybeStartTour(tourHost);
  })
  .catch(() => toast(t('Não consegui falar com o servidor local do KodeBots'), 'error'));
