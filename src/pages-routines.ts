// The Routines screen: work that repeats by itself. The owner says who does what and when;
// the server keeps the hours and the open window runs each one like any other task.
import { api, type Every, type RoutineInput, type RoutineRec } from './api';
import { h, toast } from './dom';
import { localeTag, t } from './i18n';
import { errorText, field, pageHead, toggle, when, type Ctx } from './pages';

/** The sentence that tells when a routine works. One per weekday: the languages do not agree on gender. */
export function scheduleText(r: Pick<RoutineRec, 'every' | 'time' | 'weekday' | 'monthDay'>): string {
  const time = r.time;
  if (r.every === 'day') return t('Todo dia às {time}', { time });
  if (r.every === 'weekdays') return t('De segunda a sexta às {time}', { time });
  if (r.every === 'month') return t('Todo mês, no dia {day}, às {time}', { day: r.monthDay, time });
  return [
    t('Todo domingo às {time}', { time }),
    t('Toda segunda-feira às {time}', { time }),
    t('Toda terça-feira às {time}', { time }),
    t('Toda quarta-feira às {time}', { time }),
    t('Toda quinta-feira às {time}', { time }),
    t('Toda sexta-feira às {time}', { time }),
    t('Todo sábado às {time}', { time }),
  ][r.weekday];
}

/** Ready examples: one click fills the form, and the owner changes what does not fit. */
const IDEAS: { icon: string; name: string; task: string; every: Every; time: string; weekday: number; monthDay: number }[] = [
  {
    icon: '☀️',
    name: t('Resumo da manhã'),
    task: t('Leia as anotações da empresa e as tarefas dos projetos e me diga, em até 10 linhas, o que é mais importante eu fazer hoje e por quê.'),
    every: 'weekdays',
    time: '08:00',
    weekday: 1,
    monthDay: 1,
  },
  {
    icon: '📅',
    name: t('Fechamento da semana'),
    task: t('Escreva o resumo da semana: o que foi entregue, o que ficou parado e o que precisa de mim na segunda-feira. Salve o resumo como uma nota.'),
    every: 'week',
    time: '17:00',
    weekday: 5,
    monthDay: 1,
  },
  {
    icon: '🧾',
    name: t('Contas do mês'),
    task: t('Com base nas anotações da empresa, liste as contas e as obrigações deste mês com as datas e avise o que vence nos próximos 7 dias.'),
    every: 'month',
    time: '09:00',
    weekday: 1,
    monthDay: 1,
  },
  {
    icon: '💡',
    name: t('Ideias de conteúdo'),
    task: t('Sugira 5 ideias de postagem para esta semana, com base no que a empresa vende e nas anotações mais recentes.'),
    every: 'week',
    time: '09:00',
    weekday: 1,
    monthDay: 1,
  },
];

