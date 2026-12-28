import { api, type BotFile, type BotRec, type Draft, type Helper, type Mode, type Shape, type State } from './api';
import { makeDef, mountAvatar } from './bot';
import { HELPER_PRESETS, MODE_INFO, MODELS } from './catalog';
import { h, leave, toast } from './dom';
import { localeTag, sourceOf, t } from './i18n';
import { openTeams } from './pages-teams';
import { hiddenNote, readable } from './teams-logic';
import { proofsTab } from './proofs';

export interface Ctx {
  state: State;
  reload(): Promise<void>;
  go(view: string, arg?: string): void;
  /** Opens the office ready to give a task, optionally inside a project or continuing a conversation. */
  work(opts: { bot?: string; project?: string; session?: { id: string; title: string }; text?: string }): void;
  /** Starts a task in the background (the office keeps animating it). Resolves when it ends. */
  delegate(opts: { bot: string; task: string; project?: string; taskId?: string; routine?: string }): Promise<boolean>;
  /** True while a board task waits for its bot to finish another one. */
  queued(taskId: string): boolean;
}

const COLOR_NAMES: Record<string, string> = { '#2ec4b6': t('Verde-água'), '#ff6f91': t('Rosa'), '#ffc93c': t('Amarelo'), '#6b4eff': t('Roxo'), '#4dabf7': t('Azul'), '#ff922b': t('Laranja'), '#51cf66': t('Verde'), '#f06595': t('Pink'), '#845ef7': t('Violeta'), '#20c997': t('Esmeralda') };
const COLORS = ['#2ec4b6', '#ff6f91', '#ffc93c', '#6b4eff', '#4dabf7', '#ff922b', '#51cf66', '#f06595', '#845ef7', '#20c997'];
const SHAPES: { id: Shape; label: string }[] = [
  { id: 'blob', label: t('Bolha') },
  { id: 'squircle', label: t('Quadradinho') },
  { id: 'hex', label: t('Hexágono') },
];
export const MODES = Object.keys(MODE_INFO) as Mode[];

export const errorText = (e: unknown) => (e instanceof Error ? e.message : t('algo deu errado'));
export const when = (ms: number) => new Date(ms).toLocaleString(localeTag(), { dateStyle: 'short', timeStyle: 'short' });
export const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function avatar(rec: Pick<BotRec, 'id' | 'name' | 'role' | 'color' | 'shape'>, size = 96) {
  const canvas = h('canvas.avatar', { style: { width: `${size}px`, height: `${size}px` } });
  const bot = mountAvatar(canvas, makeDef(rec));
  return { canvas, bot };
}

export function field(label: string, control: HTMLElement, hint?: string) {
  return h('label.field', h('span.field-label', label), control, hint ? h('span.field-hint', hint) : null);
}

/**
 * Shown while the company note on disk is not the text the owner last saved: the bots keep the
 * saved text until the owner says which one counts. The note can change at any moment (a bot,
 * another program), so the banner asks the server again instead of trusting what the page loaded.
 */
