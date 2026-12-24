import { api, type Golden, type GoldenCase, type GoldenRun } from './api';
import { h, toast } from './dom';
import { localeTag, t } from './i18n';

const errorText = (e: unknown) => (e instanceof Error ? e.message : t('algo deu errado'));
const when = (ms: number) => new Date(ms).toLocaleString(localeTag(), { dateStyle: 'short', timeStyle: 'short' });
const MAX_PROOFS = 12;

interface Row extends GoldenCase {
  /** Verdict shown on the row: from the last finished run, or arriving now. */
  result?: { ok: boolean; why: string; answer: string };
  running?: boolean;
}

/**
 * The proofs of a bot: example requests and what a good answer must have. Running them before and
 * after a change of the instructions tells whether the bot got better or worse.
 */
export function proofsTab(botId: string, botName: string): HTMLElement {
  const root = h('div.panel.proofs', h('h3', t('Provas deste bot')), h('p.muted', t('Carregando…')));
  let rows: Row[] = [];
  let runs: GoldenRun[] = [];
  let soulNow = '';
  let stop: AbortController | null = null;
  let suggesting = false;
  let note = '';

  const take = (g: Golden) => {
    runs = g.runs;
    soulNow = g.soul;
    const last = runs.at(-1);
    rows = g.cases.map((c) => ({ ...c, result: last?.results.find((r) => r.id === c.id) }));
  };
  const cases = () => rows.filter((r) => r.ask.trim()).map(({ id, ask, expect }) => ({ id, ask: ask.trim(), expect: expect.trim() }));

  const summary = () => {
    const last = runs.at(-1);
    if (!last) return h('p.muted', t('As provas ainda não foram rodadas.'));
    const before = runs.at(-2);
    const pct = (r: GoldenRun) => (r.total ? Math.round((r.passed / r.total) * 100) : 0);
    const trend = !before ? '' : pct(last) > pct(before) ? t('Melhorou desde a rodada anterior ({a} de {b}).', { a: before.passed, b: before.total }) : pct(last) < pct(before) ? t('Piorou desde a rodada anterior ({a} de {b}).', { a: before.passed, b: before.total }) : t('Igual à rodada anterior ({a} de {b}).', { a: before.passed, b: before.total });
    return h(
      'div.proof-summary',
      h('strong', { className: last.passed === last.total ? 'good' : 'bad' }, t('{a} de {b} provas passaram', { a: last.passed, b: last.total })),
      h('span.muted', t('Última rodada: {when}.', { when: when(last.at) })),
      trend ? h('span', { className: !before || pct(last) === pct(before) ? 'muted' : pct(last) > pct(before) ? 'good' : 'bad' }, trend) : null,
      // The instructions are not the ones the last run used: the numbers above are from before the change.
      last.soul !== soulNow ? h('span.proof-stale', t('As instruções mudaram depois desta rodada. Rode de novo para comparar.')) : null,
    );
  };

  const rowNode = (row: Row, n: number) => {
    const ask = h('textarea', { rows: 2, maxLength: 2000, placeholder: t('O pedido, do jeito que você escreveria para o bot'), value: row.ask, oninput: () => (row.ask = ask.value) });
    const expect = h('textarea', { rows: 2, maxLength: 600, placeholder: t('O que uma boa resposta precisa ter (deixe vazio para aceitar qualquer resposta)'), value: row.expect, oninput: () => (row.expect = expect.value) });
    const verdict = row.running
      ? h('span.proof-verdict.running', t('respondendo…'))
      : row.result
        ? h(
            'details.proof-verdict',
            { className: `proof-verdict ${row.result.ok ? 'good' : 'bad'}` },
            h('summary', row.result.ok ? t('✓ Passou') : t('✗ Não passou'), row.result.why ? h('span.muted', ` ${row.result.why}`) : null),
            h('p.proof-answer', row.result.answer || t('(sem texto de resposta)')),
          )
        : null;
    return h(
      'div.proof',
      h('span.proof-n', String(n + 1)),
      h('div.proof-body', h('label.proof-field', h('span', t('Pedido')), ask), h('label.proof-field', h('span', t('Uma boa resposta precisa ter')), expect), verdict),
      h(
        'button.small',
        {
          type: 'button',
          disabled: !!stop,
          title: t('Excluir esta prova'),
          onclick: () => {
            rows = rows.filter((r) => r !== row);
            draw();
          },
        },
        t('Excluir'),
      ),
    );
  };

  const save = async (quiet = false) => {
    try {
      const kept = rows;
      const g = await api.saveGolden(botId, cases());
      take(g);
      // Verdicts of this screen stay on the rows the save kept.
      for (const row of rows) row.result ??= kept.find((k) => k.id === row.id)?.result;
      if (!quiet) toast(t('Provas salvas'));
      draw();
      return true;
    } catch (e) {
      toast(errorText(e), 'error');
      return false;
    }
  };

  const run = async () => {
    if (!cases().length) return toast(t('Escreva pelo menos uma prova antes de rodar.'), 'error');
    if (!(await save(true))) return;
    if (!confirm(t('Rodar {n} prova(s) com {name}? Cada prova é uma resposta do bot e uma conferência, e gasta um pouco do seu plano.', { n: rows.length, name: botName }))) return;
    stop = new AbortController();
    note = '';
    for (const row of rows) row.result = undefined;
    draw();
    try {
      await api.runGolden(
        botId,
        (ev) => {
          if (ev.t === 'case') for (const row of rows) row.running = row.id === ev.id;
          else if (ev.t === 'result') {
            const row = rows.find((r) => r.id === ev.id);
            if (row) {
              row.running = false;
              row.result = { ok: ev.ok, why: ev.why, answer: ev.answer };
            }
          } else if (ev.t === 'note') note = ev.text;
          draw();
        },
        stop.signal,
      );
    } catch (e) {
      if (!stop.signal.aborted) toast(errorText(e), 'error');
    }
    stop = null;
    for (const row of rows) row.running = false;
    // The server keeps the run: read it back for the comparison with the one before.
    const kept = rows;
    await api
      .golden(botId)
      .then((g) => {
        take(g);
        for (const row of rows) row.result ??= kept.find((k) => k.id === row.id)?.result;
      })
      .catch(() => undefined);
    draw();
  };

  const suggest = async () => {
    suggesting = true;
    draw();
    try {
      const made = await api.draftGolden(botId);
      const room = MAX_PROOFS - rows.length;
      const fresh = made.cases.filter((c) => c.ask && !rows.some((r) => r.ask.trim() === c.ask.trim())).slice(0, Math.max(0, room));
      rows.push(...fresh.map((c) => ({ ask: c.ask, expect: c.expect ?? '' })));
      toast(fresh.length ? t('{n} prova(s) sugerida(s). Leia, ajuste e salve.', { n: fresh.length }) : t('Não consegui sugerir provas novas.'));
    } catch (e) {
      toast(errorText(e), 'error');
    }
    suggesting = false;
    draw();
  };

  function draw() {
    const busy = !!stop;
    const parts: (HTMLElement | null)[] = [
      h('h3', t('Provas deste bot')),
      h(
        'p.muted',
        t('Uma prova é um pedido de exemplo e o que uma boa resposta precisa ter. Depois de mudar as instruções do bot, rode as provas para ver se ele melhorou ou piorou. Nas provas o bot só responde: não usa ferramentas nem conexões, e nada entra no histórico.'),
      ),
      summary(),
      note ? h('p.proof-stale', note) : null,
      rows.length ? h('div.proof-list', ...rows.map(rowNode)) : h('p.muted', t('Nenhuma prova ainda. Escreva a primeira ou peça uma sugestão.')),
      h(
        'div.row',
        h(
          'button',
          {
            type: 'button',
            disabled: busy || rows.length >= MAX_PROOFS,
            onclick: () => {
              rows.push({ ask: '', expect: '' });
              draw();
              root.querySelector<HTMLTextAreaElement>('.proof:last-child textarea')?.focus();
            },
          },
          t('+ Nova prova'),
        ),
        h('button', { type: 'button', disabled: busy || suggesting || rows.length >= MAX_PROOFS, title: t('O Claude lê as instruções do bot e sugere provas. Gasta um pouco do seu plano.'), onclick: () => void suggest() }, suggesting ? t('✨ Pensando nas provas…') : t('✨ Sugerir provas')),
        h('button', { type: 'button', disabled: busy, onclick: () => void save() }, t('Salvar provas')),
        busy ? h('button.danger', { type: 'button', onclick: () => stop?.abort() }, t('Parar')) : h('button.primary', { type: 'button', disabled: !rows.length, onclick: () => void run() }, t('▶ Rodar as provas')),
      ),
      rows.length >= MAX_PROOFS ? h('p.muted', t('O limite é de {n} provas por bot.', { n: MAX_PROOFS })) : null,
    ];
    root.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
  }

  // The proofs have their own Save: typing here must not mark the bot's form as changed.
  root.addEventListener('input', (e) => e.stopPropagation());
  root.addEventListener('change', (e) => e.stopPropagation());
  api
    .golden(botId)
    .then((g) => {
      take(g);
      draw();
    })
    .catch((e) => root.replaceChildren(h('h3', t('Provas deste bot')), h('p.muted', errorText(e))));
  return root;
}
