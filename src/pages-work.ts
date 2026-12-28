import { api, type SessionInfo, type Task, type TaskStatus } from './api';
import { dayKey, h, toast } from './dom';
import { localeTag, t } from './i18n';
import { plainMd, renderMd } from './md';

function copyButton(text: string) {
  const b = h('button.copy', { type: 'button' }, t('Copiar'));
  b.onclick = () =>
    void navigator.clipboard.writeText(text).then(
      () => {
        b.textContent = t('Copiado ✓');
        setTimeout(() => (b.textContent = t('Copiar')), 1800);
      },
      () => (b.textContent = t('Não consegui copiar')),
    );
  return b;
}
import { avatar, errorText, field, fileList, pageHead, when, type Ctx, tabs } from './pages';
import { AUTORUN_KEY, MODES, openModes } from './modes';

/** Projects whose tasks are being run one after the other. Module level so the run survives leaving the page. */
const chains = new Set<string>();

/** The request a bot receives for a task of the board. The owner reads it later in the history. */
const boardRequest = (task: Pick<Task, 'title' | 'detail'>) => `${t('Tarefa do quadro do projeto: {title}', { title: task.title })}${task.detail ? `\n\n${task.detail}` : ''}`;

/** Runs the tasks of a project in order and stops at the first one that needs the owner. */
async function runChain(ctx: Ctx, projectId: string, onchange: () => void) {
  if (chains.has(projectId)) return;
  chains.add(projectId);
  let done = 0;
  let flagged = 0;
  let approved = 0;
  try {
    while (chains.has(projectId)) {
      const next = (await api.tasks(projectId)).find((task) => task.status === 'todo');
      if (!next) {
        const waiting = done - approved;
        // Each piece is a whole phrase, so a translation can keep its own word order.
        const parts = [
          t('{n} etapa(s) feitas', { n: done }),
          approved ? t('{n} já aprovada(s) pelo conferente', { n: approved }) : '',
          waiting ? t('{n} para você conferir', { n: waiting }) : '',
        ]
          .filter(Boolean)
          .join(', ');
        toast(!done ? t('Não há tarefas em "A fazer"') : flagged ? t('Pronto: {parts} ({n} com observação do conferente).', { parts, n: flagged }) : t('Pronto: {parts}.', { parts }));
        break;
      }
      if (next.bot === 'voce') {
        toast(t('Agora é com você: "{title}". A sequência continua quando você concluir.', { title: next.title }));
        break;
      }
      const bot = next.bot || ctx.state.settings.orchestrator || ctx.state.bots[0]?.id;
      if (!bot) {
        toast(t('Crie um bot primeiro'), 'error');
        break;
      }
      await api.saveTasks(projectId, { id: next.id, bot, status: 'doing' });
      onchange();
      await ctx.delegate({ bot, project: projectId, taskId: next.id, task: boardRequest(next) });
      const after = (await api.tasks(projectId)).find((task) => task.id === next.id);
      onchange();
      // A later step builds on this one, so a step that failed stops the line.
      // A remark from the checker does not: the owner reviews it at the end.
      if (!after || (after.status !== 'review' && after.status !== 'done')) {
        toast(t('A sequência parou em "{title}": a etapa travou. Veja o motivo no cartão.', { title: next.title }), 'error');
        break;
      }
      done++;
      if (after.status === 'done') approved++;
      if (after.check?.startsWith('ajuste')) flagged++;
    }
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    chains.delete(projectId);
    onchange();
  }
}

const tokens = (n: number) => t('{n} tokens', { n: n.toLocaleString(localeTag()) });