export function companyBanner(ctx: Ctx, view: string, arg?: string): HTMLElement {
  const slot = h('div.company-slot');
  const decide = async (action: 'approve' | 'restore') => {
    try {
      await api.company(action);
      await ctx.reload();
      toast(action === 'approve' ? t('Pronto: os bots passam a receber o texto novo.') : t('Pronto: a nota voltou ao texto que você tinha salvado. O texto recusado foi para a lixeira.'));
      ctx.go(view, arg);
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };
  const draw = () => {
    if (!ctx.state.companyPending) return slot.replaceChildren();
    slot.replaceChildren(
      h(
        'div.notice.warn.company-banner',
        h('span.notice-icon', '🏢'),
        h(
          'div.notice-text',
          h('strong', t('A nota Empresa foi alterada fora do aplicativo')),
          h('p', t('Pode ter sido um bot ou outro programa. Os bots continuam recebendo o texto que você salvou por último. Leia a nota e escolha qual texto vale.')),
          h('div.row', h('button.small.primary', { type: 'button', onclick: () => void decide('approve') }, t('Usar o texto novo')), h('button.small', { type: 'button', onclick: () => void decide('restore') }, t('Voltar ao texto que eu salvei'))),
        ),
      ),
    );
  };
  draw();
  void api
    .notices()
    .then((list) => {
      const pending = list.some((n) => n.id.startsWith('company-'));
      if (pending === !!ctx.state.companyPending) return;
      ctx.state.companyPending = pending;
      draw();
    })
    .catch(() => undefined);
  return slot;
}

export function pageHead(title: string, subtitle: string, action?: HTMLElement | null) {
  return h('header.page-head', h('div', h('h1', title), h('p', subtitle)), action);
}

/** A row of mutually exclusive buttons. */
export function segmented<T extends string>(options: { id: T; label: string; tone?: string }[], value: T, onchange: (v: T) => void) {
  const node = h('div.segmented');
  const draw = (current: T) =>
    node.replaceChildren(
      ...options.map((o) =>
        h(
          'button',
          {
            type: 'button',
            className: `${o.id === current ? 'on' : ''} ${o.tone ?? ''}`,
            onclick: () => {
              draw(o.id);
              onchange(o.id);
            },
          },
          o.label,
        ),
      ),
    );
  draw(value);
  return node;
}

/** An on/off switch with a label. */
export function toggle(label: string, checked: boolean, onchange: (v: boolean) => void, hint?: string) {
  const box = h('input', { type: 'checkbox', checked, onchange: () => onchange(box.checked) });
  return h('label.switch', box, h('span.track'), h('span.switch-text', h('strong', label), hint ? h('span.muted', hint) : null));
}

export function modelSelect(value: string, onchange: (v: string) => void, emptyLabel?: string) {
  const select = h('select');
  const fill = (current: string) => {
    select.replaceChildren(
      ...MODELS.map((m) => h('option', { value: m.id }, m.id ? `${m.label}: ${m.text}` : (emptyLabel ?? `${m.label}: ${m.text}`))),
      ...(MODELS.some((m) => m.id === current) ? [] : [h('option', { value: current }, t('Outro: {model}', { model: current }))]),
      h('option', { value: '__other' }, t('Outro modelo (digitar o nome)…')),
    );
    select.value = current;
  };
  fill(value);
  select.onchange = () => {
    if (select.value === '__other') {
      const typed = (prompt(t('Nome completo do modelo, como aparece no Claude Code:')) ?? '').trim();
      value = /^[\w.\-[\]]+$/.test(typed) ? typed : value;
      fill(value);
    } else value = select.value;
    onchange(value);
  };
  return select;
}

/** Tabs that swap the content below them. */
export function tabs(items: { label: string; body: HTMLElement; id?: string; onShow?: () => void }[], start?: string) {
  const bar = h('div.tabs');
  const host = h('div.tab-body');
  const show = (i: number) => {
    [...bar.children].forEach((b, n) => b.classList.toggle('on', n === i));
    host.replaceChildren(items[i].body);
    // A tab whose content changes while the page is open (files the bots deliver) asks again when shown.
    items[i].onShow?.();
  };
  items.forEach((it, i) => bar.append(h('button', { type: 'button', onclick: () => show(i) }, it.label)));
  show(Math.max(0, items.findIndex((it) => it.id === start)));
  return h('div.tabbed', bar, host);
}

export function fileList(kind: 'bots' | 'projects', id: string, files: { path: string; size: number; modified: number }[], empty: string, read?: (path: string) => (() => void) | null) {
  if (!files.length) return h('p.muted', empty);
  return h(
    'ul.files',
    ...files.slice(0, 60).map((f) => {
      // A text the notebook can show formatted opens there; anything else opens as the file it is.
      const open = read?.(f.path);
      const link = open
        ? h('a', { href: '#', onclick: (e: Event) => (e.preventDefault(), open()) }, f.path)
        : h('a', { href: api.fileUrl(kind, id, f.path), target: '_blank', rel: 'noreferrer' }, f.path);
      return h('li', link, h('span.muted', `${kb(f.size)} · ${when(f.modified)}`));
    }),
  );
}

// ---------- Bots ----------

export function botsPage(ctx: Ctx): HTMLElement {
  const { bots, settings, mcps } = ctx.state;
  const grid = h('div.card-grid');
  for (const bot of bots) {
    const mode = bot.mode === 'inherit' ? settings.permissionMode : bot.mode;
    const conn = bot.mcps.filter((id) => mcps.some((m) => m.id === id)).length;
    grid.append(
      h(
        'button.bot-card',
        { onclick: () => ctx.go('bot', bot.id), style: { '--c': bot.color } },
        settings.orchestrator === bot.id ? h('span.crown', { title: t('Orquestrador da equipe') }, t('👑 orquestrador')) : null,
        avatar(bot).canvas,
        h('strong', bot.name),
        h('span.muted', bot.role),
        h(
          'div.chips',
          h('span', { className: `chip ${MODE_INFO[mode].danger ? 'danger' : ''}` }, MODE_INFO[mode].label),
          conn ? h('span.chip', conn === 1 ? t('1 conexão') : t('{n} conexões', { n: conn })) : null,
          bot.helpers.length ? h('span.chip', bot.helpers.length === 1 ? t('1 ajudante') : t('{n} ajudantes', { n: bot.helpers.length })) : null,
        ),
      ),
    );
  }
  grid.append(h('button.bot-card.new', { onclick: () => ctx.go('new') }, h('span.plus', '+'), h('strong', t('Novo bot')), h('span.muted', t('Descreva o que ele faz'))));

  // A bot someone shared as a file. The owner reads what it is told to do before it joins the company.
  const incoming = h('div');
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const preview = (file: BotFile) => {
    const bot = file.bot;
    // The text as it will be stored: what cannot be seen is taken out before the owner reads.
    const clean = readable(file);
    const join = h('button.primary', { type: 'button' }, t('Importar este bot'));
    join.onclick = async () => {
      join.disabled = true;
      try {
        const made = await api.importBot(file);
        await ctx.reload();
        toast(made.hidden ? `${t('{name} entrou para a empresa', { name: made.name })}. ${hiddenNote(made.hidden)}` : t('{name} entrou para a empresa', { name: made.name }));
        ctx.go('bot', made.id);
      } catch (e) {
        toast(errorText(e), 'error');
        join.disabled = false;
      }
    };
    incoming.replaceChildren(
      h(
        'div.panel.import-preview',
        h('h3', t('Importar o bot {name}?', { name: String(bot.name ?? '').slice(0, 30) })),
        h('p.muted', String(bot.role ?? '').slice(0, 50)),
        h('p', t('Leia as instruções antes de importar: é este texto que diz ao bot como agir. Ele entra sem nenhuma conexão e com a autonomia padrão da empresa; você libera o resto depois.')),
        clean.hidden ? h('p.tip', hiddenNote(clean.hidden)) : null,
        h('pre.preview', clean.soul || t('(sem instruções no arquivo)')),
        Array.isArray(bot.helpers) && bot.helpers.length ? h('p.muted', t('Ajudantes que vêm junto: {list}', { list: bot.helpers.map((x) => String(x?.name ?? '')).join(', ').slice(0, 300) })) : null,
        Array.isArray(file.proofs) && file.proofs.length ? h('p.muted', t('Provas que vêm junto: {n}', { n: file.proofs.length })) : null,
        Array.isArray(file.connections) && file.connections.length ? h('p.muted', t('Onde ele foi criado, este bot usava estas conexões: {list}. Elas não vêm no arquivo.', { list: file.connections.map(String).join(', ').slice(0, 300) })) : null,
        h('div.row', join, h('button', { type: 'button', onclick: () => incoming.replaceChildren() }, t('Cancelar'))),
      ),
    );
    incoming.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  picker.onchange = async () => {
    const chosen = picker.files?.[0];
    picker.value = '';
    if (!chosen) return;
    try {
      // A bot file is small: something far bigger is not one.
      if (chosen.size > 400_000) throw new Error('size');
      const file = JSON.parse(await chosen.text()) as BotFile;
      if (!file || file.kodebots !== 'bot' || !file.bot?.name) throw new Error('shape');
      preview(file);
    } catch {
      toast(t('Este arquivo não é um bot do KodeBots. Escolha um arquivo exportado pela tela de um bot.'), 'error');
    }
  };

  return h(
    'div.page',
    pageHead(
      t('Bots'),
      t('Os funcionários da sua empresa. Clique em um para ajustar o que ele faz, o que pode usar e quem o ajuda.'),
      h('div.row', picker, h('button', { type: 'button', title: t('Uma equipe montada para o seu tipo de negócio. Aqui você também importa e exporta um time em arquivo.'), onclick: () => openTeams(ctx) }, t('👥 Times prontos')), h('button', { type: 'button', title: t('Traz um bot que alguém compartilhou com você como arquivo.'), onclick: () => picker.click() }, t('📥 Importar um bot')), h('button.primary', { onclick: () => ctx.go('new') }, t('+ Novo bot'))),
    ),
    incoming,
    settings.orchestrator
      ? null
      : h('div.tip', h('strong', t('Dica: ')), t('escolha um bot como orquestrador (na página dele, aba "Como trabalha") para que ele receba os pedidos e distribua o trabalho entre os colegas.')),
    grid,
  );
}

/** Step one of creating a bot: describe it and let Claude Code analyse the proposal. */
export function newBotPage(ctx: Ctx): HTMLElement {
  const text = h('textarea', {
    rows: 7,
    placeholder: t(
      'Exemplo: quero um bot de RH que leia os currículos que eu colocar na pasta dele, compare com a vaga e me entregue um ranking com justificativa. Ele nunca deve responder candidatos sozinho.',
    ),
  });
  const status = h('div.draft-status');
  const analyse = h('button.primary', t('Analisar com o Claude Code'));
  const blank = h('button', t('Começar em branco'));
  let abort: AbortController | null = null;

  analyse.onclick = async () => {
    if (abort) return abort.abort();
    if (!text.value.trim()) return toast(t('Descreva o que o bot deve fazer'), 'error');
    if (!ctx.state.claude.found) return toast(t('Claude Code não encontrado neste computador'), 'error');
    abort = new AbortController();
    analyse.textContent = t('Cancelar');
    blank.disabled = true;
    const thinker = avatar({ id: 'draft', name: '', role: '', color: '#6b4eff', shape: 'blob' }, 72);
    thinker.bot.mood = 'think';
    status.replaceChildren(thinker.canvas, h('p', t('O Claude Code está analisando a proposta e escrevendo o resumo, as salvaguardas, os ajudantes e a personalidade do bot. Costuma levar de 20 a 60 segundos.')));
    try {
      const draft = await api.draft(text.value, abort.signal);
      void editBot(ctx, null, draft);
    } catch (e) {
      if (!abort.signal.aborted) toast(errorText(e), 'error');
      status.replaceChildren();
    } finally {
      abort = null;
      analyse.textContent = t('Analisar com o Claude Code');
      blank.disabled = false;
    }
  };
  blank.onclick = () => void editBot(ctx, null, null);

  return h(
    'div.page.narrow',
    pageHead(t('Novo bot'), t('Explique com as suas palavras o que esse funcionário deve fazer. O seu Claude Code analisa a proposta e devolve um resumo, as regras, os ajudantes e a personalidade do bot para você revisar.')),
    h('div.panel', field(t('O que esse bot deve fazer?'), text), h('div.row', analyse, blank), status),
    h('button.link', { onclick: () => ctx.go('bots') }, t('← Voltar para os bots')),
  );
}

function helperEditor(bot: BotRec): HTMLElement {
  const list = h('div.stack');
  const draw = () => {
    list.replaceChildren();
    if (!bot.helpers.length) list.append(h('p.muted', t('Nenhum ajudante ainda. Adicione um dos modelos abaixo ou crie o seu.')));
    bot.helpers.forEach((hp, i) => {
      const name = h('input', { value: hp.name, maxLength: 30, oninput: () => (hp.name = name.value) });
      const desc = h('input', { value: hp.description, maxLength: 240, oninput: () => (hp.description = desc.value) });
      const prompt = h('textarea', { rows: 5, value: hp.prompt, oninput: () => (hp.prompt = prompt.value) });
      list.append(
        h(
          'div.helper',
          h('div.helper-head', h('span.mini-bot', { style: { '--c': bot.color } }), h('strong', hp.name || t('Ajudante')), h('button.danger.small', { type: 'button', onclick: () => (bot.helpers.splice(i, 1), draw()) }, t('Excluir'))),
          h('div.grid2', field(t('Nome'), name), field(t('Quando o bot deve chamar'), desc)),
          field(t('Instruções do ajudante'), prompt),
        ),
      );
    });
  };
  draw();
  const add = (hp: Omit<Helper, 'id'>) => {
    if (bot.helpers.length >= 8) return toast(t('No máximo 8 ajudantes por bot'), 'error');
    if (bot.helpers.some((x) => x.name === hp.name)) return toast(t('Esse ajudante já está na lista'), 'error');
    bot.helpers.push({ id: '', ...hp });
    draw();
  };
  return h(
    'div.panel',
    h('h3', t('Ajudantes deste bot')),
    h('p.muted', t('Ajudantes são funcionários do próprio bot (subagentes do Claude Code). Ele chama um ajudante para levantar contexto, dividir o trabalho ou conferir o resultado antes de entregar. No escritório eles aparecem como miniaturas ao lado do bot.')),
    list,
    h(
      'div.row',
      ...HELPER_PRESETS.map(({ icon, ...hp }) => h('button', { type: 'button', onclick: () => add(hp) }, `${icon} + ${hp.name}`)),
      h('button', { type: 'button', onclick: () => add({ name: t('Ajudante {n}', { n: bot.helpers.length + 1 }), description: '', prompt: t('Você ajuda o bot com…') }) }, t('+ Personalizado')),
    ),
  );
}

/** Opens the editor for a saved bot (by id) or for a new one, optionally from a draft. */
export async function editBot(ctx: Ctx, id: string | null, draft: Draft | null) {
  const host = document.getElementById('page')!;
  let edited = false;
  const mark = () => (edited = true);
  host.addEventListener('input', mark);
  host.addEventListener('change', mark);
  leave.dirty = () => {
    if (!edited) return false;
    return host.isConnected && !!host.querySelector('.editor-side');
  };
  const { settings, mcps } = ctx.state;
  let bot: BotRec;
  if (id) {
    try {
      bot = await api.bot(id);
    } catch (e) {
      toast(errorText(e), 'error');
      return ctx.go('bots');
    }
  } else {
    const used = new Set(ctx.state.bots.map((b) => b.color));
    bot = {
      id: '',
      name: draft?.name || t('Novo bot'),
      role: draft?.role || t('Assistente'),
      color: COLORS.find((c) => !used.has(c)) ?? COLORS[0],
      shape: SHAPES[ctx.state.bots.length % SHAPES.length].id,
      mode: 'inherit',
      model: '',
      mcps: [],
      helpers: draft?.helpers ?? [],
      soul: draft?.soul || t('# Novo bot\n\n## Missão\n\n## Como trabalha\n\n## Regras e salvaguardas\n\n## Tom de voz\n'),
    };
  }
  let orchestrator = !!id && settings.orchestrator === id;
  // A ready-made helper nobody rewrote is shown in today's language, not in the one of the day it was added.
  bot.helpers = bot.helpers.map((helper) => {
    const same = (a: string, b: string) => !!sourceOf(a) && sourceOf(a) === sourceOf(b);
    const preset = HELPER_PRESETS.find((p) => same(p.name, helper.name) && same(p.prompt, helper.prompt));
    return preset ? { ...helper, name: preset.name, description: same(preset.description, helper.description) ? preset.description : helper.description, prompt: preset.prompt } : helper;
  });

  const preview = h('div.avatar-slot');
  const paint = () => preview.replaceChildren(avatar({ ...bot, id: bot.id || 'new' }, 150).canvas);
  paint();

  const name = h('input', { value: bot.name, maxLength: 30, oninput: () => (bot.name = name.value) });
  const role = h('input', { value: bot.role, maxLength: 50, oninput: () => (bot.role = role.value) });

  const swatches = h('div.swatches');
  const drawSwatches = () =>
    swatches.replaceChildren(
      ...COLORS.map((c) =>
        h('button', {
          type: 'button',
          className: `swatch ${c === bot.color ? 'on' : ''}`,
          style: { background: c },
          title: COLOR_NAMES[c] ?? c,
          ariaLabel: COLOR_NAMES[c] ?? c,
          onclick: () => {
            bot.color = c;
            drawSwatches();
            paint();
          },
        }),
      ),
    );
  drawSwatches();
  const shapes = segmented(SHAPES, bot.shape, (s) => {
    bot.shape = s;
    paint();
  });

  const soul = h('textarea.soul', { value: bot.soul ?? '', spellcheck: false, oninput: () => (bot.soul = soul.value) });
  // What the bot learned. Only the server writes here after the adversary agrees; the owner can correct it.
  const memory = h('textarea.memory', { value: bot.memory ?? '', spellcheck: false, rows: 6, placeholder: t('Nada ainda. As lições que o bot aprender ao trabalhar aparecem aqui.'), oninput: () => (bot.memory = memory.value) });

  // The instructions in the bot's folder are not the ones the owner saved: the owner picks which text is valid.
  const decideSoul = async (action: 'approve' | 'restore') => {
    if (!id) return;
    try {
      await api.decideSoul(id, action);
      leave.dirty = null;
      toast(action === 'approve' ? t('Pronto: {name} passa a trabalhar com o texto novo.', { name: bot.name }) : t('Pronto: as instruções voltaram ao texto que você tinha salvado. O texto recusado foi para a lixeira.'));
      void editBot(ctx, id, null);
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };
  const soulBanner = bot.soulPending
    ? h(
        'div.notice.warn.company-banner',
        h('span.notice-icon', '📝'),
        h(
          'div.notice-text',
          h('strong', t('As instruções de {name} foram alteradas fora do aplicativo', { name: bot.name })),
          h('p', t('Pode ter sido o próprio bot ou outro programa. {name} continua trabalhando com o texto que você salvou por último, que é o que aparece abaixo. Leia o texto encontrado e escolha qual vale.', { name: bot.name })),
          h('details.soul-found', h('summary', t('Ver o texto encontrado na pasta do bot')), h('pre', bot.soulFound ?? '')),
          h('div.row', h('button.small.primary', { type: 'button', onclick: () => void decideSoul('approve') }, t('Usar o texto novo')), h('button.small', { type: 'button', onclick: () => void decideSoul('restore') }, t('Voltar ao texto que eu salvei'))),
        ),
      )
    : null;

  // ----- how it works -----
  const modeHint = h('span.field-hint');
  const mode = h('select', {
    onchange: () => {
      bot.mode = mode.value as BotRec['mode'];
      showModeHint();
    },
  });
  mode.append(h('option', { value: 'inherit' }, t('Padrão da empresa ({name})', { name: MODE_INFO[settings.permissionMode].label })), ...MODES.map((m) => h('option', { value: m }, MODE_INFO[m].label)));
  mode.value = bot.mode;
  const showModeHint = () => {
    const effective = bot.mode === 'inherit' ? settings.permissionMode : bot.mode;
    modeHint.textContent = MODE_INFO[effective].text;
    modeHint.classList.toggle('danger', !!MODE_INFO[effective].danger);
  };
  showModeHint();
  const defaultModel = MODELS.find((m) => m.id === settings.model)?.label ?? settings.model;
  const model = modelSelect(bot.model, (v) => (bot.model = v), settings.model ? t('Padrão da empresa ({name})', { name: defaultModel }) : t('Padrão da empresa (o do Claude Code)'));
  const current = ctx.state.bots.find((b) => b.id === settings.orchestrator);

  const workTab = h(
    'div.stack',
    h(
      'div.panel',
      h('h3', t('Papel na equipe')),
      toggle(
        t('Este bot é o orquestrador'),
        orchestrator,
        (v) => (orchestrator = v),
        t('O orquestrador recebe os seus pedidos, decide quem faz o quê, passa as tarefas para os colegas e junta os resultados. Só um bot pode ter esse papel.'),
      ),
      current && current.id !== id ? h('p.muted', t('Hoje o orquestrador é {name}. Ligar aqui troca o papel para este bot.', { name: current.name })) : null,
    ),
    h('div.panel', h('h3', t('Autonomia e modelo')), h('div.grid2', h('div.field', field(t('Quanto ele pode agir sozinho'), mode), modeHint), field(t('Modelo'), model, t('Modelos maiores pensam melhor e gastam mais do seu plano.')))),
  );

  // ----- connections -----
  const connList = h('div.stack');
  const drawConns = () => {
    connList.replaceChildren();
    if (!mcps.length) {
      connList.append(h('p.muted', t('Nenhuma conexão cadastrada ainda.')), h('div.row', h('button', { type: 'button', onclick: () => ctx.go('mcps') }, t('Abrir o catálogo de conexões'))));
    }
    for (const m of mcps) {
      const on = bot.mcps.includes(m.id);
      connList.append(
        h(
          'div.conn-row',
          h('span.conn-icon', m.icon),
          h(
            'div.conn-text',
            toggle(
              m.label,
              on,
              (v) => {
                bot.mcps = bot.mcps.filter((x) => x !== m.id);
                if (v) bot.mcps.push(m.id);
                drawConns();
              },
              !on
                ? t('Sem acesso.')
                : bot.name
                  ? t('{name} enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.', { name: bot.name })
                  : t('Este bot enxerga esta conexão. O que pode fazer nela se escolhe em Ajustes, na aba Conexões.'),
            ),
          ),
        ),
      );
    }
  };
  drawConns();
  const connTab = h(
    'div.panel',
    h('h3', t('Conexões que este bot pode usar')),
    h('p.muted', t('Cada bot só enxerga as conexões ligadas aqui. "Acesso total" libera todas as ferramentas da conexão para ele, sem precisar de regra.')),
    connList,
  );

  // ----- files -----
  const filesTab = h('div.panel', h('h3', t('Arquivos que este bot produziu')), h('p.muted', t('Carregando…')));
  if (id) {
    api
      .files(id)
      .then((files) =>
        filesTab.replaceChildren(
          h('h3', t('Arquivos que este bot produziu')),
          fileList('bots', id, files, t('Nada ainda. O que ele criar ao trabalhar aparece aqui.')),
          h('div.row', h('button', { type: 'button', onclick: () => api.open('bot', id).catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir a pasta dele')), h('span.muted.path', bot.dir ?? '')),
        ),
      )
      .catch(() => filesTab.replaceChildren(h('p.muted', t('Não foi possível listar os arquivos.'))));
  }

  const save = h('button.primary', id ? t('Salvar') : t('Criar bot'));
  save.onclick = async () => {
    save.disabled = true;
    try {
      const saved = id ? await api.updateBot(bot) : await api.createBot(bot);
      leave.dirty = null;
      const was = settings.orchestrator === saved.id;
      if (orchestrator !== was) await api.saveSettings({ orchestrator: orchestrator ? saved.id : '' });
      await ctx.reload();
      toast(id ? t('Bot salvo') : t('{name} entrou para a empresa', { name: saved.name }));
      ctx.go('bots');
    } catch (e) {
      toast(errorText(e), 'error');
      save.disabled = false;
    }
  };

  const remove = id
    ? h(
        'button.danger',
        {
          onclick: async () => {
            if (!confirm(t('Excluir {name}? A pasta dele vai para a lixeira do KodeBots e pode ser recuperada.', { name: bot.name }))) return;
            try {
              await api.deleteBot(id);
              await ctx.reload();
              ctx.go('bots');
            } catch (e) {
              toast(errorText(e), 'error');
            }
          },
        },
        t('Excluir'),
      )
    : null;

  /** Saves the bot as a file to share: who it is and how it works, nothing of this company. */
  const share = id
    ? h(
        'button',
        {
          type: 'button',
          title: t('Salva este bot em um arquivo para você compartilhar. Vão as instruções, os ajudantes e as provas. Não vão a memória, as conversas, as permissões, as conexões nem as credenciais.'),
          onclick: async () => {
            try {
              // Where a credential seems to be is shown before the file exists, never the value.
              const { places } = await api.exportBotPlaces(id);
              if (places.length && !confirm(t('Parece haver uma senha, uma chave ou outra credencial neste bot ({places}). Quem receber o arquivo vai poder ler. Salvar o arquivo assim mesmo?', { places: places.join('; ') }))) return;
              const file = await api.exportBot(id);
              const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })), download: `${id}.kodebot.json` });
              document.body.append(link);
              link.click();
              link.remove();
              setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
              toast(t('Arquivo do bot salvo na sua pasta de downloads. As instruções vão no arquivo: confira se não há nada particular nelas antes de compartilhar.'));
            } catch (e) {
              toast(errorText(e), 'error');
            }
          },
        },
        t('📤 Exportar'),
      )
    : null;

  const proposal = draft
    ? h(
        'div.panel.proposal',
        h('span.tag', t('proposta do Claude Code')),
        h('p.summary', draft.summary),
        draft.rules.length ? h('h3', t('Regras e salvaguardas')) : null,
        draft.rules.length ? h('ul', ...draft.rules.map((r) => h('li', r))) : null,
        draft.skills.length ? h('h3', t('Habilidades sugeridas')) : null,
        draft.skills.length ? h('ul', ...draft.skills.map((r) => h('li', r))) : null,
        draft.helpers.length ? h('p.muted', t('Também sugeriu {n} ajudante(s): {names}. Veja na aba Ajudantes.', { n: draft.helpers.length, names: draft.helpers.map((x) => x.name).join(', ') })) : null,
        h('p.muted', t('Nada disso vale até você criar o bot. Ajuste o que quiser nas abas abaixo.')),
      )
    : null;

  const profileTab = h(
    'div.editor',
    h('div.editor-side', h('div.panel', preview, field(t('Nome'), name), field(t('Função'), role), field(t('Cor'), swatches), field(t('Formato'), shapes))),
    h(
      'div.editor-main',
      h('div.panel.grow', h('div.soul-head', h('h3', t('Personalidade e regras')), h('span.muted', t('Quem é este bot, como trabalha e o que nunca faz. Ele lê isto antes de cada tarefa.'))), soul),
      id
        ? h(
            'div.panel',
            h('div.soul-head', h('h3', t('O que este bot aprendeu')), h('span.muted', t('Lições que ele guardou ao trabalhar. Só entram aqui depois de conferidas. Ele lê isto antes de cada tarefa, e você pode corrigir ou apagar.'))),
            memory,
          )
        : null,
    ),
  );

  host.replaceChildren(
    h(
      'div.page',
      pageHead(
        id ? bot.name : t('Revisar e criar'),
        id ? t('Ajuste a aparência, as regras, as conexões e os ajudantes deste bot.') : t('Confira a proposta, ajuste o que quiser e crie o bot.'),
        h('div.row', remove, share, id ? h('button', { onclick: () => ctx.work({ bot: id }) }, t('Dar uma tarefa')) : null, h('button', { onclick: () => ((leave.dirty = null), ctx.go('bots')) }, t('Cancelar')), save),
      ),
      proposal,
      soulBanner,
      tabs([
        { label: t('Perfil'), body: profileTab },
        { label: t('Como trabalha'), body: workTab },
        { label: t('Conexões ({n})', { n: bot.mcps.length }), body: connTab },
        { label: t('Ajudantes ({n})', { n: bot.helpers.length }), body: helperEditor(bot) },
        ...(id ? [{ label: t('Provas'), body: proofsTab(id, bot.name), id: 'proofs' }, { label: t('Arquivos'), body: filesTab }] : []),
      ]),
    ),
  );
}