export function routinesPage(ctx: Ctx): HTMLElement {
  const list = h('div.routine-list');
  const formSlot = h('div');
  const bots = ctx.state.bots;
  const botName = (id: string) => bots.find((b) => b.id === id)?.name ?? id;
  let routines: RoutineRec[] = [];

  const draw = async () => {
    try {
      routines = await api.routines();
    } catch (e) {
      return list.replaceChildren(h('p.muted', errorText(e)));
    }
    if (!routines.length) {
      return list.replaceChildren(
        h(
          'div.empty-state',
          h('span.cat-icon', '⏰'),
          h('strong', t('Nenhuma rotina ainda.')),
          h('p.muted', t('Escolha uma ideia pronta abaixo ou crie a sua. Você pode mudar tudo antes de salvar.')),
          h('div.row.center', ...IDEAS.map((idea) => h('button', { type: 'button', onclick: () => openForm(null, idea) }, `${idea.icon} ${idea.name}`))),
        ),
      );
    }
    list.replaceChildren(...routines.map(card));
  };

  const card = (r: RoutineRec) => {
    const last = r.last;
    const state = r.botGone ? h('span.chip.danger', t('O bot desta rotina não existe mais')) : null;
    const lastLine = !last
      ? h('span.muted', t('Ainda não rodou.'))
      : h(
          'span.muted',
          last.waiting
            ? t('Última vez: {when}. O bot parou porque precisa de você.', { when: when(last.at) })
            : last.ok
              ? t('Última vez: {when}. Deu certo.', { when: when(last.at) })
              : t('Última vez: {when}. Não deu certo: {why}', { when: when(last.at), why: last.summary || t('sem detalhe') }),
          last.session ? h('button.link', { type: 'button', onclick: () => ctx.go('session', last.session) }, t('Ver a conversa')) : null,
        );
    const change = async (patch: Partial<RoutineInput>) => {
      try {
        await api.updateRoutine(r.id, patch);
        await draw();
      } catch (e) {
        toast(errorText(e), 'error');
      }
    };
    return h(
      r.on && !r.botGone ? 'div.panel.routine' : 'div.panel.routine.off',
      h('div.row.between', h('div.routine-title', h('span.cat-icon', '⏰'), h('strong', r.name)), state),
      h('p.routine-when', `${scheduleText(r)} · ${botName(r.bot)}`),
      h('p.muted.routine-task', r.task),
      h('div.routine-times', r.next ? h('span.muted', t('Próxima vez: {when}', { when: when(r.next) })) : null, lastLine),
      h(
        'div.row.between',
        toggle(r.on ? t('Ligada') : t('Desligada'), r.on, (on) => void change({ on })),
        h(
          'div.row',
          h(
            'button',
            {
              type: 'button',
              disabled: r.botGone,
              title: t('Faz esta rotina agora, sem esperar o horário.'),
              onclick: () => {
                void ctx.delegate({ bot: r.bot, task: r.task, project: r.project, routine: r.id });
                ctx.go('office');
              },
            },
            t('▶ Fazer agora'),
          ),
          h('button', { type: 'button', onclick: () => openForm(r) }, t('Editar')),
          h(
            'button.danger',
            {
              type: 'button',
              onclick: async () => {
                if (!confirm(t('Excluir a rotina "{name}"? Ela vai para a lixeira e pode ser recuperada em Ajustes.', { name: r.name }))) return;
                try {
                  await api.deleteRoutine(r.id);
                  toast(t('Rotina excluída. Ela está na lixeira.'));
                  await draw();
                } catch (e) {
                  toast(errorText(e), 'error');
                }
              },
            },
            t('Excluir'),
          ),
        ),
      ),
    );
  };

  /** The form, for a new routine (optionally from an idea) or for one that exists. */
  const openForm = (old: RoutineRec | null, idea?: (typeof IDEAS)[number]) => {
    const from = old ?? idea;
    const task = h('textarea', { rows: 4, maxLength: 4000, placeholder: t('Exemplo: leia os pedidos novos e me diga quais precisam de resposta hoje.') });
    task.value = from?.task ?? '';
    const name = h('input', { maxLength: 60, placeholder: t('ex.: Resumo da manhã'), value: from?.name ?? '' });
    const bot = h('select', ...bots.map((b) => h('option', { value: b.id }, b.name)));
    bot.value = old && bots.some((b) => b.id === old.bot) ? old.bot : (ctx.state.settings.orchestrator && bots.some((b) => b.id === ctx.state.settings.orchestrator) ? ctx.state.settings.orchestrator : (bots[0]?.id ?? ''));
    const every = h(
      'select',
      h('option', { value: 'day' }, t('Todo dia')),
      h('option', { value: 'weekdays' }, t('De segunda a sexta')),
      h('option', { value: 'week' }, t('Uma vez por semana')),
      h('option', { value: 'month' }, t('Uma vez por mês')),
    );
    every.value = from?.every ?? 'weekdays';
    // 7 January 2024 was a Sunday: the names come in the language of the screen.
    const weekday = h('select', ...[0, 1, 2, 3, 4, 5, 6].map((d) => h('option', { value: String(d) }, new Date(2024, 0, 7 + d).toLocaleDateString(localeTag(), { weekday: 'long' }))));
    weekday.value = String(from?.weekday ?? 1);
    const monthDay = h('select', ...Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, t('dia {day}', { day: i + 1 }))));
    monthDay.value = String(from?.monthDay ?? 1);
    const time = h('input', { type: 'time', value: from?.time ?? '08:00', required: true });
    const project = h('select', h('option', { value: '' }, t('Sem projeto')), ...ctx.state.projects.map((p) => h('option', { value: p.id }, `📁 ${p.name}`)));
    project.value = old && ctx.state.projects.some((p) => p.id === old.project) ? old.project : '';
    let catchUp = old?.catchUp ?? true;

    const weekField = field(t('Em que dia da semana?'), weekday);
    const monthField = field(t('Em que dia do mês?'), monthDay, t('Em um mês mais curto, a rotina roda no último dia.'));
    const showDays = () => {
      weekField.hidden = every.value !== 'week';
      monthField.hidden = every.value !== 'month';
    };
    every.onchange = showDays;
    showDays();

    const save = h('button.primary', { type: 'button' }, old ? t('Salvar a rotina') : t('Criar a rotina'));
    save.onclick = async () => {
      if (!task.value.trim()) return toast(t('Escreva o que o bot deve fazer.'), 'error');
      if (!bot.value) return toast(t('Escolha um bot para a rotina.'), 'error');
      if (!/^\d{1,2}:\d{2}$/.test(time.value)) return toast(t('Escolha um horário válido para a rotina.'), 'error');
      const body: RoutineInput = {
        name: name.value.trim(),
        bot: bot.value,
        task: task.value.trim(),
        project: project.value,
        every: every.value as Every,
        time: time.value,
        weekday: Number(weekday.value),
        monthDay: Number(monthDay.value),
        on: old?.on ?? true,
        catchUp,
      };
      save.disabled = true;
      try {
        const made = old ? await api.updateRoutine(old.id, body) : await api.createRoutine(body);
        toast(made.next ? t('Rotina salva. Próxima vez: {when}', { when: when(made.next) }) : t('Rotina salva.'));
        formSlot.replaceChildren();
        await draw();
      } catch (e) {
        toast(errorText(e), 'error');
      } finally {
        save.disabled = false;
      }
    };

    formSlot.replaceChildren(
      h(
        'div.panel.routine-form',
        h('h3', old ? t('Editar a rotina') : t('Nova rotina')),
        old
          ? null
          : h(
              'div.row.wrap',
              h('span.muted', t('Ideias prontas:')),
              ...IDEAS.map((i) => h('button.mode-pill', { type: 'button', onclick: () => openForm(null, i) }, `${i.icon} ${i.name}`)),
            ),
        field(t('O que o bot deve fazer?'), task, t('Escreva como você pediria a uma pessoa. O bot recebe este texto a cada vez.')),
        h('div.routine-grid', field(t('Quem faz'), bot), field(t('Com que frequência?'), every), weekField, monthField, field(t('A que horas?'), time, t('Pelo relógio deste computador.'))),
        h('div.routine-grid', field(t('Nome da rotina'), name, t('Se ficar em branco, o KodeBots usa o começo do pedido.')), ctx.state.projects.length ? field(t('Guardar as entregas em um projeto'), project) : null),
        toggle(t('Se o KodeBots estiver fechado na hora, fazer assim que ele abrir'), catchUp, (v) => (catchUp = v), t('Só a vez mais recente é feita: uma semana com o computador desligado não vira sete tarefas.')),
        h('div.row', save, h('button', { type: 'button', onclick: () => formSlot.replaceChildren() }, t('Cancelar'))),
      ),
    );
    formSlot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    task.focus();
  };

  void draw();
  return h(
    'div.page',
    pageHead(
      t('Rotinas'),
      t('Trabalho que se repete sozinho: você escolhe o bot, o que ele faz e quando. O resultado fica no Histórico, como qualquer tarefa.'),
      bots.length ? h('button.primary', { onclick: () => openForm(null) }, t('+ Nova rotina')) : null,
    ),
    h(
      'p.routine-note',
      t('As rotinas funcionam enquanto o KodeBots está aberto neste computador. Cada vez que uma rotina roda, ela conta no seu limite de uso, e se o bot precisar de um acesso novo ele para e pede a sua aprovação.'),
    ),
    formSlot,
    list,
  );
}
