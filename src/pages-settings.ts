import { getLocale, LOCALES, localeTag, storeLocale, t, type Locale } from './i18n';
import { buildSettings, HOOK_EVENTS, type CustomHook } from '../shared/build';
import { api, type Flag, type McpRec, type MeaningStatus, type Mode, type TrashEntry, type Tri } from './api';
import { EFFORTS, EXTRA_TOOLS, FLAGS, HOOK_EVENT_LABEL, MODE_INFO, RECIPE_INFO, RISK_LABEL, RULE_EXAMPLES, TOOL_GROUPS, type ToolInfo } from './catalog';
import { h, leave, toast } from './dom';
import { companyBanner, errorText, field, modelSelect, MODES, pageHead, segmented, tabs, toggle, type Ctx } from './pages';

const BUDGETS = [500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000, 20_000_000];
const ruleOk = (r: string) => /^[A-Za-z][\w-]*(\([^()\r\n]{1,200}\))?$/.test(r);

/** Tools that never need a permission, and the ones the "accept edits" mode lets through. */
const FREE = new Set(['Read', 'Glob', 'Grep', 'TodoWrite', 'Agent', 'ToolSearch', 'CronList', 'Monitor']);
const EDITS = new Set(['Edit', 'Write', 'NotebookEdit']);

type Outcome = { text: string; tone: 'good' | 'bad' | 'mid' };

/** Draws a QR code from its rows ('1' is a dark square), with the white margin a phone camera needs. */
function qrCanvas(rows: string[], scale = 6) {
  const quiet = 4;
  const size = (rows.length + quiet * 2) * scale;
  const canvas = h('canvas.qr', { width: size, height: size, role: 'img', ariaLabel: t('Código para abrir no celular') });
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000';
  rows.forEach((row, y) => [...row].forEach((c, x) => c === '1' && g.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale)));
  return canvas;
}

/** What happens to a tool left on "Automático" under a given autonomy. */
export function autoOutcome(tool: string, mode: Mode, isMcp = false): Outcome {
  if (mode === 'bypassPermissions') return { text: t('funciona'), tone: 'good' };
  if (!isMcp && FREE.has(tool)) return { text: t('funciona'), tone: 'good' };
  if (mode === 'auto') return { text: t('o Claude avalia o risco a cada uso'), tone: 'mid' };
  if (mode === 'plan') return { text: t('não é usada: o bot só planeja'), tone: 'bad' };
  if (mode === 'acceptEdits' && !isMcp && EDITS.has(tool)) return { text: t('funciona'), tone: 'good' };
  if (mode === 'acceptEdits' && !isMcp && (tool === 'Bash' || tool === 'PowerShell')) return { text: t('comandos simples de arquivo passam; o resto fica bloqueado'), tone: 'mid' };
  return { text: t('fica bloqueada'), tone: 'bad' };
}

/** A sentence with one **highlighted** word, kept whole so each language places the word where it reads best. */
function marked(text: string, tone = '') {
  const [before, word = '', after = ''] = text.split('**');
  const strong = h('b', word);
  if (tone) strong.className = tone;
  return h('span', before, strong, after);
}

const TRI: { id: Tri; label: string; tone?: string }[] = [
  { id: 'auto', label: t('Automático') },
  { id: 'allow', label: t('Liberada'), tone: 'good' },
  { id: 'deny', label: t('Bloqueada'), tone: 'bad' },
];

/** Editable list of short text items shown as removable chips. */
function chipList(items: string[], placeholder: string, onchange: () => void, valid?: (v: string) => string | null) {
  const chips = h('div.rule-chips');
  const input = h('input', { placeholder, spellcheck: false });
  const error = h('p.field-error', { hidden: true });
  const draw = () =>
    chips.replaceChildren(
      ...items.map((r, i) => h('span.rule', h('code', r), h('button', { type: 'button', title: t('Remover'), onclick: () => (items.splice(i, 1), draw(), onchange()) }, '×'))),
      ...(items.length ? [] : [h('span.muted', t('Nada aqui ainda.'))]),
    );
  const add = (value = input.value.trim()) => {
    if (!value) return;
    const problem = valid?.(value);
    error.hidden = !problem;
    error.textContent = problem ?? '';
    input.classList.toggle('invalid', !!problem);
    if (problem) return;
    if (!items.includes(value)) items.push(value);
    input.value = '';
    draw();
    onchange();
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  };
  draw();
  return { node: h('div.stack', chips, h('div.row', input, h('button', { type: 'button', onclick: () => add() }, t('Adicionar'))), error), add };
}

