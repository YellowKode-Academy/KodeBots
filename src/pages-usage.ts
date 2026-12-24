import { api, type UsageReport } from './api';
import { TOOL_GROUPS } from './catalog';
import { dayKey, h, toast } from './dom';
import { localeTag, t } from './i18n';
import { avatar, errorText, pageHead, type Ctx } from './pages';

const LIMITS = [0, 100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000];
const TOTALS = [500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000, 20_000_000];
const short = (n: number) =>
  n >= 1e6 ? t('{n} mi', { n: (n / 1e6).toLocaleString(localeTag(), { maximumFractionDigits: 1 }) }) : n >= 1000 ? t('{n} mil', { n: Math.round(n / 1000) }) : String(n);
const usd = (n: number) => t('US$ {n}', { n: n.toLocaleString(localeTag(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) });

/** Where the tokens went: per day, per bot and per tool, with the limits that stop the spending. */
export function usagePage(ctx: Ctx): HTMLElement {
  const body = h('div.stack', h('p.muted', t('Somando o uso…')));
  const { settings, bots, mcps } = ctx.state;
  const toolName = (id: string) => {
    if (id.startsWith('mcp__')) return `${mcps.find((m) => m.name === id.split('__')[1])?.label ?? id.split('__')[1]}: ${id.split('__')[2] ?? ''}`;
    return TOOL_GROUPS.flatMap((g) => g.tools).find((tool) => tool.id === id)?.label ?? id;
  };
  const saveSettings = async (patch: Record<string, unknown>) => {
    try {
      await api.saveSettings({ ...ctx.state.settings, ...patch, company: ctx.state.company });
      await ctx.reload();
      toast(t('Limite salvo'));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const draw = (u: UsageReport) => {
    const todayKey = dayKey();
    const today = Math.max(u.days[todayKey]?.tokens ?? 0, ctx.state.usage.tokens);
    const month = Object.values(u.days).reduce((n, d) => n + d.tokens, 0);
    const cost = Object.values(u.days).reduce((n, d) => n + d.cost, 0);
    const pct = Math.min(100, Math.round((today / settings.dailyBudget) * 100));

    const total = h(
      'select',
      { onchange: () => void saveSettings({ dailyBudget: Number(total.value) }) },
      ...(TOTALS.includes(settings.dailyBudget) ? TOTALS : [...TOTALS, settings.dailyBudget].sort((x, y) => x - y)).map((b) => h('option', { value: String(b) }, t('{n} de tokens por dia', { n: short(b) }))),
    );
    total.value = String(settings.dailyBudget);

    // Last 14 days as bars.
    const keys = Array.from({ length: 14 }, (_, i) => dayKey(Date.now() - (13 - i) * 86_400_000));
    const peak = Math.max(1, ...keys.map((k) => u.days[k]?.tokens ?? 0));
    const chart = h(
      'div.day-chart',
      ...keys.map((k) => {
        const v = u.days[k]?.tokens ?? 0;
        // The key is a calendar day (YYYY-MM-DD): built as a local date so the day does not shift with the time zone.
        const [y, mo, d] = k.split('-').map(Number);
        const date = new Date(y, mo - 1, d).toLocaleDateString(localeTag(), { day: '2-digit', month: '2-digit', year: 'numeric' });
        return h(
          'div.day',
          { title: t('{date}: {n} tokens', { date, n: v.toLocaleString(localeTag()) }) },
          h('span.day-value', v ? short(v) : ''),
          h('div.day-bar', { style: { height: `${Math.max(2, (v / peak) * 100)}%` }, className: `day-bar ${k === todayKey ? 'now' : ''}` }),
          h('span.day-label', k.slice(8)),
        );
      }),
    );

    const rows = bots
      .map((b) => ({ b, s: u.bots[b.id] ?? { today: 0, week: 0, month: 0, cost: 0, runs: 0, tools: {} } }))
      .sort((x, y) => y.s.month - x.s.month);
    const top = Math.max(1, ...rows.map((r) => r.s.month));
    // Spending that belongs to no bot: the suggestions the owner asks for and every small judgment
    // (the checker of the board, the judge of the proofs, the adversary of the clones' lessons).
    const BACKSTAGE: Record<string, { icon: string; label: string; text: string }> = {
      rascunho: { icon: '✨', label: t('Sugestões'), text: t('Propostas de bot, de tarefas e de provas que você pediu ao Claude.') },
      adversario: { icon: '🧑‍⚖️', label: t('Conferente'), text: t('Confere as tarefas do quadro, as provas e as lições que os clones querem guardar.') },
    };
    const backstage = Object.entries(BACKSTAGE)
      .map(([id, info]) => ({ info, s: u.bots[id] }))
      .filter((r) => r.s && r.s.month > 0);
    const table = h(
      'div.usage-table',
      h('div.usage-row.head', h('span', 'Bot'), h('span', t('Hoje')), h('span', t('7 dias')), h('span', t('30 dias')), h('span', t('Tarefas')), h('span', t('O que mais usa')), h('span', t('Limite por dia'))),
      ...rows.map(({ b, s }) => {
        const limit = settings.botBudgets?.[b.id] ?? 0;
        const sel = h(
          'select',
          {
            onchange: () => {
              const next = { ...(ctx.state.settings.botBudgets ?? {}) };
              if (Number(sel.value)) next[b.id] = Number(sel.value);
              else delete next[b.id];
              void saveSettings({ botBudgets: next });
            },
          },
          ...(LIMITS.includes(limit) ? LIMITS : [...LIMITS, limit].sort((x, y) => x - y)).map((l) => h('option', { value: String(l) }, l ? t('{n} de tokens', { n: short(l) }) : t('Sem limite próprio'))),
        );
        sel.value = String(limit);
        const fav = Object.entries(s.tools)
          .sort((x, y) => y[1] - x[1])
          .slice(0, 3)
          .map(([tool, n]) => `${toolName(tool)} (${n})`);
        return h(
          'div.usage-row',
          h('span.who', avatar(b, 34).canvas, h('strong', b.name)),
          h('span', { className: limit && s.today >= limit ? 'over' : '' }, short(s.today)),
          h('span', short(s.week)),
          h('span.with-bar', short(s.month), h('i', { style: { width: `${(s.month / top) * 100}%`, background: b.color } })),
          h('span', String(s.runs)),
          h('span.muted', fav.length ? fav.join(' · ') : t('ainda nada')),
          sel,
        );
      }),
      ...backstage.map(({ info, s }) =>
        h(
          'div.usage-row.backstage',
          h('span.who', h('span.backstage-icon', info.icon), h('strong', info.label)),
          h('span', short(s.today)),
          h('span', short(s.week)),
          h('span.with-bar', short(s.month), h('i', { style: { width: `${(s.month / top) * 100}%`, background: '#b6b0d8' } })),
          h('span', String(s.runs)),
          h('span.muted', info.text),
          h('span.muted', t('Conta no limite diário da empresa')),
        ),
      ),
    );

    const toolRows = Object.entries(u.tools).sort((x, y) => y[1] - x[1]).slice(0, 12);
    const topTool = Math.max(1, ...toolRows.map((row) => row[1]));
    const toolList = toolRows.length
      ? h('div.tool-bars', ...toolRows.map(([tool, n]) => h('div.tool-bar', h('span', toolName(tool)), h('div', h('i', { style: { width: `${(n / topTool) * 100}%` } })), h('strong', `${n}×`))))
      : h('p.muted', t('Nenhuma ferramenta usada ainda. Os números aparecem depois da primeira tarefa.'));

    const NAMES: Record<string, string> = { haiku: t('Haiku (pequeno)'), sonnet: t('Sonnet (médio)'), opus: t('Opus (grande)'), fable: t('Fable (o maior)') };
    const modelRows = Object.entries(u.models ?? {}).filter(([, m]) => m.runs).sort((x, y) => y[1].tokens - x[1].tokens);
    const modelTable = modelRows.length
      ? h(
          'table.usage-table',
          h('thead', h('tr', h('th', t('Modelo')), h('th', t('Execuções')), h('th', 'Tokens'), h('th', t('Custo equivalente')), h('th', t('Custo por execução')), h('th', t('Tempo médio')), h('th', t('Falhas')))),
          h(
            'tbody',
            ...modelRows.map(([id, m]) =>
              h('tr', h('td', NAMES[id] ?? id), h('td', String(m.runs)), h('td', short(m.tokens)), h('td', usd(m.cost)), h('td', usd(m.cost / m.runs)), h('td', m.ms ? `${Math.round(m.ms / m.runs / 1000)} s` : '–'), h('td', m.failed ? String(m.failed) : '–')),
            ),
          ),
        )
      : h('p.muted', t('Os números por modelo aparecem depois da próxima tarefa.'));
    const cap = h(
      'select',
      { onchange: () => void saveSettings({ taskCap: Number(cap.value) }) },
      ...[0, 0.5, 1, 2, 5, 10, 25].map((v) => h('option', { value: String(v) }, v ? t('até {value} por tarefa', { value: usd(v) }) : t('Sem teto por tarefa'))),
    );
    cap.value = String([0, 0.5, 1, 2, 5, 10, 25].includes(settings.taskCap) ? settings.taskCap : 0);

    body.replaceChildren(
      h(
        'div.grid2',
        h(
          'div.panel',
          h('h3', t('Hoje')),
          // Share of the limit first, then money, then tokens: the number the owner can act on comes first.
          h('div.big-number', `${pct}%`, h('span.muted', ` ${t('do limite de hoje')}`)),
          h('div.budget-bar.wide', h('div', { style: { width: `${pct}%` }, className: pct >= 100 ? 'full' : pct >= 80 ? 'warn' : '' })),
          h(
            'p.muted',
            pct >= 100 ? t('Limite atingido: novas tarefas são recusadas até amanhã.') : pct >= 80 ? t('Atenção: mais de 80% do limite de hoje já foi usado.') : t('Ao chegar no limite, novas tarefas são recusadas até amanhã.'),
          ),
          h('p.muted', t('Hoje: {used} de {cap} tokens. Na API paga por uso, isso custaria cerca de {cost}.', { used: short(today), cap: short(settings.dailyBudget), cost: usd(u.days[todayKey]?.cost ?? 0) })),
          h('label.field', h('span.field-label', t('Limite da empresa inteira')), total),
        ),
        h(
          'div.panel',
          h('h3', t('Últimos 30 dias')),
          h('div.big-number', usd(cost), h('span.muted', ` ${t('se fosse pago por uso')}`)),
          h(
            'p.muted',
            t('Foram {n} tokens em 30 dias. O valor acima é quanto o mesmo trabalho custaria na API paga por uso. No plano por assinatura do Claude você não paga por token: o que conta é a cota do seu plano, e o limite ao lado serve para não esgotá-la.', { n: short(month) }),
          ),
          h('p.muted', t('Token é a unidade que mede o texto lido e escrito pela IA. Uma tarefa simples gasta de 10 a 40 mil.')),
        ),
      ),
      h('div.panel', h('h3', t('Dia a dia')), chart),
      h('div.panel', h('h3', t('Quem gastou')), h('p.muted', t('O limite por dia de um bot impede que ele sozinho consuma a cota da empresa.')), table),
      h(
        'div.panel',
        h('h3', t('Por modelo')),
        h('p.muted', t('Compare quanto cada modelo gastou e demorou. Tarefas simples no modelo pequeno custam uma fração do modelo grande: escolha "Automático econômico" em Ajustes → Modelo para o KodeBots decidir por tarefa.')),
        modelTable,
        h(
          'label.field',
          h('span.field-label', t('Teto de gasto por tarefa (valor equivalente na API)')),
          cap,
          h('span.muted', t('Uma tarefa que passar do teto é interrompida, para um pedido mal formulado não consumir a cota do dia.')),
        ),
      ),
      h('div.panel', h('h3', t('Ferramentas mais usadas')), toolList),
    );
  };

  api.usage().then(draw).catch((e) => body.replaceChildren(h('p.muted', errorText(e))));
  return h('div.page', pageHead(t('Uso e custo'), t('Quanto cada bot gastou, com quais ferramentas, e os limites que seguram o gasto.')), body);
}
