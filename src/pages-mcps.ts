import { api, type McpRec } from './api';
import { AUTH_LABEL, CATALOG, type CatalogItem } from './catalog';
import { h, toast } from './dom';
import { t } from './i18n';
import { errorText, field, pageHead, type Ctx } from './pages';
import { STUDIO_ID, studioPanel } from './studio';

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? values[key] : all));

/** Checkboxes to choose which bots get a connection. */
function botPicker(ctx: Ctx, selected: Set<string>) {
  return h(
    'div.pick-bots',
    ...ctx.state.bots.map((b) => {
      const box = h('input', { type: 'checkbox', checked: selected.has(b.id), onchange: () => (box.checked ? selected.add(b.id) : selected.delete(b.id)) });
      return h('label.check', box, b.name, h('span.muted', b.role));
    }),
  );
}

async function login(ctx: Ctx, m: McpRec, button: HTMLButtonElement) {
  button.disabled = true;
  button.textContent = t('Aguardando o login no navegador…');
  try {
    await api.loginMcp(m.id);
    toast(t('Login em {label} concluído', { label: m.label }));
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    button.disabled = false;
    button.textContent = t('Fazer login');
    void ctx;
  }
}

export function mcpsPage(ctx: Ctx): HTMLElement {
  const dialog = h('dialog.sheet');
  const close = () => dialog.close();
  const done = async (msg: string) => {
    await ctx.reload();
    toast(msg);
    close();
    ctx.go('mcps');
  };

  /** Guided form for a catalog item: only the fields that item needs. */
  const connect = (item: CatalogItem) => {
    const values: Record<string, string> = {};
    const inputs = (item.fields ?? []).map((f) => {
      const input = h('input', { type: f.secret ? 'password' : 'text', placeholder: f.placeholder ?? '', autocomplete: 'off', oninput: () => (values[f.key] = input.value.trim()) });
      return field(f.label, input);
    });
    const who = new Set(ctx.state.bots.map((b) => b.id));
    const save = h('button.primary', item.auth === 'oauth' ? t('Salvar e fazer login') : t('Conectar'));
    save.onclick = async () => {
      const missing = (item.fields ?? []).find((f) => !values[f.key]);
      if (missing) return toast(t('Preencha: {label}', { label: missing.label }), 'error');
      save.disabled = true;
      try {
        const secrets: Record<string, string> = {};
        for (const [k, v] of Object.entries(item.secrets ?? {})) secrets[k] = fill(v, values);
        const saved = await api.saveMcp({
          name: item.id,
          label: item.label,
          icon: item.icon,
          type: item.type,
          url: item.url ? fill(item.url, values) : '',
          command: item.command ? fill(item.command, values) : '',
          auth: item.auth,
          secrets,
          bots: [...who],
        });
        if (item.auth === 'oauth') {
          save.textContent = t('Aguardando o login no navegador…');
          await api.loginMcp(saved.id).catch((e) => toast(t('{error} Você pode tentar de novo em "Fazer login".', { error: errorText(e) }), 'error'));
        }
        await done(t('{label} conectado', { label: item.label }));
      } catch (e) {
        toast(errorText(e), 'error');
        save.disabled = false;
      }
    };

    dialog.replaceChildren(
      h(
        'div.sheet-body',
        h('div.sheet-head', h('span.cat-icon', item.icon), h('div', h('h2', t('Conectar {label}', { label: item.label })), h('p.muted', item.blurb))),
        item.needs ? h('p.tip', t('Esta conexão roda neste computador e precisa do {needs} instalado. Veja em Ajustes → Neste computador se ele foi encontrado.', { needs: item.needs })) : null,
        item.help ? h('p.steps', h('strong', `${t('Onde encontro?')} `), item.help.text, ' ', h('a', { href: item.help.url, target: '_blank', rel: 'noreferrer' }, t('Abrir a página'))) : null,
        h('p.steps', h('strong', `${t('O que os bots poderão fazer:')} `), t('ao conectar, todas as ações desta conexão ficam liberadas para os bots que você marcar. Para liberar só algumas, abra Ajustes → Conexões depois.')),
        item.auth === 'oauth'
          ? h(
              'p.steps',
              h('strong', `${t('Como funciona:')} `),
              t('ao salvar, o seu Claude Code abre o navegador para você entrar na sua conta do {label}. O KodeBots não vê a sua senha. Esse tipo de login ainda é experimental aqui: se o bot avisar que a conexão precisa de login, use o botão "Fazer login" na lista.', { label: item.label }),
            )
          : null,
        ...inputs,
        h('div.field', h('span.field-label', t('Quais bots podem usar')), botPicker(ctx, who)),
        item.fields?.length ? h('p.muted', t('O token fica só neste computador, guardado em um cofre criptografado, e não volta para esta tela.')) : null,
        h('div.row', save, h('button', { onclick: close }, t('Cancelar')), item.docs ? h('a.link', { href: item.docs, target: '_blank', rel: 'noreferrer' }, t('Documentação oficial')) : null),
      ),
    );
    dialog.showModal();
  };

  /** Free-form form, for servers that are not in the catalog and for editing. */
  const custom = (m?: McpRec) => {
    const label = h('input', { value: m?.label ?? '', placeholder: t('ex.: Sistema interno') });
    const type = h('select', { onchange: () => sync() }, h('option', { value: 'http' }, t('Servidor remoto (endereço https)')), h('option', { value: 'stdio' }, t('Programa neste computador (comando)')), h('option', { value: 'sse' }, t('Servidor remoto antigo (SSE)')));
    type.value = m?.type ?? 'http';
    const command = h('input', { value: m?.command ?? '', placeholder: t('npx -y pacote-do-mcp') });
    const url = h('input', { value: m?.url ?? '', placeholder: t('https://exemplo.com/mcp') });
    const secrets = h('textarea', {
      rows: 3,
      placeholder: m?.secretKeys.length ? t('Já definidas: {keys}. Deixe vazio para manter.', { keys: m.secretKeys.join(', ') }) : t('NOME=valor (uma por linha)'),
      spellcheck: false,
    });
    const oauth = h('input', { type: 'checkbox', checked: m?.auth === 'oauth' });
    const commandField = field(t('Comando'), command, t('Use {botDir} para a pasta de cada bot; assim cada um ganha o próprio perfil ou cache.'));
    const urlField = field(t('Endereço'), url);
    const secretField = field(t('Credenciais'), secrets);
    const oauthField = h('label.check', oauth, t('Esta conexão usa login pelo navegador (OAuth)'));
    const sync = () => {
      commandField.hidden = type.value !== 'stdio';
      urlField.hidden = oauthField.hidden = type.value === 'stdio';
      secretField.querySelector('.field-label')!.textContent = type.value === 'stdio' ? t('Variáveis de ambiente') : t('Cabeçalhos (ex.: Authorization=Bearer …)');
    };
    sync();
    const who = new Set(ctx.state.bots.filter((b) => (m ? b.mcps.includes(m.id) : true)).map((b) => b.id));
    const save = h('button.primary', t('Salvar conexão'));
    save.onclick = async () => {
      try {
        const saved = await api.saveMcp({
          id: m?.id,
          name: m?.name ?? label.value,
          label: label.value,
          icon: m?.icon,
          type: type.value as McpRec['type'],
          command: command.value,
          url: url.value,
          auth: oauth.checked && type.value !== 'stdio' ? 'oauth' : undefined,
          secretsText: secrets.value,
          bots: [...who],
        });
        await done(t('Conexão salva'));
        // The address or the command changed: the old credentials were not sent to the new place.
        if (saved.secretsDropped) toast(t('O endereço ou o comando desta conexão mudou, então as credenciais antigas foram apagadas por segurança. Clique em Editar e informe as credenciais de novo.'), 'error');
      } catch (e) {
        toast(errorText(e), 'error');
      }
    };
    dialog.replaceChildren(
      h(
        'div.sheet-body',
        h('div.sheet-head', h('span.cat-icon', m?.icon ?? '🔌'), h('div', h('h2', m ? t('Editar {label}', { label: m.label }) : t('Conexão personalizada')), h('p.muted', t('Para servidores MCP que não estão no catálogo. Quem forneceu o servidor informa o endereço ou o comando.')))),
        h('div.grid2', field(t('Nome'), label), field(t('Tipo'), type)),
        commandField,
        urlField,
        oauthField,
        secretField,
        h('div.field', h('span.field-label', t('Quais bots podem usar')), botPicker(ctx, who)),
        h('div.row', save, h('button', { onclick: close }, t('Cancelar'))),
      ),
    );
    dialog.showModal();
  };

  // ----- installed -----
  const mine = h('div.stack');
  if (!ctx.state.mcps.length) mine.append(h('div.panel.empty-state', h('p', t('Nenhuma conexão ainda. Escolha uma no catálogo abaixo: você conecta uma vez e decide quais bots podem usar.'))));
  for (const m of ctx.state.mcps) {
    const users = ctx.state.bots.filter((b) => b.mcps.includes(m.id)).map((b) => b.name);
    const loginBtn = h('button', t('Fazer login'));
    loginBtn.onclick = () => void login(ctx, m, loginBtn);
    mine.append(
      h(
        'div.panel.mcp',
        h('span.cat-icon', m.icon),
        h(
          'div.mcp-text',
          h('div.row', h('strong', m.label), h('span.chip', m.type === 'stdio' ? t('neste computador') : t('remoto')), h('span.chip', AUTH_LABEL[m.auth])),
          h('span.muted', users.length ? t('Liberada para: {bots}', { bots: users.join(', ') }) : t('Nenhum bot usa ainda. Clique em Editar para liberar.')),
          // Sealed with a key this computer no longer has: the bots would connect without the credential.
          m.locked ? h('span.field-hint.danger', t('Este computador não consegue abrir a credencial guardada desta conexão. Clique em Editar e informe a credencial de novo.')) : null,
          // The studio's command is a word only KodeBots understands: nothing useful to show.
          m.name === STUDIO_ID ? null : h('code', m.type === 'stdio' ? m.command : m.url),
        ),
        h(
          'div.row',
          m.auth === 'oauth' ? loginBtn : null,
          h('button', { onclick: () => custom(m) }, t('Editar')),
          h(
            'button.danger',
            {
              onclick: async () => {
                if (!confirm(t('Excluir a conexão {label}?', { label: m.label }))) return;
                await api.deleteMcp(m.id).catch((e) => toast(errorText(e), 'error'));
                await ctx.reload();
                ctx.go('mcps');
              },
            },
            t('Excluir'),
          ),
        ),
      ),
    );
  }

  // ----- catalog -----
  const search = h('input', { type: 'search', placeholder: t('Procurar: Plane, GitHub, navegador…'), oninput: () => drawCatalog() });
  const grid = h('div.cat-grid');
  // CATALOG categories are already in the owner's language, so the "all" chip is too.
  const ALL = t('Todas');
  const categories = [ALL, ...new Set(CATALOG.map((c) => c.category))];
  let category = ALL;
  const chips = h('div.row');
  const drawChips = () =>
    chips.replaceChildren(
      ...categories.map((c) =>
        h(
          'button',
          {
            type: 'button',
            className: `chip-btn ${c === category ? 'on' : ''}`,
            onclick: () => {
              category = c;
              drawChips();
              drawCatalog();
            },
          },
          c,
        ),
      ),
    );
  const drawCatalog = () => {
    const q = search.value.trim().toLowerCase();
    const installed = new Set(ctx.state.mcps.map((m) => m.name));
    const items = CATALOG.filter((c) => (category === ALL || c.category === category) && (!q || `${c.label} ${c.blurb} ${c.category}`.toLowerCase().includes(q)));
    grid.replaceChildren(
      ...items.map((item) =>
        h(
          'div.cat-card',
          h('div.cat-top', h('span.cat-icon', item.icon), h('div', h('strong', item.label), h('span.muted', item.category))),
          h('p', item.blurb),
          h('div.cat-bottom', h('span.chip', AUTH_LABEL[item.auth]), installed.has(item.id) ? h('span.chip.ok', t('✓ conectado')) : h('button.primary.small', { onclick: () => connect(item) }, t('Conectar'))),
        ),
      ),
      ...(items.length ? [] : [h('p.muted', t('Nada encontrado no catálogo. Use "Conexão personalizada".'))]),
    );
  };
  drawChips();
  drawCatalog();
  const studio = ctx.state.mcps.find((m) => m.name === STUDIO_ID);

  // The credentials are sealed with a key kept on this computer. A copied folder or another user cannot open them.
  const keyring = ctx.state.keyring;
  const vaultNote =
    keyring && !keyring.ok
      ? h(
          'div.notice.warn.company-banner',
          h('span.notice-icon', '🔐'),
          h(
            'div.notice-text',
            h('strong', t('O cofre das credenciais não abre neste computador')),
            h('p', t('As credenciais das conexões são guardadas com uma chave que só este computador e este usuário conseguem usar. Isso acontece quando a pasta do KodeBots foi copiada de outro computador ou de outro usuário. As conexões continuam cadastradas, mas sem as credenciais.')),
            h(
              'div.row',
              h(
                'button.small.primary',
                {
                  type: 'button',
                  onclick: async () => {
                    if (!confirm(t('Recomeçar o cofre? As credenciais guardadas não poderão mais ser abertas, e você vai informar cada uma de novo em Editar. A chave antiga vai para a lixeira do KodeBots.'))) return;
                    try {
                      await api.resetKeyring();
                      await ctx.reload();
                      toast(t('Cofre novo criado. Informe as credenciais de cada conexão em Editar.'));
                      ctx.go('mcps');
                    } catch (e) {
                      toast(errorText(e), 'error');
                    }
                  },
                },
                t('Recomeçar o cofre'),
              ),
            ),
          ),
        )
      : ctx.state.mcps.some((m) => m.secretKeys.length)
        ? h('p.muted.vault-note', keyring?.kind === 'dpapi' ? t('🔐 As credenciais ficam em um cofre criptografado, que só a sua conta do Windows neste computador consegue abrir.') : t('🔐 As credenciais ficam em um cofre criptografado, com a chave guardada só neste computador.'))
        : null;

  return h(
    'div.page',
    pageHead(t('Conexões'), t('Ligue os bots às ferramentas que a sua empresa já usa. Cada bot só enxerga as conexões que você liberar para ele.'), h('button', { onclick: () => custom() }, t('+ Conexão personalizada'))),
    studioPanel({
      connected: !!studio,
      users: studio ? ctx.state.bots.filter((b) => b.mcps.includes(studio.id)).map((b) => b.name) : [],
      connect: () => connect(CATALOG.find((c) => c.id === STUDIO_ID)!),
    }),
    h('h2.section', t('Conectadas')),
    vaultNote,
    mine,
    h('h2.section', t('Catálogo')),
    h('p.muted', t('Conexões oficiais dos próprios fabricantes e as mais usadas pela comunidade. Slack, Google Workspace e HubSpot ficaram de fora por enquanto: eles exigem que você registre um aplicativo próprio antes de conectar.')),
    h('div.cat-filter', search, chips),
    grid,
    dialog,
  );
}