function sessionRow(ctx: Ctx, s: SessionInfo) {
  const bot = ctx.state.bots.find((b) => b.id === s.botId);
  const project = ctx.state.projects.find((p) => p.id === s.projectId);
  return h(
    'button.session-row',
    { onclick: () => ctx.go('session', s.id) },
    bot ? avatar(bot, 44).canvas : h('span.cat-icon', '💬'),
    h(
      'div.conn-text',
      h('strong', s.title),
      h(
        'span.muted',
        [s.botName, s.team ? t('com a equipe') : '', s.phone ? t('pedida pelo celular') : '', project ? t('projeto {name}', { name: project.name }) : '', when(s.updated), s.turns === 1 ? t('1 pedido') : t('{n} pedidos', { n: s.turns }), tokens(s.tokens)].filter(Boolean).join(' · '),
      ),
      s.last ? h('span.preview-line', plainMd(s.last)) : null,
    ),
  );
}

// ---------- Projetos ----------

export function projectsPage(ctx: Ctx): HTMLElement {
  const grid = h('div.card-grid.wide');
  for (const p of ctx.state.projects) {
    grid.append(
      h('button.project-card', { onclick: () => ctx.go('project', p.id) }, h('span.cat-icon', '📁'), h('strong', p.name), h('span.muted', p.summary || t('Sem resumo')), h('span.muted', t('Criado em {date}', { date: when(p.created) }))),
    );
  }
  grid.append(h('button.project-card.new', { onclick: () => ctx.go('new-project') }, h('span.plus', '+'), h('strong', t('Novo projeto')), h('span.muted', t('Descreva o que você quer entregar'))));
  return h(
    'div.page',
    pageHead(
      t('Projetos'),
      t('Um projeto junta a proposta, os arquivos entregues e as conversas sobre um mesmo trabalho. Os bots leem a proposta antes de cada tarefa do projeto.'),
      h('div.row', h('button', { onclick: () => openModes(ctx) }, t('✨ Começar por um objetivo')), h('button.primary', { onclick: () => ctx.go('new-project') }, t('+ Novo projeto'))),
    ),
    h('div.mode-strip', ...MODES.map((m) => h('button.mode-pill', { type: 'button', title: m.text, onclick: () => openModes(ctx, m.id) }, `${m.icon} ${m.title}`))),
    grid,
  );
}

export function newProjectPage(ctx: Ctx): HTMLElement {
  const name = h('input', { placeholder: t('ex.: Site novo da padaria'), maxLength: 60 });
  const text = h('textarea', {
    rows: 6,
    placeholder: t('Exemplo: quero um site simples de uma página para a padaria, com cardápio, horário, mapa e botão de WhatsApp. Precisa ficar pronto para eu publicar.'),
  });
  const status = h('div.draft-status');
  const generate = h('button.primary', t('Escrever a proposta com o Claude Code'));
  const blank = h('button', t('Criar com proposta em branco'));
  let abort: AbortController | null = null;

  const create = async (input: { name: string; summary?: string; proposal?: string }) => {
    const project = await api.createProject(input);
    await ctx.reload();
    toast(t('Projeto criado'));
    ctx.go('project', project.id);
  };
  generate.onclick = async () => {
    if (abort) return abort.abort();
    if (!text.value.trim()) return toast(t('Descreva o projeto'), 'error');
    if (!ctx.state.claude.found) return toast(t('Claude Code não encontrado neste computador'), 'error');
    abort = new AbortController();
    generate.textContent = t('Cancelar');
    blank.disabled = true;
    status.replaceChildren(h('p', t('O Claude Code está escrevendo a proposta: objetivo, escopo, entregas, etapas e quem faz o quê. Costuma levar de 20 a 60 segundos.')));
    try {
      const d = await api.draftProject(text.value, abort.signal);
      await create({ name: name.value.trim() || d.name || t('Projeto'), summary: d.summary, proposal: d.proposal });
    } catch (e) {
      if (!abort.signal.aborted) toast(errorText(e), 'error');
      status.replaceChildren();
    } finally {
      abort = null;
      generate.textContent = t('Escrever a proposta com o Claude Code');
      blank.disabled = false;
    }
  };
  blank.onclick = () => {
    if (!name.value.trim()) return toast(t('Dê um nome para o projeto'), 'error');
    create({ name: name.value.trim(), summary: text.value.trim().slice(0, 200) }).catch((e) => toast(errorText(e), 'error'));
  };

  return h(
    'div.page.narrow',
    pageHead(t('Novo projeto'), t('Conte o que você quer entregar. O Claude Code transforma isso em uma proposta que você revisa e que os bots seguem.')),
    h('div.panel', field(t('Nome do projeto'), name), field(t('O que você quer com este projeto?'), text), h('div.row', generate, blank), status),
    h('button.link', { onclick: () => ctx.go('projects') }, t('← Voltar para os projetos')),
  );
}