async function showDiary() {
  const dialog = h('dialog.sheet');
  const close = () => (dialog.close(), dialog.remove());
  let text = '';
  try {
    text = (await api.diary()).text;
  } catch {
    text = '';
  }
  const lines = text.trim() ? text.trim().split('\n').reverse() : [];
  dialog.append(
    h(
      'div.sheet-body',
      h('h2', t('Diário de hoje')),
      h('p.muted', t('Cada ação dos bots, da mais recente para a mais antiga. O arquivo completo fica na pasta Registro das anotações da empresa.')),
      lines.length ? h('ul.diary', ...lines.map((l) => h('li', l.replace(/^- /, '').replace(/\*\*/g, '')))) : h('p.muted', t('Nada registrado hoje. O diário precisa estar ligado e salvo, e os bots precisam ter trabalhado.')),
      h('div.row', h('button.primary', { type: 'button', onclick: close }, t('Fechar'))),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
}

export function settingsPage(ctx: Ctx, startTab?: string): HTMLElement {
  const s = structuredClone(ctx.state.settings);
  const { claude, home, vault, hooksDir, claudeTools } = ctx.state;
  const mcps: McpRec[] = structuredClone(ctx.state.mcps);
  let company = ctx.state.company;
  let dirty = false;
  leave.dirty = () => dirty;

  // ----- live result (declared first: every control refreshes it) -----
  const json = h('pre.preview');
  const summary = h('ul.live-summary');
  const dirtyNote = h('span.dirty-note');
  const refresh = (changed = true) => {
    if (changed) dirty = true;
    dirtyNote.textContent = dirty ? t('● Alterações ainda não salvas') : '';
    const built = buildSettings(s, mcps.map((m) => m.name), hooksDir);
    json.textContent = JSON.stringify(built, null, 2);
    const count = (v: Tri) => Object.values(s.tools).filter((x) => x === v).length;
    const conn = mcps.map((m) => {
      const p = s.mcp[m.name];
      const blocked = Object.values(p?.tools ?? {}).filter((x) => x === 'deny').length;
      const freed = Object.values(p?.tools ?? {}).filter((x) => x === 'allow').length;
      const name = m.label;
      if (p?.all === 'deny') return t('{name}: bloqueada', { name });
      if (p?.all === 'allow') return blocked ? t('{name}: tudo liberado, menos {blocked}', { name, blocked }) : t('{name}: tudo liberado', { name });
      if (freed) return blocked ? t('{name}: {freed} liberada(s), {blocked} bloqueada(s)', { name, freed, blocked }) : t('{name}: {freed} liberada(s)', { name, freed });
      return blocked ? t('{name}: nada liberado, {blocked} bloqueada(s)', { name, blocked }) : t('{name}: nada liberado', { name });
    });
    const autos = [...RECIPE_INFO.filter((r) => s.recipes[r.id]).map((r) => r.label), ...(s.customHooks.length ? [t('{n} automação(ões) sua(s)', { n: s.customHooks.length })] : [])];
    const line = (icon: string, title: string, text: string) => h('li', h('span', icon), h('div', h('strong', title), h('span.muted', text)));
    summary.replaceChildren(
      line('🎚️', t('Autonomia'), MODE_INFO[s.permissionMode].label),
      line('🧰', t('Ferramentas'), t('{allowed} sempre liberada(s), {blocked} bloqueada(s), o resto segue a autonomia', { allowed: count('allow'), blocked: count('deny') })),
      line('🔌', t('Conexões'), conn.length ? conn.join(' · ') : t('nenhuma cadastrada')),
      line('⚙️', t('Automações'), autos.length ? autos.join(' · ') : t('nenhuma ligada')),
    );
  };

  // ----- autonomy -----
  const modes = h('div.mode-grid');
  const drawModes = () =>
    modes.replaceChildren(
      ...MODES.map((m) =>
        h(
          'button',
          {
            type: 'button',
            className: `mode-card ${s.permissionMode === m ? 'on' : ''} ${MODE_INFO[m].danger ? 'danger' : ''}`,
            onclick: () => {
              s.permissionMode = m;
              drawModes();
              drawTools();
              drawConns();
              refresh();
            },
          },
          h('strong', MODE_INFO[m].label),
          h('span', MODE_INFO[m].text),
        ),
      ),
    );

  // ----- Claude Code's own tools -----
  const known = new Set(TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.id)));
  const others: ToolInfo[] = claudeTools
    .filter((name) => !known.has(name) && !name.startsWith('mcp__'))
    .map((name) => EXTRA_TOOLS.find((x) => x.id === name) ?? { id: name, label: name, text: t('Ferramenta do Claude Code instalado neste computador.'), risk: 'write' as const });
  const groups = [...TOOL_GROUPS, ...(others.length ? [{ id: 'other', icon: '🧰', label: t('Outras ferramentas'), tools: others }] : [])];
  const setTool = (id: string, v: Tri) => {
    if (v === 'auto') delete s.tools[id];
    else s.tools[id] = v;
  };
  const toolRow = (tool: ToolInfo) => {
    const state = s.tools[tool.id] ?? 'auto';
    const out = state === 'auto' ? autoOutcome(tool.id, s.permissionMode) : state === 'allow' ? { text: t('funciona sempre'), tone: 'good' as const } : { text: t('nunca é usada'), tone: 'bad' as const };
    const now = h('span', { className: `now ${out.tone}` }, t('Hoje: {result}', { result: out.text }));
    return h(
      'div.setting-row.tool-row',
      h('div.conn-text', h('strong', tool.label, ' ', h('span', { className: `risk ${tool.risk}` }, RISK_LABEL[tool.risk])), h('span.muted', tool.text, ' ', h('code', tool.id)), now),
      segmented(TRI, state, (v) => {
        setTool(tool.id, v);
        drawTools();
        refresh();
      }),
    );
  };
  const toolsHost = h('div.stack');
  const openGroups = new Set<string>(['files', 'computer', 'web']);
  const drawTools = () =>
    toolsHost.replaceChildren(
      ...groups.map((g) => {
        const all = (v: Tri) => () => {
          g.tools.forEach((t) => setTool(t.id, v));
          drawTools();
          refresh();
        };
        const freed = g.tools.filter((t) => s.tools[t.id] === 'allow').length;
        const blocked = g.tools.filter((t) => s.tools[t.id] === 'deny').length;
        // Independent facts joined by a separator, each one a whole phrase.
        const counts = [t('{n} ferramentas', { n: g.tools.length }), freed ? t('{n} liberada(s)', { n: freed }) : '', blocked ? t('{n} bloqueada(s)', { n: blocked }) : ''].filter(Boolean).join(' · ');
        const details = h(
          'details.tool-group',
          { open: openGroups.has(g.id) },
          h('summary', h('span.conn-icon', g.icon), h('strong', g.label), h('span.muted', counts)),
          h(
            'div.group-actions',
            h('span.muted', t('O grupo inteiro:')),
            h('button.small', { type: 'button', onclick: all('allow') }, t('Liberar tudo')),
            h('button.small', { type: 'button', onclick: all('auto') }, t('Tudo automático')),
            h('button.small', { type: 'button', onclick: all('deny') }, t('Bloquear tudo')),
          ),
          h('div.setting-list', ...g.tools.map(toolRow)),
        );
        details.ontoggle = () => (details.open ? openGroups.add(g.id) : openGroups.delete(g.id));
        return details;
      }),
    );

  // ----- connections (MCP) -----
  const connsHost = h('div.stack');
  const drawConns = () => {
    if (!mcps.length) {
      connsHost.replaceChildren(h('p.muted', t('Nenhuma conexão cadastrada. Conexões ligam os bots a serviços como Linear, Notion ou GitHub.')), h('div.row', h('button', { type: 'button', onclick: () => ctx.go('mcps') }, t('Abrir o catálogo de conexões'))));
      return;
    }
    connsHost.replaceChildren(
      ...mcps.map((m) => {
        const perm = (s.mcp[m.name] ??= { all: 'auto', tools: {} });
        const setOne = (tool: string, v: Tri) => {
          if (v === 'auto') delete perm.tools[tool];
          else perm.tools[tool] = v;
        };
        const discover = h(
          'button.small',
          {
            type: 'button',
            onclick: async () => {
              discover.disabled = true;
              discover.textContent = t('Perguntando à conexão…');
              try {
                m.tools = (await api.discoverTools(m.id)).tools;
                toast(t('{n} ferramentas encontradas em {name}', { n: m.tools.length, name: m.label }));
              } catch (e) {
                toast(errorText(e), 'error');
              }
              drawConns();
            },
          },
          m.tools.length ? t('↻ Atualizar a lista') : t('🔎 Descobrir as ferramentas'),
        );
        const row = (tool: McpRec['tools'][number]) => {
          const state = perm.tools[tool.name] ?? 'auto';
          const inherited = perm.all === 'allow' ? { text: t('funciona (a conexão inteira está liberada)'), tone: 'good' as const } : autoOutcome(tool.name, s.permissionMode, true);
          const out = state === 'auto' ? inherited : state === 'allow' ? { text: t('funciona sempre'), tone: 'good' as const } : { text: t('nunca é usada'), tone: 'bad' as const };
          const options = perm.all === 'allow' ? [{ id: 'auto' as Tri, label: t('Liberada'), tone: 'good' }, TRI[2]] : TRI;
          return h(
            'div.setting-row.tool-row',
            h('div.conn-text', h('strong', tool.name), tool.description ? h('span.muted', tool.description) : null, h('span', { className: `now ${out.tone}` }, t('Hoje: {result}', { result: out.text }))),
            segmented(options, perm.all === 'allow' && state === 'allow' ? 'auto' : state, (v) => {
              setOne(tool.name, v);
              drawConns();
              refresh();
            }),
          );
        };
        const section = (title: string, hint: string, list: McpRec['tools']) => {
          if (!list.length) return null;
          const all = (v: Tri) => () => {
            list.forEach((t) => setOne(t.name, v));
            drawConns();
            refresh();
          };
          return h(
            'details.tool-group',
            { open: list.length <= 12 },
            h('summary', h('strong', title), h('span.muted', `${list.length} · ${hint}`)),
            h(
              'div.group-actions',
              h('span.muted', t('Este grupo:')),
              perm.all === 'allow' ? null : h('button.small', { type: 'button', onclick: all('allow') }, t('Liberar tudo')),
              h('button.small', { type: 'button', onclick: all('auto') }, perm.all === 'allow' ? t('Liberar tudo') : t('Tudo automático')),
              h('button.small', { type: 'button', onclick: all('deny') }, t('Bloquear tudo')),
            ),
            h('div.setting-list', ...list.map(row)),
          );
        };
        const body =
          perm.all === 'deny'
            ? h('p.muted', t('Nenhum bot consegue usar esta conexão, mesmo os que têm acesso a ela.'))
            : m.tools.length
              ? h(
                  'div.stack',
                  section(t('Só consultam'), t('não alteram nada no serviço'), m.tools.filter((x) => x.readOnly)),
                  section(m.tools.some((x) => x.readOnly) ? t('Alteram ou apagam') : t('Ferramentas'), m.tools.some((x) => x.readOnly) ? t('criam, mudam ou apagam coisas') : t('a conexão não informa quais só consultam'), m.tools.filter((x) => !x.readOnly)),
                )
              : h('p.muted', t('Ainda não sei quais ferramentas esta conexão oferece. Você pode liberar todas de uma vez acima, ou descobrir a lista para escolher uma a uma.'));
        return h(
          'div.conn-block',
          h(
            'div.conn-row',
            h('span.conn-icon', m.icon),
            h('div.conn-text', h('strong', m.label), h('span.muted', t('Todas as ferramentas desta conexão'), ' ', h('code', `mcp__${m.name}__*`))),
            segmented(
              [
                { id: 'auto', label: t('Escolher uma a uma') },
                { id: 'allow', label: t('Liberar todas'), tone: 'good' },
                { id: 'deny', label: t('Bloquear todas'), tone: 'bad' },
              ] as { id: Tri; label: string; tone?: string }[],
              perm.all,
              (v) => {
                perm.all = v;
                drawConns();
                refresh();
              },
            ),
          ),
          body,
          perm.all === 'deny' ? null : h('div.row', discover),
        );
      }),
    );
  };

  // ----- advanced rules -----
  const validRule = (v: string) => (ruleOk(v) ? null : t('Formato inválido. Exemplos: Bash(git *), Read(~/Documents/**), mcp__linear__*'));
  const allow = chipList(s.allow, t('ex.: Bash(git *)'), refresh, validRule);
  const deny = chipList(s.deny, t('ex.: Read(./.env)'), refresh, validRule);
  const examples = h(
    'div.examples',
    ...RULE_EXAMPLES.map((ex) =>
      h('div.example', h('code', ex.rule), h('span.muted', ex.text), h('button.small', { type: 'button', onclick: () => allow.add(ex.rule) }, t('+ liberar')), h('button.small', { type: 'button', onclick: () => deny.add(ex.rule) }, t('+ bloquear'))),
    ),
  );

  // ----- automations (hooks) -----
  const protect = chipList(s.protect, t('ex.: *.pem ou contratos/*'), refresh, (v) => (/^[^\r\n"]{1,120}$/.test(v) ? null : t('Use um nome de arquivo ou padrão simples, como *.key')));
  const recipes = h('div.setting-list');
  const drawRecipes = () =>
    recipes.replaceChildren(
      ...RECIPE_INFO.map((r) =>
        h(
          'div.setting-row.recipe',
          h('span.conn-icon', r.icon),
          h(
            'div.conn-text',
            toggle(
              r.label,
              !!s.recipes[r.id],
              (v) => {
                s.recipes[r.id] = v;
                drawRecipes();
                refresh();
              },
              r.text,
            ),
            h('span.when', t('Quando roda: {when}', { when: r.when.toLowerCase() })),
            r.id === 'log' ? h('div.row', h('button.small', { type: 'button', onclick: () => void showDiary() }, t('📖 Ver o diário de hoje'))) : null,
            r.id === 'protect' && s.recipes.protect ? h('div.sub', h('h4', t('Arquivos protegidos')), h('p.muted', t('O asterisco vale por qualquer trecho do nome.')), protect.node) : null,
          ),
        ),
      ),
    );

  const toolNames = [...groups.flatMap((g) => g.tools.map((t) => t.id)), ...mcps.map((m) => `mcp__${m.name}__.*`)];
  const HOOK_IDEAS: { label: string; hook: CustomHook }[] = [
    { label: t('🔔 Tocar um bipe quando o bot terminar'), hook: { event: 'Stop', matcher: '', command: 'powershell -NoProfile -Command "[console]::beep(880,250)"' } },
    { label: t('🧹 Formatar o arquivo depois de editar (Prettier)'), hook: { event: 'PostToolUse', matcher: 'Edit|Write', command: 'npx --yes prettier --write --ignore-unknown .' } },
    { label: t('🧪 Rodar os testes quando o bot terminar'), hook: { event: 'Stop', matcher: '', command: 'npm test --silent' } },
  ];
  const custom = h('div.stack');
  const drawCustom = () =>
    custom.replaceChildren(
      ...(s.customHooks.length ? [] : [h('p.muted', t('Nenhuma automação sua ainda. Comece por uma das ideias abaixo ou monte do zero.'))]),
      ...s.customHooks.map((hook, i) => {
        const needsTool = () => hook.event === 'PreToolUse' || hook.event === 'PostToolUse';
        const event = h('select', ...HOOK_EVENTS.map((e) => h('option', { value: e }, HOOK_EVENT_LABEL[e] ?? e)));
        event.value = hook.event;
        event.onchange = () => {
          hook.event = event.value;
          if (!needsTool()) hook.matcher = '';
          drawCustom();
          refresh();
        };
        const matcher = h('input', { value: hook.matcher, placeholder: t('qualquer ferramenta'), spellcheck: false, oninput: () => ((hook.matcher = matcher.value), refresh()) });
        matcher.setAttribute('list', 'kb-tool-names');
        const command = h('input', { value: hook.command, placeholder: t('comando que o computador executa, ex.: node scripts/avisar.js'), spellcheck: false, oninput: () => ((hook.command = command.value), refresh()) });
        return h(
          'div.hook-card',
          h('div.hook-line', h('span.hook-word', t('Quando')), event),
          needsTool() ? h('div.hook-line', h('span.hook-word', t('Com')), matcher, h('span.field-hint', t('Vazio vale para todas. Para várias, separe com | (ex.: Edit|Write).'))) : null,
          h('div.hook-line', h('span.hook-word', t('Rodar')), command),
          h('div.row', h('button.small.danger', { type: 'button', onclick: () => (s.customHooks.splice(i, 1), drawCustom(), refresh()) }, t('Excluir'))),
        );
      }),
      h(
        'div.row.wrap',
        h('button', { type: 'button', onclick: () => (s.customHooks.push({ event: 'PostToolUse', matcher: '', command: '' }), drawCustom(), refresh()) }, t('+ Nova automação')),
        ...HOOK_IDEAS.map((idea) => h('button.small', { type: 'button', onclick: () => (s.customHooks.push({ ...idea.hook }), drawCustom(), refresh()) }, idea.label)),
      ),
    );

  // ----- model, effort, budget -----
  const model = modelSelect(s.model, (v) => ((s.model = v), refresh()));
  const effort = h('select', { onchange: () => ((s.effort = effort.value), refresh()) }, ...EFFORTS.map((e) => h('option', { value: e.id }, e.label)));
  effort.value = s.effort ?? '';
  const budget = h('select', { onchange: () => ((s.dailyBudget = Number(budget.value)), refresh()) });
  const budgets = BUDGETS.includes(s.dailyBudget) ? BUDGETS : [...BUDGETS, s.dailyBudget].sort((a, b) => a - b);
  budget.append(
    ...budgets.map((b) => {
      const n = (b / 1e6).toLocaleString(localeTag());
      return h('option', { value: String(b) }, b <= 1e6 ? t('{n} milhão de tokens por dia', { n }) : t('{n} milhões de tokens por dia', { n }));
    }),
  );
  budget.value = String(s.dailyBudget);

  const flagOptions: { id: Flag; label: string }[] = [
    { id: 'auto', label: t('Automático') },
    { id: 'on', label: t('Ligado') },
    { id: 'off', label: t('Desligado') },
  ];
  const flags = h(
    'div.setting-list',
    ...FLAGS.map((f) =>
      h(
        'div.setting-row',
        h('div.conn-text', h('strong', f.label), h('span.muted', f.text)),
        segmented(flagOptions, s.flags[f.id] ?? 'auto', (v) => {
          if (v === 'auto') delete s.flags[f.id];
          else s.flags[f.id] = v;
          refresh();
        }),
      ),
    ),
  );

  const companyText = h('textarea', {
    rows: 8,
    value: company,
    placeholder: t('Exemplo: Somos a Padaria do Zé, em Curitiba. Vendemos pães artesanais para cafés da região. Nosso tom é simples e próximo. Nunca prometemos prazo de entrega sem confirmar comigo.'),
    oninput: () => ((company = companyText.value), refresh()),
  });

  const base = h('textarea.code', {
    rows: 8,
    spellcheck: false,
    value: JSON.stringify(s.baseSettings, null, 2),
    oninput: () => {
      try {
        const parsed = JSON.parse(base.value || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) s.baseSettings = parsed;
        base.classList.remove('invalid');
      } catch {
        base.classList.add('invalid');
      }
      refresh();
    },
  });

  const save = h(
    'button.primary',
    {
      onclick: async () => {
        if (base.classList.contains('invalid')) return toast(t('O trecho de settings.json escrito à mão não é um JSON válido'), 'error');
        if (s.customHooks.some((c) => !c.command.trim())) return toast(t('Há uma automação sem comando. Preencha ou remova.'), 'error');
        if (s.permissionMode === 'bypassPermissions' && ctx.state.settings.permissionMode !== 'bypassPermissions') {
          if (!confirm(t('Bypass como padrão faz todos os bots executarem qualquer ação sem perguntar. Confirmar?'))) return;
        }
        try {
          await api.saveSettings({ ...s, company });
          dirty = false;
          if (s.locale !== getLocale()) {
            // Every screen is rebuilt in the new language.
            storeLocale(s.locale);
            return location.reload();
          }
          await ctx.reload();
          toast(t('Ajustes salvos'));
          refresh(false);
        } catch (e) {
          toast(errorText(e), 'error');
        }
      },
    },
    t('Salvar ajustes'),
  );

  // ----- this computer -----
  const programs = h('div.tool-grid', h('span.muted', t('Verificando os programas instalados…')));
  api
    .tools()
    .then((list) =>
      programs.replaceChildren(
        ...list.map((p) => h('div', { className: `tool ${p.found ? 'found' : ''}` }, h('strong', `${p.found ? '✓' : '–'} ${p.label}`), h('span.muted', p.found ? t('instalado') : t('não encontrado · {why}', { why: p.why })), !p.found && p.url ? h('a', { href: p.url, target: '_blank', rel: 'noreferrer' }, t('Como instalar')) : null)),
      ),
    )
    .catch(() => programs.replaceChildren(h('span.muted', t('Não foi possível verificar.'))));
  const open = (kind: 'vault' | 'home') => () => api.open(kind).catch((e) => toast(errorText(e), 'error'));

  drawModes();
  drawTools();
  drawConns();
  drawRecipes();
  drawCustom();
  refresh(false);

  const legend = h(
    'div.legend',
    marked(t('**Automático** segue a autonomia escolhida e não escreve nada no arquivo.')),
    marked(t('**Liberada** funciona sempre, sem depender da autonomia.'), 'good'),
    marked(t('**Bloqueada** nunca é usada. O bloqueio vence qualquer liberação.'), 'bad'),
  );

  const permTab = h(
    'div.stack',
    h('div.panel', h('h3', t('1. Autonomia')), h('p.muted', t('O quanto os bots agem sozinhos. Vale para todos; cada bot pode ter a sua na página dele.')), modes),
    h(
      'div.panel',
      h('h3', t('2. Ferramentas do Claude Code')),
      h('p.muted', t('Tudo o que um bot sabe fazer no seu computador. Em cada linha, "Hoje" mostra o que acontece com a escolha atual.')),
      legend,
      toolsHost,
      claudeTools.length ? null : h('p.muted', t('A lista completa aparece depois da primeira tarefa de qualquer bot, quando o Claude Code informa as ferramentas da versão instalada.')),
    ),
    h(
      'div.panel',
      h('details.advanced', h('summary', t('Regras finas (liberar só uma parte de uma ferramenta)')),
        h('p.muted', t('Uma regra é o nome da ferramenta e, entre parênteses, o que ela alcança. O asterisco vale por qualquer coisa: Bash(git *) cobre todo comando que começa com git.')),
        h('h4', t('Sempre liberar')),
        allow.node,
        h('h4', t('Sempre bloquear')),
        deny.node,
        h('h4', t('Exemplos prontos')),
        examples,
      ),
    ),
  );
  const connTab = h(
    'div.stack',
    h('div.panel', h('h3', t('Ferramentas de cada conexão')), h('p.muted', t('Aqui você decide o que os bots podem fazer em cada serviço conectado. Quais bots enxergam cada conexão se escolhe na página do bot, em Conexões.')), legend.cloneNode(true) as HTMLElement, connsHost),
  );
  const autoTab = h(
    'div.stack',
    h('div.panel', h('h3', t('Automações prontas')), h('p.muted', t('Regras que o computador aplica sozinho enquanto os bots trabalham. Não gastam nada do seu plano: são programas pequenos, não inteligência artificial.')), recipes),
    h(
      'div.panel',
      h('h3', t('Suas automações')),
      h('p.muted', t('Monte a frase: quando algo acontecer, rodar um comando. No Claude Code isso se chama hook. Se o comando terminar com erro de código 2 antes de uma ferramenta, a ação do bot é barrada.')),
      custom,
      h('datalist', { id: 'kb-tool-names' }, ...toolNames.map((t) => h('option', { value: t }))),
    ),
    h('div.panel', h('h3', t('Chaves gerais')), flags),
  );
  const language = h('select', { onchange: () => ((s.language = language.value), refresh()) }, h('option', { value: '' }, t('Automático (o idioma do KodeBots)')), h('option', { value: 'português do Brasil' }, t('Sempre em português')), h('option', { value: 'english' }, t('Sempre em inglês')), h('option', { value: 'español' }, t('Sempre em espanhol')));
  language.value = s.language ?? '';
  const localeSelect = h('select', { onchange: () => ((s.locale = localeSelect.value as Locale), refresh()) }, ...LOCALES.map((l) => h('option', { value: l.id }, `${l.flag} ${l.label}`)));
  localeSelect.value = s.locale ?? getLocale();
  const recallOut = h('p.muted');
  const recallBtn = h('button.small', { type: 'button' }, t('🧪 Testar a memória'));
  recallBtn.onclick = async () => {
    recallBtn.disabled = true;
    recallOut.textContent = t('Testando…');
    try {
      const r = await api.recallTest();
      const pc = (n: number) => `${Math.round(n * 100)}%`;
      if (r.queries) {
        const found = t(
          '{notes} anotações em {chunks} trechos. Procurando cada anotação por uma pergunta montada com o título e as palavras mais raras dela: achou na 1ª posição em {top1} das vezes, entre as 3 primeiras em {top3} e entre as 5 primeiras em {top5} (Recall@1/3/5). Posição média da resposta certa (MRR): {mrr}. Trechos certos entre os 5 primeiros (Precision@5): {precision}.',
          { notes: r.notes, chunks: r.chunks, top1: pc(r.recall['1']), top3: pc(r.recall['3']), top5: pc(r.recall['5']), mrr: r.mrr.toFixed(2), precision: pc(r.precision) },
        );
        // The misses are a sentence of their own, added only when there are any.
        recallOut.textContent = r.misses.length ? `${found} ${t('Não achou: {list}.', { list: r.misses.join(', ') })}` : found;
      } else {
        recallOut.textContent = t('Ainda não há anotações suficientes para testar.');
      }
    } catch (e) {
      recallOut.textContent = errorText(e);
    }
    recallBtn.disabled = false;
  };
  const boxOf = (el: HTMLElement) => el.querySelector('input') as HTMLInputElement;

  // ----- search by meaning -----
  const meaningBox = h('div.meaning-box');
  let meaningStop: AbortController | null = null;
  const drawMeaning = async (progress = '') => {
    let m: MeaningStatus;
    try {
      m = await api.meaning();
    } catch (e) {
      return meaningBox.replaceChildren(h('span.muted', errorText(e)));
    }
    const prepare = (label: string) =>
      h(
        'button.small',
        {
          type: 'button',
          onclick: async () => {
            meaningStop = new AbortController();
            void drawMeaning(t('Começando…'));
            let failed = '';
            try {
              await api.prepareMeaning((ev) => {
                const pct = ev.total ? Math.round((ev.done / ev.total) * 100) : 0;
                if (ev.step === 'model') progressLine.textContent = t('Baixando o modelo: {pct}%', { pct });
                else if (ev.step === 'index') progressLine.textContent = t('Lendo as notas: {done} de {total} trechos', { done: ev.done, total: ev.total });
                else if (ev.step === 'done' && !ev.ok) failed = ev.error || t('Não consegui preparar a busca por significado.');
              }, meaningStop.signal);
            } catch (e) {
              if (!meaningStop.signal.aborted) failed = errorText(e);
            }
            meaningStop = null;
            if (failed) toast(failed, 'error');
            void drawMeaning();
          },
        },
        label,
      );
    const progressLine = h('span.muted', progress);
    if (meaningStop) return meaningBox.replaceChildren(progressLine, h('button.small', { type: 'button', onclick: () => meaningStop?.abort() }, t('Parar')));
    const mb = Math.round(m.downloadBytes / 1e6);
    if (!m.local) return meaningBox.replaceChildren(h('span.muted', t('O Ollama está apontado para outro computador. A busca por significado só funciona com o Ollama deste computador, para as notas não saírem daqui.')));
    if (!m.installed)
      return meaningBox.replaceChildren(
        h('span.muted', t('Precisa do Ollama, um programa gratuito que roda modelos neste computador. Instale pelo site oficial e volte aqui.')),
        h('a.link', { href: 'https://ollama.com/download', target: '_blank', rel: 'noreferrer' }, t('Abrir o site do Ollama')),
      );
    if (!m.ready) return meaningBox.replaceChildren(h('span.muted', t('Ainda não está preparada. Preparar baixa um modelo de {mb} MB para este computador, uma vez só. Depois disso, nada sai daqui.', { mb })), prepare(t('Preparar a busca por significado')));
    if (m.indexed < m.pieces) return meaningBox.replaceChildren(h('span.now.mid', t('Pronta para {a} de {b} trechos das notas.', { a: m.indexed, b: m.pieces })), prepare(t('Ler os trechos que faltam')));
    meaningBox.replaceChildren(h('span.now.good', m.pieces ? t('Ligada: os {n} trechos das notas estão prontos. Notas novas entram sozinhas.', { n: m.pieces }) : t('Ligada. Ainda não há notas para ler.')));
  };
  void drawMeaning();

  // ----- approve on the phone -----
  const phoneBox = h('div.phone-box');
  const drawPhone = async () => {
    if (!s.phone) return phoneBox.replaceChildren();
    try {
      const p = await api.phone();
      if (!p.running) return phoneBox.replaceChildren(h('p.field-hint.danger', t('Não consegui abrir a porta para o celular neste computador. Desligue e ligue de novo; se continuar, outro programa pode estar usando a mesma porta.')));
      if (!p.url) return phoneBox.replaceChildren(h('p.muted', t('Este computador não está em nenhuma rede agora. Conecte ao Wi-Fi e abra esta tela de novo.')));
      const address = h('code.phone-url', p.url);
      phoneBox.replaceChildren(
        p.qr.length ? qrCanvas(p.qr) : h('span'),
        h(
          'div.phone-how',
          h('strong', t('Aponte a câmera do celular para o código')),
          h('span.muted', t('Ou digite este endereço no navegador do celular:')),
          address,
          h(
            'div.row',
            h('button.small', { type: 'button', onclick: () => void navigator.clipboard.writeText(p.url).then(() => toast(t('Endereço copiado')), () => toast(t('Não consegui copiar'), 'error')) }, t('Copiar o endereço')),
            h(
              'button.small',
              {
                type: 'button',
                onclick: async () => {
                  if (!confirm(t('Gerar um endereço novo? O endereço que está no celular para de funcionar e você precisa apontar a câmera de novo.'))) return;
                  await api.rotatePhone().catch((e) => toast(errorText(e), 'error'));
                  void drawPhone();
                },
              },
              t('Gerar novo endereço'),
            ),
          ),
          h('span.muted', t('Guarde a página nos favoritos do celular. Quem tiver este endereço e estiver na sua rede consegue aprovar ou negar pedidos: não compartilhe. Se alguém viu, gere um endereço novo.')),
          h('span.muted', t('Na primeira vez, o sistema pode perguntar se o KodeBots pode ser acessado pela rede. Permita só em redes particulares, como a de casa ou a do escritório.')),
        ),
      );
    } catch (e) {
      phoneBox.replaceChildren(h('p.muted', errorText(e)));
    }
  };
  // Asking the bots for work from the phone: a bigger access than approving, with a switch of its own.
  const sendToggle: HTMLElement = toggle(
    t('Pedir tarefas aos bots pelo celular'),
    !!s.phone && !!s.phoneTasks,
    (v) => {
      void api.setPhoneTasks(v).then(
        () => {
          s.phoneTasks = ctx.state.settings.phoneTasks = v;
          toast(v ? t('Tarefas pelo celular ligadas') : t('Tarefas pelo celular desligadas'));
          // The office starts reading the line at once, so a task sent in the next seconds does not wait for the slow reading.
          window.dispatchEvent(new Event('kodebots:phone-tasks'));
        },
        (e) => {
          boxOf(sendToggle).checked = !v;
          toast(errorText(e), 'error');
        },
      );
    },
    t('A página do celular ganha um campo para pedir uma tarefa a um bot e mostra a resposta quando ele termina. O bot trabalha neste computador, com as mesmas permissões e os mesmos limites de uma tarefa pedida aqui, e o KodeBots precisa estar aberto. A página não abre as suas notas, arquivos ou conversas, mas a resposta de um bot pode trazer o que esse bot consegue ler. Quem tiver o endereço da página e estiver na sua rede Wi-Fi consegue pedir trabalho aos bots: ligue só se o endereço estiver em boas mãos. Um acesso novo pedido por uma tarefa do celular só é liberado aqui, no computador.'),
  );
  sendToggle.hidden = !s.phone;
  const phoneToggle: HTMLElement = toggle(
    t('Responder aos pedidos dos bots pelo celular'),
    !!s.phone,
    (v) => {
      // Saved at once, apart from the rest of the form: the code only exists after the door is open.
      void api.saveSettings({ phone: v }).then(
        () => {
          s.phone = ctx.state.settings.phone = v;
          // Tasks from the phone never outlive the page: turned off here, they are off too, until turned on again on purpose.
          if (!v) s.phoneTasks = ctx.state.settings.phoneTasks = boxOf(sendToggle).checked = false;
          sendToggle.hidden = !v;
          toast(v ? t('Aprovação pelo celular ligada') : t('Aprovação pelo celular desligada'));
          void drawPhone();
        },
        (e) => {
          boxOf(phoneToggle).checked = !v;
          toast(errorText(e), 'error');
        },
      );
    },
    t('Quando um bot pedir uma aprovação ou a sua ajuda, o pedido aparece também em uma página no celular, e você responde de lá. Só funciona com o celular na mesma rede Wi-Fi deste computador, com o KodeBots aberto. Nada passa pela internet.'),
  );
  void drawPhone();
  const phonePanel = h('div.panel', h('h3', t('Aprovar pelo celular')), phoneToggle, phoneBox, sendToggle);

  // ----- close the app -----
  const closeButton = h(
    'button.danger',
    {
      type: 'button',
      onclick: async () => {
        closeButton.disabled = true;
        try {
          try {
            await api.quit();
          } catch (e) {
            // Refused because a bot is working: the owner decides whether to interrupt it.
            const working = (await api.state().catch(() => null))?.busy.length ?? 0;
            if (!working || !confirm(t('Há bots trabalhando agora. Fechar o KodeBots interrompe o trabalho deles. Fechar mesmo assim?'))) {
              if (!working) toast(errorText(e), 'error');
              return;
            }
            await api.quit(true);
          }
          // Nothing answers from here on. The screens give way to a page of its own, with one sentence
          // and none of the app's timers, so nothing is left asking a server that is gone.
          const note = h('main', h('h1', t('O KodeBots foi fechado')), h('p', t('Você já pode fechar esta janela. Para usar de novo, abra o KodeBots pelo ícone.')));
          const style = 'body{margin:0;font-family:system-ui,sans-serif;background:#f5efe4;color:#2a2233}main{display:grid;place-content:center;gap:8px;min-height:100vh;padding:24px;box-sizing:border-box;text-align:center}h1{margin:0;font-size:28px}p{margin:0;color:#7a7286;font-size:16px}';
          const page = `<!doctype html><html lang="${document.documentElement.lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>KodeBots</title><style>${style}</style>${note.outerHTML}</html>`;
          location.replace(URL.createObjectURL(new Blob([page], { type: 'text/html' })));
        } catch (e) {
          toast(errorText(e), 'error');
        } finally {
          closeButton.disabled = false;
        }
      },
    },
    t('Fechar o KodeBots'),
  );
  const closePanel = ctx.state.canClose
    ? h('div.panel', { id: 'close-app' }, h('h3', t('Fechar o KodeBots')), h('p.muted', t('Fechar a janela das telas não desliga o KodeBots: ele continua aberto neste computador. Use este botão para desligar de verdade. Para voltar, abra o KodeBots pelo ícone.')), h('div.row', closeButton))
    : null;

  // ----- trash -----
  const TRASH_KIND: Record<TrashEntry['kind'], { icon: string; label: string }> = {
    bot: { icon: '🤖', label: t('Bot') },
    project: { icon: '📁', label: t('Projeto') },
    note: { icon: '📝', label: t('Nota') },
    session: { icon: '💬', label: t('Conversa') },
    task: { icon: '☑️', label: t('Tarefa') },
    connection: { icon: '🔌', label: t('Conexão') },
    routine: { icon: '⏰', label: t('Rotina') },
    other: { icon: '📦', label: t('Arquivo guardado') },
  };
  const trashList = h('div.setting-list');
  const drawTrash = async () => {
    let list: TrashEntry[];
    try {
      list = await api.trash();
    } catch (e) {
      return trashList.replaceChildren(h('p.muted', errorText(e)));
    }
    if (!list.length) return trashList.replaceChildren(h('p.muted', t('A lixeira está vazia.')));
    const day = (ms: number) => (ms ? new Date(ms).toLocaleString(localeTag(), { dateStyle: 'short', timeStyle: 'short' }) : '');
    trashList.replaceChildren(
      ...list.map((e) => {
        const info = TRASH_KIND[e.kind] ?? TRASH_KIND.other;
        const back = h(
          'button.small',
          {
            type: 'button',
            onclick: async () => {
              back.disabled = true;
              try {
                const r = await api.restoreTrash(e.name);
                await ctx.reload();
                toast(t('Recuperado: {label}', { label: r.label }));
              } catch (err) {
                toast(errorText(err), 'error');
              }
              void drawTrash();
            },
          },
          t('Recuperar'),
        );
        const facts = [info.label, day(e.at) ? t('excluído em {when}', { when: day(e.at) }) : '', e.origin ?? ''].filter(Boolean).join(' · ');
        return h('div.setting-row', h('span.conn-icon', info.icon), h('div.conn-text', h('strong', e.label), h('span.muted', facts)), e.restorable ? back : h('span.muted', t('Recupere pela pasta')));
      }),
    );
  };
  const trashTab = h(
    'div.stack',
    h(
      'div.panel',
      h('h3', t('Lixeira')),
      h('p.muted', t('Tudo o que você ou um bot exclui vem para cá, e nada é apagado de verdade pelo KodeBots. Recuperar devolve o item ao lugar de onde saiu.')),
      trashList,
      h('div.row', h('button', { type: 'button', onclick: () => api.open('trash').catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir a pasta da lixeira')), h('span.muted', t('Para liberar espaço, apague os arquivos direto nessa pasta.'))),
    ),
  );
  const judgeToggle: HTMLElement = toggle(
    t('Conferente automático no quadro de tarefas'),
    s.autoJudge !== false,
    (v) => {
      s.autoJudge = v;
      // Without the checker there is no verdict to approve on.
      if (!v) boxOf(approveToggle).checked = s.autoApprove = false;
      refresh();
    },
    t('Quando um bot termina uma tarefa do quadro, o modelo pequeno (Haiku) compara o pedido com a entrega, lê os arquivos que o bot salvou e avisa se algo ficou faltando, antes de você conferir.'),
  );
  const approveToggle: HTMLElement = toggle(
    t('Aprovar sozinho o que o conferente aprovou'),
    !!s.autoApprove,
    (v) => {
      s.autoApprove = v;
      if (v) boxOf(judgeToggle).checked = s.autoJudge = true;
      refresh();
    },
    t('Ligado: a tarefa que o conferente considerar cumprida vai direto para "Concluído". Você só olha o que ele marcou com observação e o que travou. Desligado: toda tarefa espera o seu "Aprovar".'),
  );
  const smartPanel = h(
    'div.panel',
    h('h3', t('Memória e economia')),
    h('p.muted', t('Ajudas que rodam sozinhas para gastar menos e errar menos.')),
    h(
      'div.setting-list',
      h('div.setting-row', h('span.conn-icon', '🧠'), h('div.conn-text', toggle(t('Lembrar das anotações da empresa'), s.recall !== false, (v) => ((s.recall = v), refresh()), t('Antes de uma tarefa nova, o KodeBots procura nas notas da empresa os trechos que têm a ver com o pedido e entrega ao bot. A busca é feita neste computador, por palavras (BM25), e não gasta nada.')), h('div.row', recallBtn), recallOut)),
      h(
        'div.setting-row',
        h('span.conn-icon', '🧭'),
        h(
          'div.conn-text',
          h('strong', t('Busca por significado')),
          h('span.muted', t('Além das palavras, o KodeBots passa a achar as notas que falam do mesmo assunto com outras palavras (por exemplo, "reembolso" e "devolução do dinheiro"). Usa um modelo pequeno que roda neste computador, e não gasta nada do seu plano.')),
          meaningBox,
        ),
      ),
      h('div.setting-row', h('span.conn-icon', '🧑‍⚖️'), h('div.conn-text', judgeToggle)),
      h('div.setting-row', h('span.conn-icon', '✅'), h('div.conn-text', approveToggle)),
      h('div.setting-row', h('span.conn-icon', '🪙'), h('div.conn-text', h('strong', t('Tarefa pequena, modelo pequeno')), h('span.muted', t('Com o modelo "Automático econômico" acima, cada tarefa vai para o modelo mais barato que dá conta dela. Os julgamentos de bastidor (conferente, adversário dos clones) usam sempre o Haiku. Veja o resultado em Uso → Por modelo.')))),
    ),
  );
  const modelTab = h(
    'div.stack',
    h(
      'div.panel',
      h('h3', t('Modelo e consumo')),
      h('div.grid2', field(t('Modelo padrão'), model), field(t('Esforço de raciocínio'), effort, t('Mais esforço dá respostas melhores e gasta mais.'))),
      field(t('Limite diário'), budget, t('Ao atingir o limite, novas tarefas são recusadas até amanhã. Uma tarefa simples gasta de 10 a 40 mil tokens.')),
      field(t('Idioma do KodeBots'), localeSelect, t('O idioma das telas e dos avisos. A tela recarrega ao salvar.')),
      field(t('Língua das respostas'), language),
    ),
    smartPanel,
    h('div.panel', h('h3', t('Sobre a empresa')), h('p.muted', t('Todo bot lê este texto antes de cada tarefa. Diga o que a empresa faz, para quem, e o que nunca deve acontecer. Fica salvo como Empresa.md nas notas da empresa.')), companyBanner(ctx, 'settings'), companyText),
  );
  const machineTab = h(
    'div.stack',
    h(
      'div.panel',
      h('h3', t('Neste computador')),
      h(
        'dl.facts',
        h('dt', 'Claude Code'),
        h('dd', claude.found ? t('{version} em {path}', { version: claude.version, path: claude.path }) : t('não encontrado')),
        h('dt', t('Login')),
        h('dd', t('Feito por você no próprio Claude Code. O KodeBots não vê nem guarda a sua conta.')),
        h('dt', t('Dados do KodeBots')),
        h('dd', home, ' ', h('button.small', { onclick: open('home') }, t('📂 Abrir'))),
        h('dt', t('Notas da empresa')),
        h(
          'dd',
          vault,
          ' ',
          h('button.small', { onclick: open('vault') }, t('📂 Abrir')),
          h('span.field-hint', t('As notas são arquivos de texto comuns (Markdown), guardados só neste computador. Abra a pasta para ler ou editar com qualquer editor.')),
        ),
      ),
      h('h4', t('Programas que os bots podem aproveitar')),
      programs,
    ),
    phonePanel,
    closePanel,
    h('div.panel', h('h3', t('Escrever settings.json à mão')), h('p.muted', t('Opcional. O que estiver aqui entra no arquivo de todos os bots, junto com o que as outras abas geram (env, statusLine e outras chaves).')), base),
  );

  const skills = ctx.state.skills;
  const skillsTab = h(
    'div.stack',
    h(
      'div.panel',
      h('h3', t('Skills e comandos')),
      h('p.muted', t('Skills são receitas prontas que os bots seguem: como escrever um post, montar uma proposta, responder um cliente. No campo de tarefa do escritório, digite / para escolher uma. Aparecem aqui as da empresa (todo bot recebe) e as do seu perfil do Claude Code.')),
      skills.length
        ? h(
            'div.setting-list',
            ...skills.map((k) => h('div.setting-row', h('span.conn-icon', k.kind === 'skill' ? '✨' : '⌨️'), h('div.conn-text', h('strong', `/${k.name}`), h('span.muted', k.description || t('Sem descrição.'))), h('span.chip', k.source))),
          )
        : h('p.muted', t('Nenhuma skill encontrada ainda.')),
      h('div.row', h('button', { onclick: () => api.open('home').catch((e) => toast(errorText(e), 'error')) }, t('📂 Abrir a pasta do KodeBots')), h('span.muted', t('Para criar a sua, faça uma pasta dentro de "skills" com um arquivo SKILL.md.'))),
    ),
  );

  const aside = h(
    'aside.live-panel',
    h('h3', t('O que está valendo')),
    summary,
    h('details', h('summary', t('Ver o arquivo gerado (settings.json)')), h('p.muted', t('Montado na hora a partir das suas escolhas. É este arquivo que cada bot recebe (só com as conexões dele).')), json),
  );

  return h(
    'div.page.settings',
    pageHead(t('Ajustes'), t('Valem para a empresa inteira. Nada aqui exige saber programar: escolha nas listas e veja o resultado ao lado.'), h('div.row', dirtyNote, save)),
    h(
      'div.settings-layout',
      tabs([
        { label: t('🎚️ Permissões'), body: permTab, id: 'perm' },
        { label: t('🔌 Conexões'), body: connTab },
        { label: t('⚙️ Automações'), body: autoTab, id: 'auto' },
        { label: t('✨ Skills'), body: skillsTab },
        { label: t('🧠 Modelo e empresa'), body: modelTab, id: 'model' },
        { label: t('💻 Computador'), body: machineTab, id: 'computer' },
        { label: t('🗑️ Lixeira'), body: trashTab, id: 'trash', onShow: () => void drawTrash() },
      ], startTab),
      aside,
    ),
  );
}