export async function projectPage(ctx: Ctx, id: string) {
  const host = document.getElementById('page')!;
  let project;
  try {
    project = await api.project(id);
  } catch (e) {
    toast(errorText(e), 'error');
    return ctx.go('projects');
  }
  let proposal = project.proposal ?? '';
  const view = h('div.panel.grow');
  const showRead = () =>
    view.replaceChildren(
      h('div.row.between', h('h3', t('Proposta')), h('button', { onclick: showEdit }, t('Editar'))),
      proposal.trim() ? renderMd(proposal) : h('p.muted', t('A proposta está vazia.')),
    );
  const showEdit = () => {
    const area = h('textarea.soul', { value: proposal, spellcheck: false });
    view.replaceChildren(
      h(
        'div.row.between',
        h('h3', t('Proposta')),
        h(
          'div.row',
          h('button', { onclick: showRead }, t('Cancelar')),
          h(
            'button.primary',
            {
              onclick: async () => {
                try {
                  await api.updateProject(id, { proposal: area.value });
                  proposal = area.value;
                  toast(t('Proposta salva'));
                  showRead();
                } catch (e) {
                  toast(errorText(e), 'error');
                }
              },
            },
            t('Salvar'),
          ),
        ),
      ),
      area,
    );
  };
  showRead();

  const history = h('div.stack', h('p.muted', t('Carregando…')));
  const noFiles = t('Nada ainda. O que os bots salvarem na pasta do projeto aparece aqui.');
  // A Markdown delivery opens in the notebook, where titles and tables are shown formatted.
  const inNotebook = (file: string) => (/\.md$/i.test(file) ? () => ctx.go('notes', `Projetos/${id}/${file}`) : null);
  const deliveries = h('div', fileList('projects', id, project.files ?? [], noFiles, inNotebook));
  // The bots deliver while this page is open: the lists are read again every time the tab is shown.
  const refreshDeliveries = () => {
    api
      .project(id)
      .then((fresh) => deliveries.replaceChildren(fileList('projects', id, fresh.files ?? [], noFiles, inNotebook)))
      .catch(() => undefined);
    api
      .sessions()
      .then((all) => {
        const mine = all.filter((s) => s.projectId === id);
        history.replaceChildren(...(mine.length ? mine.map((s) => sessionRow(ctx, s)) : [h('p.muted', t('Nenhuma conversa neste projeto ainda.'))]));
      })
      .catch(() => history.replaceChildren(h('p.muted', t('Não foi possível carregar.'))));
  };

  host.replaceChildren(
    h(
      'div.page',
      pageHead(
        project.name,
        project.summary || t('Projeto da empresa.'),
        h(
          'div.row',
          h(
            'button.danger',
            {
              onclick: async () => {
                if (!confirm(t('Excluir o projeto {name}? A pasta vai para a lixeira do KodeBots.', { name: project.name }))) return;
                await api.deleteProject(id).catch((e) => toast(errorText(e), 'error'));
                await ctx.reload();
                ctx.go('projects');
              },
            },
            t('Excluir'),
          ),
          h('button', { onclick: () => api.open('project', id).catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir a pasta')),
          h('button.primary', { onclick: () => ctx.work({ project: id }) }, t('Trabalhar neste projeto')),
        ),
      ),
      tabs([
        { label: t('🗂️ Quadro de tarefas'), body: taskBoard(ctx, id, () => proposal) },
        { label: t('📄 Proposta'), body: view },
        {
          label: t('📦 Entregas e conversas'),
          body: h('div.grid2', h('div.panel', h('h3', t('Entregas')), deliveries), h('div.panel', h('h3', t('Conversas do projeto')), history)),
          onShow: refreshDeliveries,
        },
      ]),
    ),
  );
}

// ---------- Histórico ----------

export function historyPage(ctx: Ctx): HTMLElement {
  const list = h('div.stack', h('p.muted', t('Carregando…')));
  const botFilter = h('select', { onchange: () => draw() }, h('option', { value: '' }, t('Todos os bots')), ...ctx.state.bots.map((b) => h('option', { value: b.id }, b.name)));
  const search = h('input', { type: 'search', placeholder: t('Procurar nas conversas…'), oninput: () => draw() });
  let all: SessionInfo[] = [];
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = all.filter((s) => (!botFilter.value || s.botId === botFilter.value) && (!q || `${s.title} ${s.last}`.toLowerCase().includes(q)));
    list.replaceChildren(
      ...(shown.length
        ? shown.map((s) => sessionRow(ctx, s))
        : [h('div.panel.empty-state', h('p', all.length ? t('Nada encontrado.') : t('Nenhuma conversa ainda. Cada tarefa que você delegar no escritório fica guardada aqui.')))]),
    );
  };
  api
    .sessions()
    .then((s) => {
      all = s;
      draw();
    })
    .catch(() => list.replaceChildren(h('p.muted', t('Não foi possível carregar o histórico.'))));

  return h(
    'div.page.narrow',
    pageHead(
      t('Histórico'),
      t('Todas as conversas com os bots. Você pode reler, continuar de onde parou ou abrir a nota em Markdown.'),
      h('button', { onclick: () => api.open('vault').catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir as notas')),
    ),
    h('div.cat-filter', search, botFilter),
    list,
  );
}

export async function sessionPage(ctx: Ctx, id: string) {
  const host = document.getElementById('page')!;
  let s;
  try {
    s = await api.session(id);
  } catch (e) {
    toast(errorText(e), 'error');
    return ctx.go('history');
  }
  const nameOf = (botId: string) => ctx.state.bots.find((b) => b.id === botId)?.name ?? botId;
  const project = ctx.state.projects.find((p) => p.id === s.projectId);
  const alive = ctx.state.bots.some((b) => b.id === s.botId);

  host.replaceChildren(
    h(
      'div.page.narrow',
      pageHead(
        s.title,
        [s.botName, s.team ? t('com a equipe') : '', s.phone ? t('pedida pelo celular') : '', project ? t('projeto {name}', { name: project.name }) : '', t('iniciada em {date}', { date: when(s.created) }), tokens(s.tokens)].filter(Boolean).join(' · '),
        h(
          'div.row',
          h(
            'button.danger',
            {
              onclick: async () => {
                if (!confirm(t('Excluir esta conversa do histórico? A nota dela também é excluída e não dá para desfazer.'))) return;
                await api.deleteSession(id).catch((e) => toast(errorText(e), 'error'));
                ctx.go('history');
              },
            },
            t('Excluir'),
          ),
          alive ? h('button.primary', { onclick: () => ctx.work({ bot: s.botId, session: { id: s.id, title: s.title } }) }, t('Continuar esta conversa')) : null,
        ),
      ),
      ...s.turns.map((turn) =>
        h(
          'div.panel',
          h('div.turn-task', h('span.tag', t('você · {date}', { date: when(turn.at) })), h('p', turn.task)),
          turn.steps.length
            ? h(
                'details.advanced',
                h('summary', turn.steps.length === 1 ? t('Ver o passo') : t('Ver os {n} passos', { n: turn.steps.length })),
                h('ul.steps-list', ...turn.steps.map((st) => h('li', { className: st.kind }, h('strong', nameOf(st.bot)), ' ', st.text))),
              )
            : null,
          h(
            'div',
            { className: `turn-result ${turn.ok ? '' : 'failed'}` },
            h('span.tag', [s.botName, turn.ok ? '' : t('não concluiu'), tokens(turn.tokens)].filter(Boolean).join(' · ')),
            renderMd(turn.result || t('(sem texto de resposta)')),
            copyButton(turn.result ?? ''),
          ),
        ),
      ),
      s.note ? h('p.muted', t('Nota desta conversa: {path}', { path: `${ctx.state.vault}\\Sessoes\\${s.note}` })) : null,
      h('button.link', { onclick: () => ctx.go('history') }, t('← Voltar para o histórico')),
    ),
  );
}

// ---------- task board ----------

const COLUMNS: { id: TaskStatus; label: string; hint: string; also?: TaskStatus }[] = [
  { id: 'todo', label: t('A fazer'), hint: t('Ainda não começou') },
  { id: 'doing', label: t('Fazendo'), hint: t('Um bot está trabalhando') },
  { id: 'review', label: t('Para você conferir'), hint: t('O bot terminou ou travou'), also: 'blocked' },
  { id: 'done', label: t('Concluído'), hint: t('Você aprovou') },
];

/** Kanban of a project: write tasks, hand each one to a bot, follow the work and approve the result. */
function taskBoard(ctx: Ctx, projectId: string, proposal: () => string): HTMLElement {
  const board = h('div.board');
  const root = h('div.stack');
  let tasks: Task[] = [];
  const bots = () => ctx.state.bots;
  const fail = (e: unknown) => toast(errorText(e), 'error');
  const save = async (body: Parameters<typeof api.saveTasks>[1]) => {
    try {
      tasks = await api.saveTasks(projectId, body);
    } catch (e) {
      fail(e);
    }
    draw();
  };
  const load = async () => {
    tasks = await api.tasks(projectId).catch(() => tasks);
    draw();
  };
  const run = (task: Task) => {
    const bot = (task.bot === 'voce' ? '' : task.bot) || ctx.state.settings.orchestrator || bots()[0]?.id;
    if (!bot) return toast(t('Crie um bot primeiro'), 'error');
    task.status = 'doing';
    task.bot = bot;
    draw();
    void save({ id: task.id, bot, status: 'doing' }).then(() => ctx.delegate({ bot, project: projectId, taskId: task.id, task: boardRequest(task) }).then(load));
  };

  const card = (task: Task) => {
    const bot = bots().find((b) => b.id === task.bot);
    const who = h(
      'select.who',
      { title: t('Quem faz'), onchange: () => void save({ id: task.id, bot: who.value }) },
      h('option', { value: '' }, t('Escolher bot…')),
      h('option', { value: 'voce' }, t('👤 Você')),
      ...bots().map((b) => h('option', { value: b.id }, b.name)),
    );
    const mine = task.bot === 'voce';
    const late = !!task.due && task.status !== 'done' && task.due < dayKey();
    const due = h('input.due', { type: 'date', title: t('Prazo'), value: task.due ?? '', onchange: () => void save({ id: task.id, due: due.value }) });
    who.value = task.bot;
    who.disabled = task.status === 'doing';
    const actions: (HTMLElement | null)[] = [];
    if (task.status === 'todo')
      actions.push(mine ? h('button.small.primary', { onclick: () => void save({ id: task.id, status: 'done' }) }, t('✓ Concluir')) : h('button.small.primary', { onclick: () => run(task) }, t('▶ Delegar')));
    // Delegated to a bot that is still on another task: it has not started, and the card says so.
    const inLine = task.status === 'doing' && ctx.queued(task.id);
    if (task.status === 'doing')
      actions.push(
        inLine ? h('span.working.queued', { title: t('{name} ainda está em outra tarefa. Esta começa assim que ele terminar.', { name: bot?.name ?? 'Bot' }) }, t('⏳ Na fila de {name}', { name: bot?.name ?? 'Bot' })) : h('span.working', t('{name} trabalhando…', { name: bot?.name ?? 'Bot' })),
        h('button.small', { onclick: () => ctx.go('office') }, t('Ver no escritório')),
      );
    if (task.status === 'review' || task.status === 'blocked') {
      actions.push(
        h('button.small.primary', { onclick: () => void save({ id: task.id, status: 'done' }) }, t('✓ Aprovar')),
        task.sessionId ? h('button.small', { onclick: () => ctx.go('session', task.sessionId) }, t('Ver conversa')) : null,
        task.sessionId && task.bot ? h('button.small', { onclick: () => ctx.work({ bot: task.bot, session: { id: task.sessionId, title: task.title } }) }, t('↩ Pedir ajuste')) : null,
        h('button.small', { onclick: () => run(task) }, t('↻ Refazer')),
      );
    }
    if (task.status === 'done' && task.sessionId) actions.push(h('button.small', { onclick: () => ctx.go('session', task.sessionId) }, t('Ver conversa')));
    // The verdict starts with a fixed prefix (ok / ajuste) that the code reads; only the words around it are translated.
    const remark = task.check ? task.check.replace(/^(ok|ajuste):\s*/, '') : '';
    const node = h(
      'div',
      { className: `task-card ${task.status}${inLine ? ' queued' : ''}`, draggable: task.status !== 'doing' },
      h(
        'div.task-top',
        h(
          'strong.task-title',
          {
            title: t('Clique para mudar o título'),
            onclick: () => {
              const next = prompt(t('Título da tarefa'), task.title)?.trim();
              if (next && next !== task.title) void save({ id: task.id, title: next });
            },
          },
          task.title,
        ),
        h(
          'button.x',
          {
            title: t('Excluir a tarefa'),
            onclick: () => {
              if (confirm(t('Excluir a tarefa "{title}"?', { title: task.title }))) void save({ remove: task.id });
            },
          },
          '×',
        ),
      ),
      // Long instructions stay folded: the owner reads the title, and opens the rest only when curious.
      task.detail ? h('p.muted.task-detail', { title: t('Clique para ver tudo'), onclick: (e: Event) => (e.currentTarget as HTMLElement).classList.toggle('open') }, task.detail) : null,
      task.status === 'blocked' ? h('span.badge.bad', t('Travou')) : null,
      task.check && task.status !== 'todo'
        ? h(
            'p',
            { className: `check ${task.check.startsWith('ok') ? 'ok' : 'bad'}` },
            task.check.startsWith('ok') ? t('🧑‍⚖️ Conferente: cumpre o pedido. {remark}', { remark }) : t('🧑‍⚖️ Conferente pede ajuste: {remark}', { remark }),
          )
        : null,
      task.note && task.status !== 'todo' ? h('p.note', task.note) : null,
      h('div.task-due', late ? h('span.badge.bad', t('Atrasada')) : null, h('span.muted', t('Prazo')), due),
      h('div.task-foot', who, ...actions),
    );
    node.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', task.id));
    return node;
  };

  const title = h('input', { placeholder: t('Nova tarefa, ex.: Escrever o texto da página inicial') });
  const add = () => {
    const value = title.value.trim();
    if (!value) return title.focus();
    title.value = '';
    void save({ title: value, bot: ctx.state.settings.orchestrator || '' });
  };
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') add();
  });
  const suggest = h(
    'button',
    {
      title: t('O Claude lê a proposta e sugere as tarefas. Gasta um pouco do seu plano.'),
      onclick: async () => {
        if (!proposal().trim()) return toast(t('Escreva a proposta do projeto primeiro, na aba Proposta'), 'error');
        suggest.disabled = true;
        suggest.textContent = t('✨ Lendo a proposta…');
        try {
          const r = await api.draftTasks(proposal());
          if (r.tasks.length) await save({ tasks: r.tasks });
          toast(r.tasks.length ? t('{n} tarefas sugeridas. Ajuste e delegue.', { n: r.tasks.length }) : t('Não consegui sugerir tarefas'));
        } catch (e) {
          fail(e);
        }
        suggest.disabled = false;
        suggest.textContent = t('✨ Sugerir tarefas pela proposta');
      },
    },
    t('✨ Sugerir tarefas pela proposta'),
  );
  const runAll = h(
    'button',
    {
      title: t('Cada bot pega uma tarefa por vez; bots diferentes trabalham ao mesmo tempo'),
      onclick: () => {
        const todo = tasks.filter((task) => task.status === 'todo');
        if (!todo.length) return toast(t('Não há tarefas em "A fazer"'));
        if (confirm(t('Delegar {n} tarefa(s) agora? Bots diferentes trabalham ao mesmo tempo; as do mesmo bot entram na fila.', { n: todo.length }))) todo.forEach(run);
      },
    },
    t('▶ Delegar tudo'),
  );
  const inOrder = h('button', {
    title: t('Uma tarefa depois da outra, de cima para baixo. Para se uma etapa travar.'),
    onclick: () => {
      if (chains.has(projectId)) {
        chains.delete(projectId);
        toast(t('A sequência para quando a etapa atual terminar.'));
        return draw();
      }
      if (!tasks.some((task) => task.status === 'todo')) return toast(t('Não há tarefas em "A fazer"'));
      void runChain(ctx, projectId, () => void load());
      draw();
    },
  });

  const autoBox = h('input', {
    type: 'checkbox',
    checked: !!ctx.state.settings.autoApprove,
    onchange: () =>
      void api
        .saveSettings({ autoApprove: autoBox.checked })
        .then(() => ctx.reload())
        .then(() => toast(autoBox.checked ? t('O que o conferente aprovar vai direto para "Concluído".') : t('Toda tarefa volta a esperar o seu "Aprovar".')))
        .catch(fail),
  });
  const autoLine = h(
    'label.check-line',
    autoBox,
    h('span', h('strong', `${t('Aprovar sozinho o que o conferente aprovar.')} `), t('Vale para todos os projetos. Você continua vendo o que ele marcar com observação e o que travar.')),
  );

  function draw() {
    inOrder.textContent = chains.has(projectId) ? t('⏸ Parar a sequência') : t('⏩ Fazer em ordem');
    inOrder.classList.toggle('primary', chains.has(projectId));
    board.replaceChildren(
      ...COLUMNS.map((c) => {
        const list = tasks.filter((task) => task.status === c.id || task.status === c.also);
        const col = h(
          'div.board-col',
          h('div.board-head', h('strong', c.label), h('span.count', String(list.length)), h('span.muted', c.hint)),
          ...list.map(card),
          ...(list.length ? [] : [h('p.board-empty', c.id === 'todo' ? t('Escreva uma tarefa acima ou peça sugestões.') : t('Nada aqui.'))]),
        );
        col.addEventListener('dragover', (e) => {
          e.preventDefault();
          col.classList.add('over');
        });
        col.addEventListener('dragleave', () => col.classList.remove('over'));
        col.addEventListener('drop', (e) => {
          e.preventDefault();
          col.classList.remove('over');
          const task = tasks.find((x) => x.id === e.dataTransfer?.getData('text/plain'));
          if (!task || task.status === c.id) return;
          if (c.id === 'doing') return run(task);
          void save({ id: task.id, status: c.id });
        });
        return col;
      }),
    );
  }

  root.append(h('div.panel', h('div.row.wrap', title, h('button.primary', { onclick: add }, t('Adicionar')), suggest, inOrder, runAll), autoLine), board);
  void load().then(() => {
    // A guided mode asked to start right after creating the plan.
    if (sessionStorage.getItem(AUTORUN_KEY) !== projectId) return;
    sessionStorage.removeItem(AUTORUN_KEY);
    void runChain(ctx, projectId, () => void load());
    draw();
  });
  // Keeps the board fresh while bots work, and stops when the page is left.
  const timer = setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    if ((chains.has(projectId) || tasks.some((task) => task.status === 'doing')) && !board.querySelector('select:focus')) void load();
  }, 3000);
  return root;
}
